import { and, eq, sql } from "drizzle-orm";
import type { ModelMessage, ModelProvider } from "@patchline/integrations";
import { runAgentTurn, type AgentTurnResult } from "@patchline/agent";
import { SilenceWatchdog, toRelayTokens } from "@patchline/voice-engine";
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

/**
 * Transport-agnostic voice conversation state for one call. Handles relay
 * prompts, partial transcripts, interruption (cancels in-flight generation),
 * dedupe of replayed events, silence nudges and graceful termination.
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
  private pendingUtterance = "";
  private partialUtterance = "";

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
  }

  private async persist(): Promise<void> {
    await this.opts.db
      .update(schema.callSessions)
      .set({
        lastSeq: this.lastSeq,
        state: { history: this.history.slice(-MAX_HISTORY_MESSAGES), incidentId: this.incidentId },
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

  async onFinalPrompt(text: string): Promise<void> {
    if (this.closed) return;
    this.watchdog.clear();
    this.partialUtterance = "";
    this.pendingUtterance = text;
    await this.recordEvent("prompt", "CALLER", text, true);
    await this.respond(text);
  }

  /** Caller interrupted the agent: cancel ongoing generation immediately. */
  async onInterrupt(): Promise<void> {
    this.generation += 1;
    this.speaking = false;
    await this.recordEvent("interrupt", "SYSTEM", "Caller interrupted", true);
  }

  async onDtmf(digit: string): Promise<void> {
    if (digit === "0") await this.onFinalPrompt("I need to speak to a person.");
  }

  private async respond(utterance: string): Promise<void> {
    const myGeneration = ++this.generation;
    this.speaking = true;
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
        incidentId: this.incidentId,
        setIncident: (id) => {
          this.incidentId = id;
        },
        drafts: this.drafts,
        handoffRequested: this.handoffRequested,
        smsConsent: this.smsConsent,
      },
    });

    let result: AgentTurnResult;
    try {
      result = await runAgentTurn({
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
    } catch (err) {
      if (myGeneration !== this.generation) return;
      const apology = "Sorry, I had trouble hearing that. Could you say it again?";
      await this.speak(apology, myGeneration);
      await this.recordEvent("error", "SYSTEM", (err as Error).message, true);
      return;
    }
    if (myGeneration !== this.generation) return;

    this.history = result.history.slice(-MAX_HISTORY_MESSAGES);
    const reply =
      result.reply ||
      (this.handoffRequested
        ? "I'll connect you with a person shortly."
        : "Thanks. Is there anything else about the problem you'd like to add?");
    await this.speak(reply, myGeneration);
    await this.persist();
  }

  private async speak(text: string, myGeneration: number): Promise<void> {
    const safe = redactSensitive(text);
    for (const token of safe.split(/(\s+)/)) {
      if (myGeneration !== this.generation) return;
      if (token) this.opts.send({ type: "text", token, last: false, preemptible: true, interruptible: true });
    }
    this.opts.send({ type: "text", token: "", last: true });
    this.speaking = false;
    await this.recordEvent("agent_response", "AGENT", safe, true);
    this.watchdog.arm();
  }

  /** Streams a provider reply through the relay tokeniser (real-time path). */
  async speakStream(tokens: AsyncIterable<string>, myGeneration: number): Promise<void> {
    for await (const token of tokens) {
      if (myGeneration !== this.generation) return;
      this.opts.send({ type: "text", token, last: false, preemptible: true, interruptible: true });
    }
    this.opts.send({ type: "text", token: "", last: true });
    this.speaking = false;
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

  private eventSeq = 0;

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
    this.watchdog.clear();
    await this.opts.db
      .update(schema.calls)
      .set({ status, endedAt: new Date(), stage: "ENDED" })
      .where(eq(schema.calls.id, this.opts.callId));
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

export { toRelayTokens };
