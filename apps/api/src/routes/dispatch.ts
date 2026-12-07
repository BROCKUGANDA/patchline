import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { AssignmentDecisionSchema, AssignmentProposalSchema } from "@patchline/contracts";
import { schema } from "@patchline/database";
import { canManageDispatch, requireAuth, requireRole, tenantScope } from "../auth.ts";
import { config } from "../config.ts";
import { createProposal, decideProposal, listAssignments, listProposals, proposeTeam } from "../services/dispatch.ts";
import { queueNotification, TEMPLATES } from "../services/notifications.ts";
import { getSmsProvider } from "../providers.ts";

export async function dispatchRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/dispatch/proposals", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await listProposals(app.db, tenantId);
    return {
      proposals: rows.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
    };
  });

  app.get("/api/dispatch/assignments", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await listAssignments(app.db, tenantId);
    return { assignments: rows.map((a) => ({ ...a, createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString() })) };
  });

  app.get("/api/dispatch/recommend/:incidentId", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { incidentId } = request.params as { incidentId: string };
    const ranking = await proposeTeam(app.db, tenantId, incidentId);
    return { ranking };
  });

  app.post("/api/dispatch/proposals", async (request, reply) => {
    const auth = requireRole(request, reply, "OPERATOR");
    if (!auth) return;
    const tenantId = tenantScope(request);
    if (!canManageDispatch(auth.user.role)) return reply.code(403).send({ error: "Role cannot manage dispatch" });
    const parsed = AssignmentProposalSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid proposal", details: parsed.error.flatten() });
    try {
      const proposal = await decideOrPropose(app, tenantId, parsed.data, auth.user.name);
      return reply.code(201).send({ proposal });
    } catch (err) {
      return reply.code(409).send({ error: (err as Error).message });
    }
  });

  app.post("/api/dispatch/proposals/:id/decision", async (request, reply) => {
    const auth = requireRole(request, reply, "OPERATOR");
    if (!auth) return;
    const tenantId = tenantScope(request);
    if (!canManageDispatch(auth.user.role)) return reply.code(403).send({ error: "Role cannot approve dispatch" });
    const { id } = request.params as { id: string };
    const parsed = AssignmentDecisionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid decision" });
    const outcome = await decideWithNotify(app, tenantId, id, parsed.data.decision, auth.user.id, auth.user.name, auth.user.role, parsed.data.reason);
    if (!outcome.ok) return reply.code(409).send({ error: outcome.error });
    return outcome;
  });

  app.post("/api/dispatch/proposals/:id/approve", async (request, reply) => {
    const auth = requireRole(request, reply, "OPERATOR");
    if (!auth) return;
    const tenantId = tenantScope(request);
    if (!canManageDispatch(auth.user.role)) return reply.code(403).send({ error: "Role cannot approve dispatch" });
    const { id } = request.params as { id: string };
    const outcome = await decideWithNotify(app, tenantId, id, "APPROVE", auth.user.id, auth.user.name, auth.user.role);
    if (!outcome.ok) return reply.code(409).send({ error: outcome.error });
    return outcome;
  });

  app.post("/api/dispatch/proposals/:id/reject", async (request, reply) => {
    const auth = requireRole(request, reply, "OPERATOR");
    if (!auth) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const body = request.body;
    const reason = body && typeof body === "object" && "reason" in body && typeof body.reason === "string" ? body.reason : undefined;
    const outcome = await decideWithNotify(app, tenantId, id, "REJECT", auth.user.id, auth.user.name, auth.user.role, reason);
    if (!outcome.ok) return reply.code(409).send({ error: outcome.error });
    return outcome;
  });

  app.get("/api/dispatch/proposals/:id", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const rows = await app.db.select().from(schema.dispatchRequests).where(and(eq(schema.dispatchRequests.id, id), eq(schema.dispatchRequests.tenantId, tenantId))).limit(1);
    if (!rows[0]) return reply.code(404).send({ error: "Proposal not found" });
    return { proposal: rows[0] };
  });

  app.get("/api/calls", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db.select().from(schema.calls).where(eq(schema.calls.tenantId, tenantId)).orderBy(desc(schema.calls.startedAt)).limit(100);
    return {
      calls: rows.map((c) => ({
        id: c.id, callSid: c.callSid, fromMasked: c.fromNumber ? `•••${c.fromNumber.slice(-4)}` : "withheld",
        toNumber: c.toNumber, status: c.status, stage: c.stage, startedAt: c.startedAt.toISOString(),
        endedAt: c.endedAt?.toISOString() ?? null, incidentId: c.incidentId,
      })),
    };
  });

  app.get("/api/calls/:id", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const rows = await app.db.select().from(schema.calls).where(and(eq(schema.calls.id, id), eq(schema.calls.tenantId, tenantId))).limit(1);
    if (!rows[0]) return reply.code(404).send({ error: "Call not found" });
    const events = await app.db.select().from(schema.conversationEvents).where(eq(schema.conversationEvents.callId, id)).orderBy(schema.conversationEvents.seq);
    const tools = await app.db.select().from(schema.agentToolCalls).where(eq(schema.agentToolCalls.callId, id)).orderBy(schema.agentToolCalls.createdAt);
    return {
      call: {
        ...rows[0],
        startedAt: rows[0].startedAt.toISOString(),
        endedAt: rows[0].endedAt?.toISOString() ?? null,
      },
      transcript: events.map((e) => ({ id: e.id, speaker: e.speaker, text: e.text, final: e.final, eventType: e.eventType, createdAt: e.createdAt.toISOString() })),
      toolCalls: tools.map((t) => ({ id: t.id, tool: t.toolName, ok: t.ok, error: t.error, createdAt: t.createdAt.toISOString() })),
    };
  });

  app.post("/api/calls/:id/handoff", async (request, reply) => {
    const auth = requireRole(request, reply, "OPERATOR");
    if (!auth) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const rows = await app.db
      .update(schema.calls)
      .set({ stage: "HUMAN_HANDOFF" })
      .where(and(eq(schema.calls.id, id), eq(schema.calls.tenantId, tenantId)))
      .returning({ id: schema.calls.id });
    if (!rows[0]) return reply.code(404).send({ error: "Call not found" });
    await app.db.insert(schema.conversationEvents).values({
      tenantId, callId: id, seq: 999999, eventType: "operator_handoff", speaker: "OPERATOR",
      text: `${auth.user.name} joined the call`, final: true,
    }).onConflictDoNothing();
    app.eventBus.publish(tenantId, "call.handoff", { callId: id, operator: auth.user.name });
    return { ok: true };
  });
}

function decideOrPropose(app: FastifyInstance, tenantId: string, input: { incidentId: string; teamId: string; notes?: string }, proposedBy: string) {
  return createProposal({ db: app.db, bus: app.eventBus, adapter: app.workOrderAdapter, tenantId }, { ...input, proposedBy });
}

async function decideWithNotify(
  app: FastifyInstance,
  tenantId: string,
  proposalId: string,
  decision: "APPROVE" | "REJECT",
  actorId: string,
  actorName: string,
  role: string,
  reason?: string,
) {
  if (decision === "APPROVE" && role === "OPERATOR") {
    // Operators may propose but a reviewer/admin must approve a real dispatch
    // when the tenant policy requires separation of duties.
    const tenantSettings = await app.db.select().from(schema.tenantSettings).where(and(eq(schema.tenantSettings.tenantId, tenantId), eq(schema.tenantSettings.key, "workflowPolicy"))).limit(1);
    const rawPolicy = tenantSettings[0]?.value;
    const requireReviewerApproval =
      rawPolicy && typeof rawPolicy === "object" && "requireReviewerApproval" in rawPolicy && rawPolicy.requireReviewerApproval === true;
    if (requireReviewerApproval) {
      return { ok: false as const, error: "Tenant policy requires a reviewer or admin to approve dispatches" };
    }
  }
  const outcome = await decideProposal({ db: app.db, bus: app.eventBus, adapter: app.workOrderAdapter, tenantId }, {
    dispatchRequestId: proposalId, decision, actorId, actorName, reason,
  });
  if (outcome.ok && decision === "APPROVE" && outcome.assignment) {
    const inc = (await app.db.select().from(schema.incidents).where(eq(schema.incidents.id, outcome.assignment.incidentId)).limit(1))[0];
    const reports = inc
      ? await app.db.select({ phone: schema.incidentReports.callerPhone }).from(schema.incidentReports).where(eq(schema.incidentReports.incidentId, inc.id)).limit(1)
      : [];
    const phone = reports[0]?.phone;
    if (inc && phone) {
      await queueNotification({
        db: app.db, provider: getSmsProvider(), bus: app.eventBus, tenantId,
        tenantName: (await app.db.select({ name: schema.tenants.name }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1))[0]?.name ?? "PATCHLINE",
        baseUrl: config().publicBaseUrl,
      }, {
        incidentId: inc.id,
        kind: "INCIDENT_ASSIGNED",
        toPhone: phone,
        body: TEMPLATES.INCIDENT_ASSIGNED({ reference: inc.reference, tenant: "PATCHLINE", baseUrl: config().publicBaseUrl }),
        idempotencyKey: `sms:INCIDENT_ASSIGNED:${inc.id}:${outcome.assignment.id}`,
      });
    }
  }
  return outcome;
}
