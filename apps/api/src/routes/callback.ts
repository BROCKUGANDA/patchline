import type { FastifyInstance } from "fastify";
import twilio from "twilio";
import { and, eq, inArray } from "drizzle-orm";
import { schema } from "@patchline/database";
import { buildConversationRelayTwiml, OPENING_GREETING, RELAY_WS_PATH } from "@patchline/voice-engine";
import { signRelayCapability, validateTwilioSignature, WindowRateLimiter } from "@patchline/security";
import { config } from "../config.ts";
import { ensureCallSession } from "./voice.ts";
import { recordAudit } from "../audit.ts";
import { twilioSignatureUrls } from "../twilio-urls.ts";

const E164 = /^\+[1-9]\d{6,15}$/;

/**
 * Hosted callback trigger: lets a judge request an outbound call to their own
 * number without dialling in. Rate limited per client IP and only active when
 * Twilio is fully configured; it never pretends a call was placed.
 */
export async function callbackRoutes(app: FastifyInstance): Promise<void> {
  const cfg = config();
  const limiter = new WindowRateLimiter(3, 10 * 60_000);

  app.post("/api/public/callback-request", async (request, reply) => {
    if (!cfg.twilio.accountSid || !cfg.twilio.authToken || !cfg.twilio.phoneNumber) {
      return reply.code(503).send({ error: "Outbound calling is not configured on this deployment" });
    }
    const clientIp = request.ip;
    if (!limiter.take(clientIp)) {
      return reply.code(429).send({ error: "Too many callback requests. Please try again later." });
    }
    const body = request.body;
    const phone = body && typeof body === "object" && "phone" in body && typeof body.phone === "string" ? body.phone.trim() : "";
    if (!E164.test(phone)) return reply.code(400).send({ error: "Provide your number in international format, e.g. +15551234567" });

    const tenants = await app.db
      .select({ tenantId: schema.phoneNumbers.tenantId, tenantName: schema.tenants.name })
      .from(schema.phoneNumbers)
      .innerJoin(schema.tenants, eq(schema.tenants.id, schema.phoneNumbers.tenantId))
      .where(and(eq(schema.phoneNumbers.e164, cfg.twilio.phoneNumber), eq(schema.phoneNumbers.active, true)))
      .limit(1);
    const tenant = tenants[0];
    if (!tenant) return reply.code(503).send({ error: "The calling number is not registered to an organisation" });

    const client = twilio(cfg.twilio.accountSid, cfg.twilio.authToken);
    const apiBase = cfg.apiBaseUrl.replace(/\/$/, "");
    try {
      const call = await client.calls.create({
        to: phone,
        from: cfg.twilio.phoneNumber,
        url: `${apiBase}/voice/outbound-twiml`,
        method: "POST",
        statusCallback: `${apiBase}/voice/status`,
        statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
        statusCallbackMethod: "POST",
      });
    // Record the dial as soon as Twilio accepts it so ringing / no-answer /
      // busy status callbacks update a visible call row instead of vanishing.
      await ensureCallSession(app, { tenantId: tenant.tenantId, callSid: call.sid, from: cfg.twilio.phoneNumber, to: phone });
      await app.db.update(schema.calls).set({ status: "RINGING", stage: "DIALING" }).where(eq(schema.calls.callSid, call.sid));
      await recordAudit(app.db, {
        tenantId: tenant.tenantId,
        actorType: "CALLER",
        actorName: `Callback ${phone.slice(0, 2)}…${phone.slice(-4)}`,
        action: "OUTBOUND_CALL_REQUESTED",
        detail: `Twilio call ${call.sid} to requested number`,
      });
      return { ok: true, callSid: call.sid, note: "Calling you now. Answer to speak with the agent." };
    } catch (err) {
      request.log.error({ err }, "Outbound callback failed");
      const message = (err as Error).message;
      const blocked = /21215|21216|not allowed to call|not authorized to call/i.test(message);
      return reply.code(502).send({
        error: blocked
          ? "Twilio blocked the outbound call to that number (geo permissions, or the +1 Primary Customer Profile requirement for accounts outside the US/Canada). Dial the number instead."
          : `Twilio could not place the call: ${message}`,
      });
    }
  });

  /** TwiML for the outbound leg: same relay session and tenant as inbound. */
  app.post("/voice/outbound-twiml", async (request, reply) => {
    const params = (request.body ?? {}) as Record<string, string>;
    const signature = request.headers["x-twilio-signature"];
    const sig = typeof signature === "string" ? signature : undefined;
    const urls = twilioSignatureUrls(request, "/voice/outbound-twiml", cfg.apiBaseUrl);
    if (!urls.some((url) => validateTwilioSignature(cfg.twilio.authToken ?? undefined, sig, url, params))) {
      return reply.code(403).send({ error: "Invalid Twilio signature" });
    }
    const to = params.To ?? "";
    const from = params.From ?? null;
    const callSid = params.CallSid ?? "";
    // Outbound REST calls present the Twilio number as From; inbound calls present
    // it as To. Match either party so tenant routing is correct for both legs.
    const partyNumbers = [to, from].filter((v): v is string => Boolean(v));
    const tenantRows = await app.db
      .select({ tenantId: schema.phoneNumbers.tenantId })
      .from(schema.phoneNumbers)
      .where(and(eq(schema.phoneNumbers.active, true), inArray(schema.phoneNumbers.e164, partyNumbers)))
      .limit(1);
    const tenant = tenantRows[0];
    if (!tenant || !callSid) {
      reply.header("Content-Type", "text/xml");
      return reply.send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, this line is not configured.</Say><Hangup/></Response>`);
    }
    await ensureCallSession(app, { tenantId: tenant.tenantId, callSid, from, to });
    const relayParams = new URLSearchParams();
    relayParams.set("callSid", callSid);
    relayParams.set("tenantId", tenant.tenantId);
    if (cfg.twilio.authToken) {
      const { token } = signRelayCapability(cfg.twilio.authToken, callSid, tenant.tenantId);
      relayParams.set("rt", token);
    }
    const relay = `${cfg.apiBaseUrl.replace(/^http/, "ws").replace(/\/$/, "")}${RELAY_WS_PATH}?${relayParams.toString()}`;
    reply.header("Content-Type", "text/xml");
    return reply.send(buildConversationRelayTwiml({ wsUrl: relay, greeting: OPENING_GREETING, language: process.env.VOICE_LANGUAGE ?? "en-US", interruptSensitivity: "medium" }));
  });
}
