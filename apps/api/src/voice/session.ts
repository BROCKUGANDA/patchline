import { and, eq, notInArray, sql } from "drizzle-orm";
import type { ModelMessage, ModelProvider } from "@patchline/integrations";
import { runAgentTurnStream, trimHistory } from "@patchline/agent";
import { SilenceWatchdog } from "@patchline/voice-engine";
import { schema, type Db } from "@patchline/database";
import { redactSensitive } from "@patchline/security";
import type { EventBus } from "../events.ts";
import { buildAgentRegistry, type ToolDeps } from "../services/agent-tools.ts";

export interface OutboundFrame {
  type: "text" | "end";
  token?: string;
  last?: boolean;
  preemptible?: boolean;
  interruptible?: boolean;
  reason?: string;
}

export interface VoiceSessionOptions {
  db: Db;
  bus: EventBus;
  provider: ModelProvider;
  callId: string;
  callSid: string;
  tenantId: string;
  tenantName: string;
  tenantCode: string;
  baseUrl: string;
  callerPhone: string | null;
  toolDeps: Omit<ToolDeps, "session" | "db" | "bus" | "tenantId" | "tenantName" | "tenantCode" | "baseUrl"> & {
    notification: ToolDeps["notification"];
    dispatch: ToolDeps["dispatch"];
  };
  send: (frame: OutboundFrame) => void;
  silenceMs?: number;
}

const MAX_HISTORY_MESSAGES = 24;
const TERMINAL_CALL_STATUSES = ["FAILED", "BUSY", "NO_ANSWER", "CANCELED"];
const SPEECH_FAILURE = "Sorry, I had trouble with that. Could you say it again?";
const EMPTY_REPLY_FALLBACK = "Thanks. Is there anything else about the problem you'd like to add?";

/**
 * Transport-agnostic voice conversation state for one call. Handles relay
 * prompts, partial transcripts, interruption (cancels in-flight generation),
 * streamed token output, silence nudges and graceful termination. History and
 * incident state are persisted per callSid so a ConversationRelay reconnect
 * resumes the same conversation.
 */
export class VoiceSession {
  private history: ModelMessage[] = [];
  private lastSeq = 0;
  private generation = 0;
  private speaking = false;
  private silentNudges = 0;
  private closed = false;
  private drafts = new Map<string, Record<string, unknown>>();
  private incidentId: string | null = null;
  private handoffRequested = false;
  private smsConsent = false;
  private watchdog: SilenceWatchdog;
  private partialUtterance = "";
  private eventSeq = 0;
  private turnChain: Promise<void> = Promise.resolve();
  private pendingToken = "";
  private spokenText = "";

  constructor(private readonly opts: VoiceSessionOptions) {
    this.watchdog = new SilenceWatchdog(opts.silenceMs ?? 12_000, () => {
      void this.onSilence();
    });
  }

  async restore(): Promise<void> {
    const rows = await this.opts.db
      .select({ lastSeq: schema.callSessions.lastSeq, state: schema.callSessions.state })
      .from(schema.callSessions)
      .where(eq(schema.callSessions.sessionKey, this.opts.callSid))
      .limit(1);
    const row = rows[0];
    if (!row) return;
    this.lastSeq = row.lastSeq;
    const state = row.state as { history?: ModelMessage[]; incidentId?: string | null };
    if (Array.isArray(state.history)) this.history = state.history;
    if (state.incidentId) this.incidentId = state.incidentId;
    // Transcript rows are unique on (callId, seq); resume numbering after the
    // highest persisted event so a reconnected socket never collides.
    const seqRows = await this.opts.db
      .select({ maxSeq: sql<number>`coalesce(max(${schema.conversationEvents.seq}), 0)::int` })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.callId, this.opts.callId));
    this.eventSeq = Number(seqRows[0]?.maxSeq ?? 0);
  }

  private async persist(): Promise<void> {
    await this.opts.db
      .update(schema.callSessions)
      .set({
        lastSeq: this.lastSeq,
        state: { history: this.history, incidentId: this.incidentId },
        updatedAt: new Date(),
      })
      .where(eq(schema.callSessions.sessionKey, this.opts.callSid));
    await this.opts.db
      .update(schema.calls)
      .set({ lastEventAt: new Date(), incidentId: this.incidentId })
      .where(eq(schema.calls.id, this.opts.callId));
  }

  /** Returns false when the event is a duplicate/replay and must be dropped. */
  acceptSeq(seq: number): boolean {
    if (seq <= this.lastSeq) return false;
    this.lastSeq = seq;
    return true;
  }

  /** Partial transcript: shown live, never answered until final. */
  onPartial(text: string): void {
    this.partialUtterance = text;
    this.watchdog.arm();
    void this.recordEvent("partial_transcript", "CALLER", text, false);
  }

  /** Serialises final prompts so two caller turns never generate concurrently. */
  handlePrompt(text: string): Promise<void> {
    const run = this.turnChain.then(() => this.onFinalPrompt(text));
    this.turnChain = run.catch(() => undefined);
    return run;
  }

  async onFinalPrompt(text: string): Promise<void> {
    if (this.closed) return;
    this.watchdog.clear();
    this.silentNudges = 0;
    this.partialUtterance = "";
    await this.recordEvent("prompt", "CALLER", text, true);
    await this.respond(text);
  }

  /** Caller interrupted the agent: cancel ongoing generation immediately. */
  async onInterrupt(): Promise<void> {
    if (this.closed) return;
    this.generation += 1;
    this.speaking = false;
    this.pendingToken = "";
    this.watchdog.arm();
    await this.recordEvent("interrupt", "SYSTEM", "Caller interrupted", true);
  }

  async onDtmf(digit: string): Promise<void> {
    if (digit === "0") await this.handlePrompt("I need to speak to a person.");
  }

  /** Stops in-flight generation without finalising the call row (used when the socket drops). */
  suspend(): void {
    this.generation += 1;
    this.speaking = false;
    this.pendingToken = "";
    this.watchdog.clear();
  }

  private pushToken(text: string): void {
    if (!text) return;
    this.spokenText += text;
    if (this.pendingToken) {
      this.opts.send({ type: "text", token: this.pendingToken, last: false, preemptible: true, interruptible: true });
    }
    this.pendingToken = text;
  }

  private finishTokens(): void {
    if (this.pendingToken) {
      this.opts.send({ type: "text", token: this.pendingToken, last: true });
      this.pendingToken = "";
    }
    this.speaking = false;
  }

  private async respond(utterance: string): Promise<void> {
    const myGeneration = ++this.generation;
    this.speaking = true;
    this.pendingToken = "";
    this.spokenText = "";
    const self = this;
    const registry = buildAgentRegistry({
      db: this.opts.db,
      bus: this.opts.bus,
      tenantId: this.opts.tenantId,
      tenantName: this.opts.tenantName,
      tenantCode: this.opts.tenantCode,
      baseUrl: this.opts.baseUrl,
      notification: this.opts.toolDeps.notification,
      dispatch: this.opts.toolDeps.dispatch,
      session: {
        callId: this.opts.callId,
        callSid: this.opts.callSid,
        get incidentId() {
          return self.incidentId;
        },
        setIncident: (id) => {
          self.incidentId = id;
        },
        drafts: this.drafts,
        get handoffRequested() {
          return self.handoffRequested;
        },
        set handoffRequested(value: boolean) {
          self.handoffRequested = value;
        },
        get smsConsent() {
          return self.smsConsent;
        },
        set smsConsent(value: boolean) {
          self.smsConsent = value;
        },
      },
    });

    try {
      const events = runAgentTurnStream({
        provider: this.opts.provider,
        registry,
        tenantName: this.opts.tenantName,
        callerUtterance: utterance,
        history: this.history,
        ctx: {
          tenantId: this.opts.tenantId,
          callId: this.opts.callId,
          callSid: this.opts.callSid,
          callerPhone: this.opts.callerPhone,
          sessionId: this.opts.callSid,
        },
        onToolCall: (name, args, toolResult) => {
          void this.recordToolCall(name, args, toolResult.ok, toolResult.error ?? null);
        },
      });
      for await (const event of events) {
        if (myGeneration !== this.generation) break;
        if (event.type === "text") {
          this.pushToken(event.text);
        } else if (event.type === "done") {
          this.history = trimHistory(event.result.history, MAX_HISTORY_MESSAGES);
        }
      }
      if (myGeneration !== this.generation) return;
      if (!this.spokenText.trim()) {
        this.pushToken(this.handoffRequested ? "I've logged a request for a human operator to follow up with you." : EMPTY_REPLY_FALLBACK);
      }
      this.finishTokens();
      await this.recordEvent("agent_response", "AGENT", this.spokenText.trim(), true);
      this.watchdog.arm();
      await this.persist();
    } catch (err) {
      if (myGeneration !== this.generation) return;
      this.pendingToken = "";
      this.spokenText = "";
      this.pushToken(SPEECH_FAILURE);
      this.finishTokens();
      await this.recordEvent("error", "SYSTEM", (err as Error).message, true);
      this.watchdog.arm();
    }
  }

  private async onSilence(): Promise<void> {
    if (this.closed || this.speaking) {
      this.watchdog.arm();
      return;
    }
    this.silentNudges += 1;
    if (this.silentNudges >= 3) {
      this.opts.send({ type: "text", token: "I'll end the call for now. You can call back any time. Goodbye.", last: true });
      this.opts.send({ type: "end", reason: "silence" });
      await this.end("SILENCE_TIMEOUT");
      return;
    }
    this.opts.send({ type: "text", token: "Are you still there? Take your time.", last: true });
    this.watchdog.arm();
  }

  async recordEvent(eventType: string, speaker: string | null, text: string | null, final: boolean): Promise<void> {
    this.eventSeq += 1;
    await this.opts.db.insert(schema.conversationEvents).values({
      tenantId: this.opts.tenantId,
      callId: this.opts.callId,
      seq: this.eventSeq,
      eventType,
      speaker,
      text: text ? redactSensitive(text) : null,
      final,
    }).onConflictDoNothing();
    this.opts.bus.publish(this.opts.tenantId, "call.transcript", {
      callId: this.opts.callId,
      speaker,
      text: text ? redactSensitive(text) : null,
      final,
      eventType,
    });
  }

  private async recordToolCall(name: string, args: string, ok: boolean, error: string | null): Promise<void> {
    let parsed: Record<string, unknown> = {};
    try {
      const p: unknown = JSON.parse(args || "{}");
      if (p && typeof p === "object" && !Array.isArray(p)) parsed = p as Record<string, unknown>;
    } catch {
      parsed = { _raw: args.slice(0, 200) };
    }
    await this.opts.db.insert(schema.agentToolCalls).values({
      tenantId: this.opts.tenantId,
      callId: this.opts.callId,
      toolName: name,
      arguments: parsed,
      result: {},
      ok,
      error,
    });
    this.opts.bus.publish(this.opts.tenantId, "call.tool", { callId: this.opts.callId, tool: name, ok });
  }

  setStage(stage: string): void {
    void this.opts.db.update(schema.calls).set({ stage }).where(eq(schema.calls.id, this.opts.callId));
  }

  async end(status = "COMPLETED"): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.suspend();
    if (status === "COMPLETED") {
      // A Twilio status callback may already have recorded a terminal failure
      // (busy, no answer, failed); never overwrite that with COMPLETED.
      await this.opts.db
        .update(schema.calls)
        .set({ status, endedAt: new Date(), stage: "ENDED" })
        .where(and(eq(schema.calls.id, this.opts.callId), notInArray(schema.calls.status, TERMINAL_CALL_STATUSES)));
    } else {
      await this.opts.db
        .update(schema.calls)
        .set({ status, endedAt: new Date(), stage: "ENDED" })
        .where(eq(schema.calls.id, this.opts.callId));
    }
    this.opts.bus.publish(this.opts.tenantId, "call.ended", { callId: this.opts.callId, status });
    await this.persist();
  }

  get isClosed(): boolean {
    return this.closed;
  }

  get currentIncidentId(): string | null {
    return this.incidentId;
  }
}

/** Averages per-event processing latency for monitoring. */
export async function callLatency(db: Db, tenantId: string): Promise<number | null> {
  const rows = await db.execute(
    sql`SELECT avg(duration_ms)::int AS avg FROM agent_tool_calls WHERE tenant_id = ${tenantId}`,
  );
  const row = rows.rows[0] as { avg: number | null } | undefined;
  return row?.avg ?? null;
}
