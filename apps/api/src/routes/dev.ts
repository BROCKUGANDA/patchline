import type { FastifyInstance } from "fastify";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { schema } from "@patchline/database";
import { requireAuth, requireRole, tenantScope } from "../auth.ts";
import { config } from "../config.ts";
import { recordAudit } from "../audit.ts";
import { createSession } from "./voice.ts";
import { seedDemoTenant } from "../seed-demo.ts";

/**
 * Development and demonstration endpoints. They run through the same call
 * session, agent and incident code paths as a real Twilio call, but are marked
 * SIMULATED everywhere they surface. Disabled when DEMO_MODE=false.
 */
export async function devRoutes(app: FastifyInstance): Promise<void> {
  const cfg = config();

  app.post("/api/dev/calls", async (request, reply) => {
    if (!cfg.demoMode) return reply.code(404).send({ error: "Not found" });
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const body = (request.body ?? {}) as { utterance?: string; utterances?: string[]; callerPhone?: string };
    const rawList = Array.isArray(body.utterances) ? body.utterances : typeof body.utterance === "string" ? [body.utterance] : [];
    const utterances = rawList.map((u) => (typeof u === "string" ? u.trim() : "")).filter(Boolean);
    if (!utterances.length || utterances.length > 12 || !utterances.some((u) => u.length >= 3)) {
      return reply.code(400).send({ error: "utterance required" });
    }
    const tenant = (await app.db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1))[0]!;
    const callSid = `SIM-${randomUUID()}`;
    const callRows = await app.db
      .insert(schema.calls)
      .values({ tenantId, callSid, fromNumber: body.callerPhone ?? null, toNumber: "simulated", status: "IN_PROGRESS", stage: "DISCOVERY" })
      .returning();
    const call = callRows[0]!;
    await app.db.insert(schema.callSessions).values({ callId: call.id, tenantId, sessionKey: callSid, state: {} });
    const frames: { type: string; token?: string; last?: boolean }[] = [];
    const session = createSession(app, call.id, callSid, tenantId, tenant.name, body.callerPhone ?? null, (frame) => {
      frames.push({ type: frame.type, token: frame.token, last: frame.last });
    });
    await session.restore();
    await session.recordEvent("setup", "SYSTEM", "Simulated call started (not a real phone call)", true);
    const turns: { utterance: string; reply: string }[] = [];
    for (const utterance of utterances) {
      const from = frames.length;
      await session.onFinalPrompt(utterance);
      const replyText = frames.slice(from).filter((f) => f.type === "text" && f.token).map((f) => f.token).join("").trim();
      turns.push({ utterance, reply: replyText });
    }
    const lastTurn = turns[turns.length - 1]!;
    await session.end("COMPLETED");
    app.eventBus.publish(tenantId, "call.simulated", { callId: call.id });
    return {
      simulated: true,
      note: "This call was simulated through the same voice pipeline as a Twilio call; no telephone was involved.",
      callId: call.id,
      reply: lastTurn.reply,
      turns,
      incidentId: session.currentIncidentId,
    };
  });

  app.post("/api/demo/reset", async (request, reply) => {
    if (!cfg.demoMode) return reply.code(404).send({ error: "Not found" });
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "DEMO_RESET_REQUESTED", detail: "One-click demonstration reset" });
    await resetDemoData(app, tenantId);
    await seedDemoTenant(app, tenantId, "Northwind Utilities Demonstration");
    app.eventBus.publish(tenantId, "demo.reset", { at: new Date().toISOString() });
    return { ok: true, note: "Demonstration data restored. Real (non-demo) records were left untouched." };
  });

  app.post("/api/demo/seed", async (request, reply) => {
    if (!cfg.demoMode) return reply.code(404).send({ error: "Not found" });
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    await seedDemoTenant(app, tenantId, "Northwind Utilities Demonstration");
    return { ok: true };
  });
}

async function resetDemoData(app: FastifyInstance, tenantId: string): Promise<void> {
  const demoIncidents = await app.db
    .select({ id: schema.incidents.id })
    .from(schema.incidents)
    .where(and(eq(schema.incidents.tenantId, tenantId), eq(schema.incidents.isDemo, true)));
  for (const inc of demoIncidents) {
    await app.db.delete(schema.incidents).where(eq(schema.incidents.id, inc.id));
  }
  await app.db.delete(schema.infrastructureAssets).where(and(eq(schema.infrastructureAssets.tenantId, tenantId), eq(schema.infrastructureAssets.isDemo, true)));
  await app.db.delete(schema.teams).where(and(eq(schema.teams.tenantId, tenantId), sql`${schema.teams.name} LIKE 'Demo %'`));
  await app.db.delete(schema.demoScenarios).where(eq(schema.demoScenarios.tenantId, tenantId));
}
