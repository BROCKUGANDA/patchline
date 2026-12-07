import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type Db } from "@patchline/database";
import type { WorkOrderAdapter } from "@patchline/integrations";
import { recordAudit } from "../audit.ts";
import type { EventBus } from "../events.ts";

export interface DispatchContext {
  db: Db;
  bus: EventBus;
  adapter: WorkOrderAdapter;
  tenantId: string;
}

export interface ProposeInput {
  incidentId: string;
  teamId: string;
  proposedBy: string;
  notes?: string;
}

/** Ranks teams for an incident: specialisation, availability, workload. */
export async function proposeTeam(
  db: Db,
  tenantId: string,
  incidentId: string,
): Promise<{ teamId: string; teamName: string; score: number; reasons: string[] }[]> {
  const inc = (await db.select().from(schema.incidents).where(and(eq(schema.incidents.id, incidentId), eq(schema.incidents.tenantId, tenantId))).limit(1))[0];
  if (!inc) return [];
  const teams = await db.select().from(schema.teams).where(eq(schema.teams.tenantId, tenantId));
  const workloads = await db
    .select({ teamId: schema.assignments.teamId, n: sql<number>`count(*)::int` })
    .from(schema.assignments)
    .where(and(eq(schema.assignments.tenantId, tenantId), sql`${schema.assignments.status} NOT IN ('CANCELLED','REJECTED','VERIFIED','EXPIRED')`))
    .groupBy(schema.assignments.teamId);
  const load = new Map(workloads.map((w) => [w.teamId, w.n]));
  return teams
    .map((t) => {
      const reasons: string[] = [];
      let score = 0;
      if ((t.specialisations as string[]).includes(inc.category)) {
        score += 50;
        reasons.push(`Specialises in ${inc.category.replace(/_/g, " ").toLowerCase()}`);
      }
      if (t.status === "AVAILABLE") {
        score += 20;
        reasons.push("Team available");
      } else if (t.status === "BUSY") {
        score += 5;
        reasons.push("Team busy");
      }
      const active = load.get(t.id) ?? 0;
      score += Math.max(0, 20 - active * 5);
      reasons.push(`${active} active assignment(s)`);
      if (inc.severity === "CRITICAL" && t.status === "AVAILABLE") {
        score += 10;
        reasons.push("Critical incident priority");
      }
      return { teamId: t.id, teamName: t.name, score, reasons };
    })
    .sort((a, b) => b.score - a.score);
}

export async function createProposal(ctx: DispatchContext, input: ProposeInput) {
  const inc = (await ctx.db.select().from(schema.incidents).where(and(eq(schema.incidents.id, input.incidentId), eq(schema.incidents.tenantId, ctx.tenantId))).limit(1))[0];
  if (!inc) throw new Error("Incident not found");
  const team = (await ctx.db.select().from(schema.teams).where(and(eq(schema.teams.id, input.teamId), eq(schema.teams.tenantId, ctx.tenantId))).limit(1))[0];
  if (!team) throw new Error("Team not found");
  const existingOpen = await ctx.db
    .select({ id: schema.dispatchRequests.id, status: schema.dispatchRequests.status })
    .from(schema.dispatchRequests)
    .where(and(eq(schema.dispatchRequests.incidentId, input.incidentId), sql`${schema.dispatchRequests.status} IN ('PROPOSED','APPROVED')`))
    .limit(1);
  if (existingOpen[0]) throw new Error(`An open dispatch request (${existingOpen[0].status}) already exists for this incident`);
  const ranking = await proposeTeam(ctx.db, ctx.tenantId, input.incidentId);
  const rationale = ranking.find((r) => r.teamId === input.teamId) ?? { score: 0, reasons: ["Manually selected"] };
  const rows = await ctx.db
    .insert(schema.dispatchRequests)
    .values({
      tenantId: ctx.tenantId,
      incidentId: input.incidentId,
      teamId: input.teamId,
      status: "PROPOSED",
      proposedBy: input.proposedBy,
      notes: input.notes ?? "",
      rationale: { score: rationale.score, reasons: rationale.reasons },
    })
    .returning();
  const proposal = rows[0]!;
  await ctx.db.update(schema.incidents).set({ status: "AWAITING_REVIEW", updatedAt: new Date() }).where(eq(schema.incidents.id, input.incidentId));
  await recordAudit(ctx.db, {
    tenantId: ctx.tenantId,
    incidentId: input.incidentId,
    actorType: "AGENT",
    actorName: input.proposedBy,
    action: "DISPATCH_PROPOSED",
    detail: `Proposed ${team.name} (score ${rationale.score})`,
    metadata: { teamId: team.id, reasons: rationale.reasons },
  });
  ctx.bus.publish(ctx.tenantId, "dispatch.proposed", { incidentId: input.incidentId, teamName: team.name, proposalId: proposal.id });
  return proposal;
}

export interface DecisionInput {
  dispatchRequestId: string;
  decision: "APPROVE" | "REJECT";
  actorId: string;
  actorName: string;
  reason?: string;
}

/**
 * Human-only approval gate. Concurrency-safe: the UPDATE only succeeds while
 * the request is still PROPOSED, so two operators cannot both approve.
 */
export async function decideProposal(ctx: DispatchContext, input: DecisionInput) {
  if (input.decision === "APPROVE") {
    const updated = await ctx.db
      .update(schema.dispatchRequests)
      .set({ status: "APPROVED", approvedBy: input.actorName, approvedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.dispatchRequests.id, input.dispatchRequestId), eq(schema.dispatchRequests.tenantId, ctx.tenantId), eq(schema.dispatchRequests.status, "PROPOSED")))
      .returning();
    const req = updated[0];
    if (!req) return { ok: false as const, error: "Proposal is no longer pending (already decided or cancelled)" };

    const inc = (await ctx.db.select().from(schema.incidents).where(eq(schema.incidents.id, req.incidentId)).limit(1))[0]!;
    const team = (await ctx.db.select().from(schema.teams).where(eq(schema.teams.id, req.teamId)).limit(1))[0]!;

    let externalRef: string | null = null;
    let adapterKey: string | null = null;
    let workOrderError: string | null = null;
    try {
      const wo = await ctx.adapter.createWorkOrder({
        tenantId: ctx.tenantId,
        incidentReference: inc.reference,
        incidentTitle: inc.title,
        category: inc.category,
        location: inc.locationText,
        teamName: team.name,
        severity: inc.severity,
      });
      externalRef = wo.externalRef;
      adapterKey = wo.adapter;
    } catch (err) {
      workOrderError = (err as Error).message;
    }

    const assignmentRows = await ctx.db
      .insert(schema.assignments)
      .values({
        tenantId: ctx.tenantId,
        incidentId: req.incidentId,
        dispatchRequestId: req.id,
        teamId: req.teamId,
        status: workOrderError ? "APPROVED" : "TEAM_NOTIFIED",
        approvedBy: input.actorName,
        externalRef,
        externalAdapter: adapterKey,
      })
      .returning();
    const assignment = assignmentRows[0]!;
    if (externalRef && adapterKey) {
      await ctx.db.insert(schema.workOrders).values({
        tenantId: ctx.tenantId,
        assignmentId: assignment.id,
        adapter: adapterKey,
        externalId: externalRef,
        status: "OPEN",
        payload: { incidentReference: inc.reference, team: team.name },
      });
    }
    await ctx.db.update(schema.incidents).set({ status: "ASSIGNED", updatedAt: new Date() }).where(eq(schema.incidents.id, req.incidentId));
    await recordAudit(ctx.db, {
      tenantId: ctx.tenantId,
      incidentId: req.incidentId,
      actorType: "OPERATOR",
      actorId: input.actorId,
      actorName: input.actorName,
      action: "DISPATCH_APPROVED",
      fromStatus: inc.status,
      toStatus: "ASSIGNED",
      detail: workOrderError
        ? `Approved ${team.name}; work-order creation failed: ${workOrderError}`
        : `Approved ${team.name}; work order ${externalRef} via ${adapterKey}`,
      metadata: { simulated: ctx.adapter.simulated, externalRef },
    });
    ctx.bus.publish(ctx.tenantId, "dispatch.approved", {
      incidentId: req.incidentId,
      assignmentId: assignment.id,
      teamName: team.name,
      externalRef,
      simulated: ctx.adapter.simulated,
      workOrderError,
    });
    return { ok: true as const, assignment, externalRef, simulated: ctx.adapter.simulated, workOrderError };
  }

  const updated = await ctx.db
    .update(schema.dispatchRequests)
    .set({ status: "REJECTED", rejectedBy: input.actorName, rejectionReason: input.reason ?? "", updatedAt: new Date() })
    .where(and(eq(schema.dispatchRequests.id, input.dispatchRequestId), eq(schema.dispatchRequests.tenantId, ctx.tenantId), eq(schema.dispatchRequests.status, "PROPOSED")))
    .returning();
  const req = updated[0];
  if (!req) return { ok: false as const, error: "Proposal is no longer pending" };
  await ctx.db.update(schema.incidents).set({ status: "APPROVED", updatedAt: new Date() }).where(eq(schema.incidents.id, req.incidentId));
  await recordAudit(ctx.db, {
    tenantId: ctx.tenantId,
    incidentId: req.incidentId,
    actorType: "OPERATOR",
    actorId: input.actorId,
    actorName: input.actorName,
    action: "DISPATCH_REJECTED",
    detail: input.reason ?? "Proposal rejected",
  });
  ctx.bus.publish(ctx.tenantId, "dispatch.rejected", { incidentId: req.incidentId });
  return { ok: true as const, assignment: null };
}

export async function listAssignments(db: Db, tenantId: string) {
  return db
    .select({
      id: schema.assignments.id,
      incidentId: schema.assignments.incidentId,
      teamId: schema.assignments.teamId,
      teamName: schema.teams.name,
      status: schema.assignments.status,
      approvedBy: schema.assignments.approvedBy,
      externalRef: schema.assignments.externalRef,
      externalAdapter: schema.assignments.externalAdapter,
      createdAt: schema.assignments.createdAt,
      updatedAt: schema.assignments.updatedAt,
      reference: schema.incidents.reference,
      title: schema.incidents.title,
    })
    .from(schema.assignments)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.assignments.teamId))
    .innerJoin(schema.incidents, eq(schema.incidents.id, schema.assignments.incidentId))
    .where(eq(schema.assignments.tenantId, tenantId))
    .orderBy(desc(schema.assignments.createdAt));
}

export async function listProposals(db: Db, tenantId: string) {
  return db
    .select({
      id: schema.dispatchRequests.id,
      incidentId: schema.dispatchRequests.incidentId,
      teamId: schema.dispatchRequests.teamId,
      teamName: schema.teams.name,
      status: schema.dispatchRequests.status,
      proposedBy: schema.dispatchRequests.proposedBy,
      notes: schema.dispatchRequests.notes,
      rationale: schema.dispatchRequests.rationale,
      createdAt: schema.dispatchRequests.createdAt,
      reference: schema.incidents.reference,
      title: schema.incidents.title,
      severity: schema.incidents.severity,
      category: schema.incidents.category,
    })
    .from(schema.dispatchRequests)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.dispatchRequests.teamId))
    .innerJoin(schema.incidents, eq(schema.incidents.id, schema.dispatchRequests.incidentId))
    .where(eq(schema.dispatchRequests.tenantId, tenantId))
    .orderBy(desc(schema.dispatchRequests.createdAt));
}
