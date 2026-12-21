import { and, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import "@fastify/websocket";
import { schema, type Db } from "@patchline/database";
import { buildConversationRelayTwiml, OPENING_GREETING, RELAY_WS_PATH } from "@patchline/voice-engine";
import { signRelayCapability, validateTwilioSignature, validateTwilioWebSocketSignature, verifyRelayCapability } from "@patchline/security";
import { config } from "../config.ts";
import { recordAudit } from "../audit.ts";
import { getModelProvider, getSmsProvider } from "../providers.ts";
import type { NotificationContext } from "../services/notifications.ts";
import type { WorkOrderAdapter } from "@patchline/integrations";
import { VoiceSession, type OutboundFrame } from "../voice/session.ts";
import { twilioSignatureUrls, twilioWsSignatureUrls } from "../twilio-urls.ts";

function xml(reply: { header: (k: string, v: string) => unknown; send: (b: string) => unknown }, body: string) {
  reply.header("Content-Type", "text/xml");
  reply.send(body);
}

function formBody(body: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (body && typeof body === "object") for (const [k, v] of Object.entries(body)) if (typeof v === "string") out[k] = v;
  return out;
}

function publicUrl(path: string): string {
  const base = config().apiBaseUrl.replace(/\/$/, "");
  return `${base}${path}`;
}

function wsUrl(path: string): string {
  return publicUrl(path).replace(/^http/, "ws");
}

// A ConversationRelay socket that drops can be reopened by Twilio
// (applicationReconnect). Track the live socket per call and allow a grace
// window before marking the call complete so a reconnect keeps the same row.
const RECONNECT_GRACE_MS = 15_000;
const activeRelays = new Map<string, symbol>();

/**
 * Resolves the tenant by the Twilio number that was dialled. Unknown numbers
 * get a polite message and never touch tenant data.
 */
async function resolveTenantByNumber(db: Db, to: string) {
  const rows = await db
    .select({ tenantId: schema.tenants.id, tenantName: schema.tenants.name, tenantSlug: schema.tenants.slug })
    .from(schema.phoneNumbers)
    .innerJoin(schema.tenants, eq(schema.tenants.id, schema.phoneNumbers.tenantId))
    .where(and(eq(schema.phoneNumbers.e164, to), eq(schema.phoneNumbers.active, true)))
    .limit(1);
  return rows[0] ?? null;
}

export async function ensureCallSession(
  app: FastifyInstance,
  input: { tenantId: string; callSid: string; from: string | null; to: string },
): Promise<{ callId: string }> {
  const db = app.db;
  const existing = await db.select().from(schema.calls).where(eq(schema.calls.callSid, input.callSid)).limit(1);
  const call = existing[0] ?? (await db.insert(schema.calls).values({
    tenantId: input.tenantId,
    callSid: input.callSid,
    fromNumber: input.from,
    toNumber: input.to,
    status: "IN_PROGRESS",
    stage: "GREETING",
  }).returning())[0]!;
  if (!existing[0]) {
    await db.insert(schema.callSessions).values({
      callId: call.id,
      tenantId: input.tenantId,
      sessionKey: input.callSid,
      state: {},
    }).onConflictDoNothing();
    await recordAudit(db, {
      tenantId: input.tenantId,
      actorType: "SYSTEM",
      actorName: "Twilio",
      action: "CALL_STARTED",
      detail: `Inbound call ${input.callSid}`,
    });
    app.eventBus.publish(input.tenantId, "call.started", { callId: call.id, callSid: input.callSid });
  }
  return { callId: call.id };
}

export function createSession(
  app: FastifyInstance,
  callId: string,
  callSid: string,
  tenantId: string,
  tenantName: string,
  callerPhone: string | null,
  send: (frame: OutboundFrame) => void,
): VoiceSession {
  const cfg = config();
  const provider = getModelProvider();
  const sms = getSmsProvider();
  const notification: NotificationContext = {
    db: app.db,
    provider: sms,
    bus: app.eventBus,
    tenantId,
    tenantName,
    baseUrl: cfg.publicBaseUrl,
  };
  const adapter: WorkOrderAdapter = app.workOrderAdapter;
  const tenantCode = tenantName.split(/\s+/).map((w) => w[0]).join("").slice(0, 4) || "ORG";
  return new VoiceSession({
    db: app.db,
    bus: app.eventBus,
    provider,
    callId,
    callSid,
    tenantId,
    tenantName,
    tenantCode,
    baseUrl: cfg.publicBaseUrl,
    callerPhone,
    toolDeps: { notification, dispatch: { adapter } },
    send,
    silenceMs: Number(process.env.VOICE_SILENCE_MS ?? 12_000),
  });
}

export async function voiceRoutes(app: FastifyInstance): Promise<void> {
  const statusMap: Record<string, string> = {
    ringing: "RINGING",
    "in-progress": "IN_PROGRESS",
    completed: "COMPLETED",
    failed: "FAILED",
    busy: "BUSY",
    "no-answer": "NO_ANSWER",
    canceled: "CANCELED",
  };
  const cfg = config();

  /** Inbound voice webhook: validates Twilio signature, returns Conversation Relay TwiML. */
  app.post("/voice/inbound", async (request, reply) => {
    const params = formBody(request.body);
    const signature = request.headers["x-twilio-signature"];
    const sig = typeof signature === "string" ? signature : undefined;
    const urls = twilioSignatureUrls(request, "/voice/inbound", cfg.apiBaseUrl);
    if (!urls.some((url) => validateTwilioSignature(cfg.twilio.authToken ?? undefined, sig, url, params))) {
      request.log.warn({ urls }, "Rejected inbound voice webhook: invalid Twilio signature");
      return reply.code(403).send({ error: "Invalid Twilio signature" });
    }
    const to = params.To ?? "";
    const from = params.From ?? null;
    const callSid = params.CallSid ?? "";
    if (!callSid) return reply.code(400).send({ error: "Missing CallSid" });
    const tenant = await resolveTenantByNumber(app.db, to);
    if (!tenant) {
      request.log.warn({ to }, "No tenant for dialled number");
      return xml(reply, `<?xml version="1.0" encoding="UTF-8"?><Response><Say>This number is not configured. Goodbye.</Say><Hangup/></Response>`);
    }
    const { callId } = await ensureCallSession(app, { tenantId: tenant.tenantId, callSid, from, to });
    app.eventBus.publish(tenant.tenantId, "call.incoming", { callId, fromMasked: from ? `•••${from.slice(-4)}` : null });
    const relayAuthToken = cfg.twilio.authToken;
    const relayQuery = new URLSearchParams();
    relayQuery.set("callSid", callSid);
    relayQuery.set("tenantId", tenant.tenantId);
    if (relayAuthToken) {
      const { token } = signRelayCapability(relayAuthToken, callSid, tenant.tenantId);
      relayQuery.set("rt", token);
    }
    const relayUrl = `${wsUrl(RELAY_WS_PATH)}?${relayQuery.toString()}`;
    return xml(
      reply,
      buildConversationRelayTwiml({
        wsUrl: relayUrl,
        greeting: OPENING_GREETING,
        language: process.env.VOICE_LANGUAGE ?? "en-US",
        interruptSensitivity: "medium",
      }),
    );
  });

  /** Twilio call status callback: updates the call row truthfully. */
  app.post("/voice/status", async (request, reply) => {
    const params = formBody(request.body);
    const signature = request.headers["x-twilio-signature"];
    const sig = typeof signature === "string" ? signature : undefined;
    const urls = twilioSignatureUrls(request, "/voice/status", cfg.apiBaseUrl);
    if (!urls.some((url) => validateTwilioSignature(cfg.twilio.authToken ?? undefined, sig, url, params))) {
      return reply.code(403).send({ error: "Invalid Twilio signature" });
    }
    const callSid = params.CallSid ?? "";
    const status = statusMap[params.CallStatus ?? ""] ?? null;
    if (callSid && status) {
      const terminal = ["COMPLETED", "FAILED", "BUSY", "NO_ANSWER", "CANCELED"].includes(status);
      await app.db
        .update(schema.calls)
        .set({ status, ...(terminal ? { endedAt: new Date(), stage: "ENDED" } : {}) })
        .where(eq(schema.calls.callSid, callSid));
    }
    return reply.code(204).send();
  });

  /** Relay WebSocket: Twilio Conversation Relay protocol. */
  app.get(RELAY_WS_PATH, { websocket: true }, async (socket, request) => {
    const query = request.query as Record<string, string>;
    const callSid = query.callSid ?? "";
    const tenantId = query.tenantId ?? "";
    if (!callSid || !tenantId) {
      socket.close(1008, "Missing callSid/tenantId");
      return;
    }
    let session: VoiceSession | null = null;
    let setupDone = false;
    // Authorise the upgrade with the unguessable capability token embedded in
    // the signed TwiML URL, or a valid Twilio signature when present. Fail
    // closed if neither validates; without an auth token the relay is only
    // available outside production (local development/demo instances).
    const authToken = cfg.twilio.authToken;
    if (!authToken && process.env.NODE_ENV === "production") {
      request.log.error("Rejected relay WebSocket: TWILIO_AUTH_TOKEN is not configured");
      socket.close(1011, "Relay authentication is not configured");
      return;
    }
    const relayMarker = Symbol(callSid);
    activeRelays.set(callSid, relayMarker);
    if (authToken) {
      const queryParams = Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)]));
      const signature = request.headers["x-twilio-signature"];
      const headerOk =
        typeof signature === "string" &&
        twilioWsSignatureUrls(request, `${RELAY_WS_PATH}?${new URLSearchParams(queryParams).toString()}`, cfg.apiBaseUrl).some((url) =>
          validateTwilioWebSocketSignature(authToken, signature, url, queryParams),
        );
      const tokenOk = verifyRelayCapability(authToken, callSid, tenantId, query.rt);
      if (!tokenOk && !headerOk) {
        request.log.warn({ tokenOk, headerOk }, "Rejected relay WebSocket: missing valid capability token or Twilio signature");
        socket.close(1008, "Unauthorized relay connection");
        return;
      }
    }
    // Process frames strictly in arrival order: setup does async DB work, and
    // a prompt/interrupt that arrives right behind it must not run before the
    // session exists (which would drop the caller's first words).
    let frameChain: Promise<void> = Promise.resolve();
    socket.on("message", (raw: Buffer | string) => {
      frameChain = frameChain.then(async () => {
        const text = raw.toString();
        let msg: Record<string, unknown>;
        try {
          const parsed: unknown = JSON.parse(text);
          if (!parsed || typeof parsed !== "object") throw new Error("not an object");
          msg = parsed as Record<string, unknown>;
        } catch {
          request.log.warn("Relay: malformed message dropped");
          return;
        }
        const type = String(msg.type ?? "");
        if (type === "setup") {
          if (setupDone) return;
          setupDone = true;
          const tenantRows = await app.db.select({ name: schema.tenants.name }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
          const callRows = await app.db.select().from(schema.calls).where(eq(schema.calls.callSid, callSid)).limit(1);
          const call = callRows[0];
          if (!call) {
            socket.close(1011, "Unknown call");
            return;
          }
          // The human is the party that is not one of this tenant's Twilio
          // numbers: inbound it is From, on an outbound callback it is To.
          const numberRows = await app.db.select({ e164: schema.phoneNumbers.e164 }).from(schema.phoneNumbers).where(eq(schema.phoneNumbers.tenantId, tenantId));
          const twilioNumbers = new Set(numberRows.map((row) => row.e164));
          let callerPhone = call.fromNumber;
          if (call.fromNumber && twilioNumbers.has(call.fromNumber)) callerPhone = call.toNumber;
          session = createSession(app, call.id, callSid, tenantId, tenantRows[0]?.name ?? "PATCHLINE", callerPhone, (frame) => {
            if (socket.readyState === 1) socket.send(JSON.stringify(frame));
          });
          await session.restore();
          await session.recordEvent("setup", "SYSTEM", "Conversation Relay connected", true);
          return;
        }
        if (!session) return;
        if (type === "prompt") {
          const voicePrompt = String(msg.voicePrompt ?? "");
          const last = Boolean(msg.last);
          if (!last) {
            session.onPartial(voicePrompt);
            return;
          }
          await session.handlePrompt(voicePrompt);
        } else if (type === "interrupt") {
          await session.onInterrupt();
        } else if (type === "dtmf") {
          await session.onDtmf(String(msg.digit ?? ""));
        } else if (type === "error") {
          await session.recordEvent("relay_error", "SYSTEM", String(msg.description ?? "relay error"), true);
        }
      }).catch((err: unknown) => {
        request.log.error({ err }, "Relay frame handling failed");
      });
    });
    socket.on("close", () => {
      if (activeRelays.get(callSid) !== relayMarker) return;
      activeRelays.delete(callSid);
      session?.suspend();
      const timer = setTimeout(() => {
        if (activeRelays.has(callSid)) return;
        void session?.end("COMPLETED");
      }, RECONNECT_GRACE_MS);
      timer.unref?.();
    });
  });
}
