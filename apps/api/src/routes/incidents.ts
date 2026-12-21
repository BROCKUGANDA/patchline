import type { FastifyInstance } from "fastify";
import { and, desc, eq, sql } from "drizzle-orm";
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { extname, join as pathJoin, resolve as pathResolve } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  EvidenceInputSchema,
  IncidentFilterSchema,
  ReportInputSchema,
  StatusChangeSchema,
  VerificationSchema,
  type IncidentDetailDTO,
  type IncidentSummaryDTO,
} from "@patchline/contracts";
import { schema } from "@patchline/database";
import { requireAuth, requireRole, canVerify, tenantScope } from "../auth.ts";
import { recordAudit } from "../audit.ts";
import { config } from "../config.ts";
import { changeIncidentStatus, createReport } from "../services/incidents.ts";
import { redactSensitive } from "@patchline/security";

function summary(row: {
  id: string; reference: string; title: string; category: string; severity: string; status: string;
  locationText: string; assetId: string | null; assetName: string | null; createdAt: Date; updatedAt: Date;
  isDemo: boolean; reportCount: number;
}): IncidentSummaryDTO {
  return {
    id: row.id,
    reference: row.reference,
    title: row.title,
    category: row.category as IncidentSummaryDTO["category"],
    severity: row.severity as IncidentSummaryDTO["severity"],
    status: row.status as IncidentSummaryDTO["status"],
    locationText: row.locationText,
    assetId: row.assetId,
    assetName: row.assetName,
    reportCount: row.reportCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    isDemo: row.isDemo,
  };
}

const summarySelect = {
  id: schema.incidents.id,
  reference: schema.incidents.reference,
  title: schema.incidents.title,
  category: schema.incidents.category,
  severity: schema.incidents.severity,
  status: schema.incidents.status,
  locationText: schema.incidents.locationText,
  assetId: schema.incidents.assetId,
  assetName: schema.infrastructureAssets.name,
  createdAt: schema.incidents.createdAt,
  updatedAt: schema.incidents.updatedAt,
  isDemo: schema.incidents.isDemo,
  reportCount: sql<number>`(select count(*)::int from incident_reports r where r.incident_id = ${schema.incidents.id})`,
};

export async function incidentRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/search", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const qRaw = String((request.query as { q?: string }).q ?? "").trim();
    if (qRaw.length < 2) return reply.code(400).send({ error: "q must be at least 2 characters" });
    const needle = `%${qRaw.toLowerCase()}%`;
    const incidents = await app.db.execute(sql`
      SELECT id, reference, title, category::text AS category, status::text AS status, location_text AS "locationText",
             (CASE WHEN lower(title) LIKE ${needle} THEN 3 ELSE 0 END
            + CASE WHEN lower(reference) LIKE ${needle} THEN 5 ELSE 0 END
            + CASE WHEN lower(location_text) LIKE ${needle} THEN 2 ELSE 0 END
            + CASE WHEN lower(description) LIKE ${needle} THEN 1 ELSE 0 END) AS score
      FROM incidents
      WHERE tenant_id = ${tenantId} AND (
        lower(title) LIKE ${needle} OR lower(reference) LIKE ${needle}
        OR lower(location_text) LIKE ${needle} OR lower(description) LIKE ${needle})
      ORDER BY score DESC, created_at DESC LIMIT 25`);
    const assets = await app.db.execute(sql`
      SELECT id, code, name, category::text AS category, location_name AS "locationName",
             (CASE WHEN lower(code) LIKE ${needle} THEN 5 ELSE 0 END
            + CASE WHEN lower(name) LIKE ${needle} THEN 3 ELSE 0 END
            + CASE WHEN lower(location_name) LIKE ${needle} THEN 2 ELSE 0 END
            + CASE WHEN lower(description) LIKE ${needle} THEN 1 ELSE 0 END) AS score
      FROM infrastructure_assets
      WHERE tenant_id = ${tenantId} AND archived_at IS NULL AND (
        lower(code) LIKE ${needle} OR lower(name) LIKE ${needle}
        OR lower(location_name) LIKE ${needle} OR lower(description) LIKE ${needle})
      ORDER BY score DESC, name ASC LIMIT 25`);
    const teams = await app.db.execute(sql`
      SELECT id, name, coverage_area AS "coverageArea",
             (CASE WHEN lower(name) LIKE ${needle} THEN 3 ELSE 0 END
            + CASE WHEN lower(coverage_area) LIKE ${needle} THEN 2 ELSE 0 END) AS score
      FROM teams
      WHERE tenant_id = ${tenantId} AND (lower(name) LIKE ${needle} OR lower(coverage_area) LIKE ${needle})
      ORDER BY score DESC, name ASC LIMIT 25`);
    return {
      incidents: (incidents.rows as any[]).map((r) => ({ ...r, kind: "incident" as const })),
      assets: (assets.rows as any[]).map((r) => ({ ...r, kind: "asset" as const })),
      teams: (teams.rows as any[]).map((r) => ({ ...r, kind: "team" as const })),
    };
  });

  app.get("/api/incidents", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const parsed = IncidentFilterSchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid filter" });
    const f = parsed.data;
    const rows = await app.db
      .select(summarySelect)
      .from(schema.incidents)
      .leftJoin(schema.infrastructureAssets, eq(schema.infrastructureAssets.id, schema.incidents.assetId))
      .where(
        and(
          eq(schema.incidents.tenantId, tenantId),
          f.status ? sql`${schema.incidents.status} = ${f.status}::incident_status` : sql`true`,
          f.category ? eq(schema.incidents.category, f.category) : sql`true`,
          f.severity ? eq(schema.incidents.severity, f.severity) : sql`true`,
          f.assetId ? eq(schema.incidents.assetId, f.assetId) : sql`true`,
          f.from ? sql`${schema.incidents.createdAt} >= ${f.from}::timestamptz` : sql`true`,
          f.to ? sql`${schema.incidents.createdAt} <= ${f.to}::timestamptz` : sql`true`,
          f.q
            ? sql`(lower(${schema.incidents.title}) LIKE ${`%${f.q.toLowerCase()}%`} OR lower(${schema.incidents.reference}) LIKE ${`%${f.q.toLowerCase()}%`} OR lower(${schema.incidents.locationText}) LIKE ${`%${f.q.toLowerCase()}%`})`
            : sql`true`,
        ),
      )
      .orderBy(desc(schema.incidents.createdAt))
      .limit(f.limit);
    return { incidents: rows.map(summary) };
  });

  app.get("/api/incidents/:id", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    return loadIncidentDetail(app, reply, tenantId, id);
  });

  app.get("/api/incidents/by-reference/:reference", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { reference } = request.params as { reference: string };
    const rows = await app.db
      .select({ id: schema.incidents.id })
      .from(schema.incidents)
      .where(and(eq(schema.incidents.tenantId, tenantId), eq(schema.incidents.reference, reference.toUpperCase())))
      .limit(1);
    if (!rows[0]) return reply.code(404).send({ error: "Incident not found" });
    return loadIncidentDetail(app, reply, tenantId, rows[0].id);
  });

  app.post("/api/incidents", async (request, reply) => {
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const parsed = ReportInputSchema.safeParse({ ...(request.body as object), source: "OPERATOR" });
    if (!parsed.success) return reply.code(400).send({ error: "Invalid report", details: parsed.error.flatten() });
    const tenant = await app.db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const result = await createReport(app.db, {
      tenantId,
      tenantCode: tenant[0]?.slug.split("-")[0] ?? "ORG",
      input: { ...parsed.data, source: "OPERATOR" },
      actorType: "OPERATOR",
      actorId: request.auth!.user.id,
      actorName: request.auth!.user.name,
    });
    app.eventBus.publish(tenantId, "incident.created", { incidentId: result.incidentId, reference: result.reference, linked: result.linkedToExisting });
    return reply.code(201).send(result);
  });

  app.post("/api/incidents/:id/status", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const parsed = StatusChangeSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid status change" });
    if (["VERIFIED_RESOLVED", "CLOSED", "REOPENED"].includes(parsed.data.status) && !canVerify(request.auth!.user.role)) {
      return reply.code(403).send({ error: "Only a reviewer or admin can verify, close or reopen incidents" });
    }
    const result = await changeIncidentStatus(app.db, {
      tenantId,
      incidentId: id,
      to: parsed.data.status,
      actorType: "OPERATOR",
      actorId: request.auth!.user.id,
      actorName: request.auth!.user.name,
      actorRole: request.auth!.user.role,
      reason: parsed.data.reason,
    });
    if (!result.ok) return reply.code(409).send({ error: result.error });
    app.eventBus.publish(tenantId, "incident.status", { incidentId: id, status: parsed.data.status });
    return { ok: true, from: result.from };
  });

  app.post("/api/incidents/:id/evidence/upload", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const inc = await app.db.select({ id: schema.incidents.id }).from(schema.incidents).where(and(eq(schema.incidents.id, id), eq(schema.incidents.tenantId, tenantId))).limit(1);
    if (!inc[0]) return reply.code(404).send({ error: "Incident not found" });
    const data = await request.file();
    if (!data) return reply.code(400).send({ error: "file field required" });
    const allowed = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"]);
    if (!allowed.has(data.mimetype)) {
      return reply.code(415).send({ error: `Unsupported file type: ${data.mimetype}` });
    }
    const safeExt = (extname(data.filename) || ".bin").replace(/[^a-zA-Z0-9.]/g, "").slice(0, 10) || ".bin";
    const uploadsRoot = pathResolve(config().dataDir, "uploads", tenantId, id);
    await mkdir(uploadsRoot, { recursive: true });
    const storedName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`;
    const target = pathJoin(uploadsRoot, storedName);
    if (!target.startsWith(uploadsRoot)) return reply.code(400).send({ error: "Invalid filename" });
    await pipeline(data.file, createWriteStream(target));
    const url = `/uploads/${tenantId}/${id}/${storedName}`;
    const rows = await app.db
      .insert(schema.incidentEvidence)
      .values({ tenantId, incidentId: id, kind: "PHOTO", content: `Uploaded ${data.filename} (${data.mimetype})`, url, submittedBy: request.auth!.user.name })
      .returning();
    await recordAudit(app.db, { tenantId, incidentId: id, actorType: "FIELD", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "EVIDENCE_UPLOADED", detail: `${data.filename} -> ${url}` });
    app.eventBus.publish(tenantId, "incident.evidence", { incidentId: id, kind: "PHOTO" });
    return reply.code(201).send({ evidence: rows[0], storedAs: url });
  });

  app.post("/api/incidents/:id/evidence", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const parsed = EvidenceInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid evidence" });
    const inc = await app.db.select({ id: schema.incidents.id }).from(schema.incidents).where(and(eq(schema.incidents.id, id), eq(schema.incidents.tenantId, tenantId))).limit(1);
    if (!inc[0]) return reply.code(404).send({ error: "Incident not found" });
    const rows = await app.db
      .insert(schema.incidentEvidence)
      .values({ tenantId, incidentId: id, kind: parsed.data.kind, content: parsed.data.content, url: parsed.data.url ?? null, submittedBy: request.auth!.user.name })
      .returning();
    await recordAudit(app.db, { tenantId, incidentId: id, actorType: "FIELD", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "EVIDENCE_SUBMITTED", detail: parsed.data.kind });
    app.eventBus.publish(tenantId, "incident.evidence", { incidentId: id, kind: parsed.data.kind });
    return reply.code(201).send({ evidence: rows[0] });
  });

  app.post("/api/incidents/:id/verification", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    if (!canVerify(request.auth!.user.role)) return reply.code(403).send({ error: "Only a reviewer or admin can verify work" });
    const parsed = VerificationSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid verification" });
    const inc = await app.db.select().from(schema.incidents).where(and(eq(schema.incidents.id, id), eq(schema.incidents.tenantId, tenantId))).limit(1);
    if (!inc[0]) return reply.code(404).send({ error: "Incident not found" });
    if (inc[0].status !== "AWAITING_VERIFICATION") return reply.code(409).send({ error: "Incident is not awaiting verification" });
    const evidence = await app.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.incidentEvidence)
      .where(eq(schema.incidentEvidence.incidentId, id));
    if (!evidence[0]?.n) return reply.code(409).send({ error: "No field evidence yet; verification requires completion evidence" });
    await app.db.insert(schema.verificationRecords).values({
      tenantId,
      incidentId: id,
      outcome: parsed.data.outcome,
      evidenceNotes: parsed.data.evidenceNotes,
      verifiedBy: request.auth!.user.name,
    });
    const target = parsed.data.outcome === "PASS" ? "VERIFIED_RESOLVED" : "IN_PROGRESS";
    const result = await changeIncidentStatus(app.db, {
      tenantId,
      incidentId: id,
      to: target,
      actorType: "OPERATOR",
      actorId: request.auth!.user.id,
      actorName: request.auth!.user.name,
      actorRole: request.auth!.user.role,
      reason: parsed.data.evidenceNotes,
    });
    if (!result.ok) return reply.code(409).send({ error: result.error });
    app.eventBus.publish(tenantId, "incident.verified", { incidentId: id, outcome: parsed.data.outcome });
    return { ok: true, status: target };
  });

  app.get("/api/incidents/:id/correlation", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const rows = await app.db
      .select()
      .from(schema.incidentRelationships)
      .where(and(eq(schema.incidentRelationships.tenantId, tenantId), eq(schema.incidentRelationships.incidentId, id)))
      .orderBy(desc(schema.incidentRelationships.createdAt));
    return { correlations: rows.map((r) => ({ ...r, reasons: r.reasons, createdAt: r.createdAt.toISOString() })) };
  });
}

async function loadIncidentDetail(app: FastifyInstance, reply: { code: (n: number) => { send: (b: unknown) => unknown } }, tenantId: string, id: string) {
  const rows = await app.db
    .select(summarySelect)
    .from(schema.incidents)
    .leftJoin(schema.infrastructureAssets, eq(schema.infrastructureAssets.id, schema.incidents.assetId))
    .where(and(eq(schema.incidents.id, id), eq(schema.incidents.tenantId, tenantId)))
    .limit(1);
  const inc = rows[0];
  if (!inc) return reply.code(404).send({ error: "Incident not found" });
  const full = (await app.db.select().from(schema.incidents).where(eq(schema.incidents.id, id)).limit(1))[0]!;
  const [reports, correlations, timeline, assignmentRows, evidence, verifications, notifications] = await Promise.all([
    app.db.select().from(schema.incidentReports).where(eq(schema.incidentReports.incidentId, id)).orderBy(desc(schema.incidentReports.createdAt)),
    app.db.select().from(schema.incidentRelationships).where(eq(schema.incidentRelationships.incidentId, id)).orderBy(desc(schema.incidentRelationships.createdAt)),
    app.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.incidentId, id)).orderBy(desc(schema.auditEvents.createdAt)).limit(100),
    app.db
      .select({
        id: schema.assignments.id, incidentId: schema.assignments.incidentId, teamId: schema.assignments.teamId, teamName: schema.teams.name,
        status: schema.assignments.status, approvedBy: schema.assignments.approvedBy, externalRef: schema.assignments.externalRef,
        externalAdapter: schema.assignments.externalAdapter, createdAt: schema.assignments.createdAt, updatedAt: schema.assignments.updatedAt,
        proposedBy: schema.dispatchRequests.proposedBy, notes: schema.dispatchRequests.notes,
      })
      .from(schema.assignments)
      .innerJoin(schema.teams, eq(schema.teams.id, schema.assignments.teamId))
      .leftJoin(schema.dispatchRequests, eq(schema.dispatchRequests.id, schema.assignments.dispatchRequestId))
      .where(eq(schema.assignments.incidentId, id))
      .orderBy(desc(schema.assignments.createdAt)),
    app.db.select().from(schema.incidentEvidence).where(eq(schema.incidentEvidence.incidentId, id)).orderBy(desc(schema.incidentEvidence.createdAt)),
    app.db.select().from(schema.verificationRecords).where(eq(schema.verificationRecords.incidentId, id)).orderBy(desc(schema.verificationRecords.createdAt)),
    app.db.select().from(schema.notifications).where(eq(schema.notifications.incidentId, id)).orderBy(desc(schema.notifications.createdAt)),
  ]);
  const detail: IncidentDetailDTO = {
    ...summary(inc),
    description: full.description,
    lat: full.lat,
    lng: full.lng,
    reports: reports.map((r) => ({
      id: r.id,
      incidentId: r.incidentId,
      source: r.source as never,
      description: r.description,
      category: r.category,
      locationText: r.locationText,
      lat: r.lat,
      lng: r.lng,
      callerPhoneMasked: r.callerPhone ? `•••${r.callerPhone.slice(-4)}` : null,
      callerName: r.callerName,
      severity: r.severity,
      createdAt: r.createdAt.toISOString(),
      callSid: r.callSid,
    })),
    correlations: correlations.map((c) => ({ id: c.id, decision: c.decision, score: c.score, reasons: c.reasons, createdAt: c.createdAt.toISOString() })),
    timeline: timeline.map((e) => ({
      id: e.id, incidentId: e.incidentId, actorType: e.actorType, actorName: e.actorName, action: e.action,
      fromStatus: e.fromStatus, toStatus: e.toStatus, detail: e.detail, createdAt: e.createdAt.toISOString(),
    })),
    assignments: assignmentRows.map((a) => ({
      id: a.id, incidentId: a.incidentId, teamId: a.teamId, teamName: a.teamName, status: a.status as never,
      proposedBy: a.proposedBy ?? "system", approvedBy: a.approvedBy, externalRef: a.externalRef,
      externalAdapter: a.externalAdapter, notes: a.notes ?? "", createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
    })),
    evidence: evidence.map((e) => ({ id: e.id, incidentId: e.incidentId, kind: e.kind, content: redactSensitive(e.content), url: e.url, submittedBy: e.submittedBy, createdAt: e.createdAt.toISOString() })),
    verifications: verifications.map((v) => ({ id: v.id, incidentId: v.incidentId, outcome: v.outcome, evidenceNotes: v.evidenceNotes, verifiedBy: v.verifiedBy, createdAt: v.createdAt.toISOString() })),
    notifications: notifications.map((n) => ({
      id: n.id, incidentId: n.incidentId, kind: n.kind as never, status: n.status as never, toPhoneMasked: `•••${n.toPhone.slice(-4)}`,
      body: n.body, providerSid: n.providerSid, attempts: n.attempts, lastError: n.lastError, createdAt: n.createdAt.toISOString(),
    })),
  };
  return { incident: detail };
}
