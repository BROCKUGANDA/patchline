import type { FastifyInstance } from "fastify";
import { and, desc, eq, sql } from "drizzle-orm";
import type { AnalyticsDTO, IntegrationStatusDTO, LoomEdgeDTO, LoomGraphDTO, LoomNodeDTO, OverviewDTO } from "@patchline/contracts";
import { schema } from "@patchline/database";
import { requireAuth, requireRole, tenantScope } from "../auth.ts";
import { config } from "../config.ts";
import { getModelProvider, getSmsProvider, workOrderAdapter } from "../providers.ts";
import { writeSse } from "../events.ts";
import { handleStatusCallback } from "../services/notifications.ts";
import { validateTwilioSignature } from "@patchline/security";
import { recordAudit } from "../audit.ts";
import { twilioSignatureUrls } from "../twilio-urls.ts";

async function buildLoom(app: FastifyInstance, tenantId: string): Promise<LoomGraphDTO> {
  const incidents = await app.db
    .select({
      id: schema.incidents.id, reference: schema.incidents.reference, title: schema.incidents.title,
      status: schema.incidents.status, severity: schema.incidents.severity, category: schema.incidents.category,
      assetId: schema.incidents.assetId, isDemo: schema.incidents.isDemo, locationText: schema.incidents.locationText,
    })
    .from(schema.incidents)
    .where(and(eq(schema.incidents.tenantId, tenantId), sql`${schema.incidents.status} NOT IN ('CLOSED','REJECTED')`))
    .orderBy(desc(schema.incidents.updatedAt))
    .limit(40);
  const incidentIds = incidents.map((i) => i.id);
  const reports = incidentIds.length
    ? await app.db
        .select({ id: schema.incidentReports.id, incidentId: schema.incidentReports.incidentId, source: schema.incidentReports.source, createdAt: schema.incidentReports.createdAt })
        .from(schema.incidentReports)
        .where(sql`${schema.incidentReports.incidentId} IN (${sql.join(incidentIds.map((id) => sql`${id}`), sql`, `)})`)
    : [];
  const assets = await app.db
    .select({ id: schema.infrastructureAssets.id, name: schema.infrastructureAssets.name, category: schema.infrastructureAssets.category, code: schema.infrastructureAssets.code, condition: schema.infrastructureAssets.condition, isDemo: schema.infrastructureAssets.isDemo })
    .from(schema.infrastructureAssets)
    .where(and(eq(schema.infrastructureAssets.tenantId, tenantId), sql`${schema.infrastructureAssets.archivedAt} IS NULL`))
    .limit(60);
  const assignmentRows = await app.db
    .select({ id: schema.assignments.id, incidentId: schema.assignments.incidentId, teamId: schema.assignments.teamId, teamName: schema.teams.name, status: schema.assignments.status })
    .from(schema.assignments)
    .innerJoin(schema.teams, eq(schema.teams.id, schema.assignments.teamId))
    .where(and(eq(schema.assignments.tenantId, tenantId), sql`${schema.assignments.status} NOT IN ('CANCELLED','REJECTED','EXPIRED')`))
    .limit(40);

  const nodes: LoomNodeDTO[] = [];
  const edges: LoomEdgeDTO[] = [];
  const seen = new Set<string>();

  for (const a of assets) {
    nodes.push({ id: `asset:${a.id}`, kind: "ASSET", label: a.name, sublabel: `${a.code} · ${a.condition}`, status: a.condition, category: a.category, severity: null, isDemo: a.isDemo });
  }
  for (const inc of incidents) {
    const nodeId = `incident:${inc.id}`;
    nodes.push({ id: nodeId, kind: "INCIDENT", label: inc.reference, sublabel: inc.title, status: inc.status, category: inc.category, severity: inc.severity, isDemo: inc.isDemo });
    if (inc.assetId) {
      const edgeId = `e:asset:${inc.id}`;
      edges.push({ id: edgeId, source: `asset:${inc.assetId}`, target: nodeId, kind: "ASSET_LINK", active: !["VERIFIED_RESOLVED", "CLOSED"].includes(inc.status) });
    }
  }
  for (const r of reports) {
    const reportNode = `report:${r.id}`;
    if (seen.has(reportNode)) continue;
    seen.add(reportNode);
    nodes.push({ id: reportNode, kind: "REPORT", label: r.source, sublabel: new Date(r.createdAt).toLocaleTimeString(), status: "RECORDED", category: null, severity: null, isDemo: false });
    edges.push({ id: `e:report:${r.id}`, source: reportNode, target: `incident:${r.incidentId}`, kind: "REPORT_LINK", active: true });
  }
  for (const row of assignmentRows) {
    const teamNode = `team:${row.teamId}`;
    if (!nodes.some((n) => n.id === teamNode)) {
      nodes.push({ id: teamNode, kind: "TEAM", label: row.teamName, sublabel: "Response team", status: row.status, category: null, severity: null, isDemo: false });
    }
    edges.push({ id: `e:dispatch:${row.id}`, source: `incident:${row.incidentId}`, target: teamNode, kind: "DISPATCH_LINK", active: !["VERIFIED"].includes(row.status) });
  }
  return { nodes, edges, generatedAt: new Date().toISOString() };
}

export async function overviewRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/overview", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const count = async (where: ReturnType<typeof sql>) => {
      const rows = await app.db.select({ n: sql<number>`count(*)::int` }).from(schema.incidents).where(and(eq(schema.incidents.tenantId, tenantId), where));
      return rows[0]?.n ?? 0;
    };
    const [active, review, awaitingAssignment, ongoing, verified] = await Promise.all([
      count(sql`${schema.incidents.status} IN ('NEW','TRIAGING','AWAITING_REVIEW','APPROVED','ASSIGNED','IN_PROGRESS','AWAITING_VERIFICATION','REOPENED')`),
      count(sql`${schema.incidents.status} IN ('AWAITING_REVIEW','NEW')`),
      count(sql`${schema.incidents.status} = 'APPROVED'`),
      count(sql`${schema.incidents.status} IN ('ASSIGNED','IN_PROGRESS')`),
      count(sql`${schema.incidents.status} IN ('VERIFIED_RESOLVED','CLOSED')`),
    ]);
    const callsToday = await app.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.calls)
      .where(and(eq(schema.calls.tenantId, tenantId), sql`${schema.calls.startedAt} > now() - interval '24 hours'`));
    const reportsToday = await app.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.incidentReports)
      .where(and(eq(schema.incidentReports.tenantId, tenantId), sql`${schema.incidentReports.createdAt} > now() - interval '24 hours'`));
    const linked = await app.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.incidentRelationships)
      .where(and(eq(schema.incidentRelationships.tenantId, tenantId), sql`${schema.incidentRelationships.decision} = 'LINKED'`));
    const priority = await app.db
      .select({
        id: schema.incidents.id, reference: schema.incidents.reference, title: schema.incidents.title,
        category: schema.incidents.category, severity: schema.incidents.severity, status: schema.incidents.status,
        locationText: schema.incidents.locationText, assetId: schema.incidents.assetId,
        assetName: schema.infrastructureAssets.name, createdAt: schema.incidents.createdAt,
        updatedAt: schema.incidents.updatedAt, isDemo: schema.incidents.isDemo,
        reportCount: sql<number>`(select count(*)::int from incident_reports r where r.incident_id = ${schema.incidents.id})`,
      })
      .from(schema.incidents)
      .leftJoin(schema.infrastructureAssets, eq(schema.infrastructureAssets.id, schema.incidents.assetId))
      .where(and(eq(schema.incidents.tenantId, tenantId), sql`${schema.incidents.status} NOT IN ('CLOSED','VERIFIED_RESOLVED','REJECTED')`))
      .orderBy(sql`CASE ${schema.incidents.severity} WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END`, desc(schema.incidents.updatedAt))
      .limit(6);
    const activity = await app.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.tenantId, tenantId))
      .orderBy(desc(schema.auditEvents.createdAt))
      .limit(25);
    const overview: OverviewDTO = {
      metrics: {
        activeIncidents: active,
        awaitingReview: review,
        awaitingAssignment,
        ongoingWork: ongoing,
        verifiedResolutions: verified,
        callsToday: callsToday[0]?.n ?? 0,
        reportsToday: reportsToday[0]?.n ?? 0,
        linkedReports: linked[0]?.n ?? 0,
      },
      priorityIncidents: priority.map((p) => ({
        id: p.id, reference: p.reference, title: p.title, category: p.category, severity: p.severity,
        status: p.status, locationText: p.locationText, assetId: p.assetId, assetName: p.assetName,
        reportCount: p.reportCount, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(), isDemo: p.isDemo,
      })),
      recentActivity: activity.map((e) => ({
        id: e.id, incidentId: e.incidentId, actorType: e.actorType, actorName: e.actorName, action: e.action,
        fromStatus: e.fromStatus, toStatus: e.toStatus, detail: e.detail, createdAt: e.createdAt.toISOString(),
      })),
      loom: await buildLoom(app, tenantId),
    };
    return overview;
  });

  /** Public, non-sensitive deployment info for the landing page. */
  app.get("/api/public/config", async () => {
    const cfg = config();
    return {
      phoneNumber: cfg.twilio.phoneNumber,
      outboundEnabled: Boolean(cfg.twilio.accountSid && cfg.twilio.authToken && cfg.twilio.phoneNumber),
      demoMode: cfg.demoMode,
      product: "PATCHLINE",
    };
  });

  app.get("/api/loom", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    return buildLoom(app, tenantScope(request));
  });

  /** Server-sent events: live tenant activity for the command centre. */
  app.get("/api/events", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    writeSse(reply, { type: "hello", payload: { tenantId, at: new Date().toISOString() } });
    const unsubscribe = app.eventBus.subscribe(tenantId, (event) => writeSse(reply, event));
    const keepalive = setInterval(() => reply.raw.write(": keepalive\n\n"), 20_000);
    request.raw.on("close", () => {
      clearInterval(keepalive);
      unsubscribe();
    });
    return reply;
  });

  app.get("/api/analytics", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const volume = await app.db.execute(sql`
      SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS date, count(*)::int AS count
      FROM incidents WHERE tenant_id = ${tenantId} AND created_at > now() - interval '30 days'
      GROUP BY 1 ORDER BY 1`);
    const byCategory = await app.db
      .select({ category: schema.incidents.category, n: sql<number>`count(*)::int` })
      .from(schema.incidents)
      .where(eq(schema.incidents.tenantId, tenantId))
      .groupBy(schema.incidents.category);
    const totals = await app.db
      .select({
        reports: sql<number>`(select count(*)::int from incident_reports where tenant_id = ${tenantId})`,
        linked: sql<number>`(select count(*)::int from incident_relationships where tenant_id = ${tenantId} and decision = 'LINKED')`,
        incidents: sql<number>`(select count(*)::int from incidents where tenant_id = ${tenantId})`,
        verified: sql<number>`(select count(*)::int from incidents where tenant_id = ${tenantId} and status in ('VERIFIED_RESOLVED','CLOSED'))`,
        reopened: sql<number>`(select count(*)::int from audit_events where tenant_id = ${tenantId} and to_status = 'REOPENED')`,
        demo: sql<number>`(select count(*)::int from incidents where tenant_id = ${tenantId} and is_demo = true)`,
      })
      .from(sql`(select 1) AS one`);
    const t = totals[0]!;
    const timing = await app.db.execute(sql`
      WITH created AS (SELECT id, created_at FROM incidents WHERE tenant_id = ${tenantId}),
      reviewed AS (SELECT a.incident_id, min(a.created_at) AS at FROM audit_events a WHERE a.tenant_id = ${tenantId} AND a.action = 'STATUS_CHANGED' AND a.to_status IN ('AWAITING_REVIEW','APPROVED') GROUP BY 1),
      assigned AS (SELECT a.incident_id, min(a.created_at) AS at FROM audit_events a WHERE a.tenant_id = ${tenantId} AND a.action = 'DISPATCH_APPROVED' GROUP BY 1),
      completed AS (SELECT a.incident_id, min(a.created_at) AS at FROM audit_events a WHERE a.tenant_id = ${tenantId} AND a.to_status = 'VERIFIED_RESOLVED' GROUP BY 1)
      SELECT
        (SELECT avg(EXTRACT(EPOCH FROM (r.at - c.created_at))/3600) FROM created c JOIN reviewed r ON r.incident_id = c.id) AS report_to_review,
        (SELECT avg(EXTRACT(EPOCH FROM (a.at - r.at))/3600) FROM reviewed r JOIN assigned a ON a.incident_id = r.incident_id) AS review_to_assignment,
        (SELECT avg(EXTRACT(EPOCH FROM (d.at - a.at))/3600) FROM assigned a JOIN completed d ON d.incident_id = a.incident_id) AS assignment_to_completion`);
    const tm = (timing.rows[0] ?? {}) as Record<string, number | null>;
    const sms = await app.db
      .select({ status: schema.notifications.status, n: sql<number>`count(*)::int` })
      .from(schema.notifications)
      .where(eq(schema.notifications.tenantId, tenantId))
      .groupBy(schema.notifications.status);
    const smsMap = new Map(sms.map((s) => [s.status, s.n]));
    const workload = await app.db
      .select({
        team: schema.teams.name,
        active: sql<number>`count(*) filter (where ${schema.assignments.status} not in ('CANCELLED','REJECTED','VERIFIED','EXPIRED'))::int`,
        completed: sql<number>`count(*) filter (where ${schema.assignments.status} in ('VERIFIED'))::int`,
      })
      .from(schema.teams)
      .leftJoin(schema.assignments, eq(schema.assignments.teamId, schema.teams.id))
      .where(eq(schema.teams.tenantId, tenantId))
      .groupBy(schema.teams.name);
    const recurring = await app.db
      .select({ asset: schema.infrastructureAssets.name, n: sql<number>`count(*)::int` })
      .from(schema.incidents)
      .innerJoin(schema.infrastructureAssets, eq(schema.infrastructureAssets.id, schema.incidents.assetId))
      .where(eq(schema.incidents.tenantId, tenantId))
      .groupBy(schema.infrastructureAssets.name)
      .orderBy(sql`count(*) desc`)
      .limit(5);
    const insufficient: string[] = [];
    if (!t.verified) insufficient.push("Verified resolution rate: no verified resolutions yet");
    if (tm.assignment_to_completion == null) insufficient.push("Assignment-to-completion time: no completed cycle yet");
    const analytics: AnalyticsDTO = {
      incidentVolume: (volume.rows as { date: string; count: number }[]).map((r) => ({ date: String(r.date), count: Number(r.count) })),
      byCategory: byCategory.map((c) => ({ category: c.category, count: c.n })),
      duplicateReduction: { totalReports: t.reports, linkedReports: t.linked, separateIncidents: t.incidents },
      timing: {
        reportToReviewHours: tm.report_to_review != null ? Number(tm.report_to_review) : null,
        reviewToAssignmentHours: tm.review_to_assignment != null ? Number(tm.review_to_assignment) : null,
        assignmentToCompletionHours: tm.assignment_to_completion != null ? Number(tm.assignment_to_completion) : null,
      },
      verifiedResolutionRate: t.incidents ? t.verified / t.incidents : null,
      reopenedRate: t.incidents ? t.reopened / t.incidents : null,
      smsDelivery: {
        delivered: smsMap.get("DELIVERED") ?? 0,
        failed: (smsMap.get("FAILED") ?? 0) + (smsMap.get("UNDELIVERED") ?? 0),
        pending: (smsMap.get("QUEUED") ?? 0) + (smsMap.get("SENT") ?? 0),
      },
      teamWorkload: workload.map((w) => ({ team: w.team, active: w.active, completed: w.completed })),
      recurringAssets: recurring.map((r) => ({ asset: r.asset, incidents: r.n })),
      dataQuality: { realRecords: t.incidents - t.demo, demoRecords: t.demo, insufficient },
    };
    return analytics;
  });

  app.get("/api/integrations", async (request, reply) => {
    if (!requireRole(request, reply, "VIEWER")) return;
    const cfg = config();
    const [modelHealth, smsHealth, woHealth] = await Promise.all([
      getModelProvider().health(),
      getSmsProvider().health(),
      workOrderAdapter().health(),
    ]);
    const adapter = workOrderAdapter();
    const items: IntegrationStatusDTO[] = [
      {
        key: "twilio-voice",
        name: "Twilio Voice",
        configured: Boolean(cfg.twilio.accountSid && cfg.twilio.authToken && cfg.twilio.phoneNumber),
        healthy: cfg.twilio.accountSid ? null : false,
        detail: cfg.twilio.phoneNumber
          ? `Inbound number ${cfg.twilio.phoneNumber}. Webhook: ${cfg.apiBaseUrl}/voice/inbound`
          : "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER to enable real calls.",
        mode: cfg.twilio.accountSid ? "LIVE" : "DISABLED",
      },
      {
        key: "twilio-messaging",
        name: "Twilio Messaging",
        configured: Boolean(cfg.twilio.accountSid && cfg.twilio.authToken && cfg.twilio.messagingNumber),
        healthy: smsHealth.healthy,
        detail: smsHealth.detail,
        mode: smsHealth.healthy ? "LIVE" : "SANDBOX",
      },
      {
        key: "openai",
        name: "AI model provider",
        configured: Boolean(cfg.subq.apiKey || cfg.openai.apiKey),
        healthy: modelHealth.healthy,
        detail: modelHealth.detail,
        mode: cfg.subq.apiKey || cfg.openai.apiKey ? "LIVE" : "SANDBOX",
      },
      {
        key: "database",
        name: "Database",
        configured: true,
        healthy: true,
        detail: cfg.databaseUrl ? "PostgreSQL (DATABASE_URL)" : `Embedded PostgreSQL (PGlite) at ${cfg.pgliteDir}`,
        mode: cfg.databaseUrl ? "LIVE" : "SANDBOX",
      },
      {
        key: "work-orders",
        name: "Work-order system",
        configured: adapter.simulated ? false : true,
        healthy: woHealth.healthy,
        detail: `${adapter.label}: ${woHealth.detail}`,
        mode: adapter.simulated ? "DEMO" : "LIVE",
      },
    ];
    return { integrations: items };
  });

  app.post("/api/integrations/:key/check", async (request, reply) => {
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const { key } = request.params as { key: string };
    const checks: Record<string, () => Promise<{ healthy: boolean; detail: string }>> = {
      openai: () => getModelProvider().health(),
      "twilio-messaging": () => getSmsProvider().health(),
      "work-orders": () => workOrderAdapter().health(),
    };
    const fn = checks[key];
    if (!fn) return reply.code(400).send({ error: "This integration has no live health probe configured" });
    const result = await fn();
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "INTEGRATION_CHECK", detail: `${key}: ${result.healthy ? "healthy" : "unhealthy"} — ${result.detail}` });
    return result;
  });

  /** Inbound SMS: honours STOP/START opt-out keywords per Twilio and consent policy. */
  app.post("/webhooks/twilio/sms-inbound", async (request, reply) => {
    const cfg = config();
    const params = (request.body ?? {}) as Record<string, string>;
    const signature = request.headers["x-twilio-signature"];
    const sig = typeof signature === "string" ? signature : undefined;
    const urls = twilioSignatureUrls(request, "/webhooks/twilio/sms-inbound", cfg.apiBaseUrl);
    if (!urls.some((url) => validateTwilioSignature(cfg.twilio.authToken ?? undefined, sig, url, params))) {
      return reply.code(403).send({ error: "Invalid Twilio signature" });
    }
    const from = params.From ?? "";
    const bodyText = (params.Body ?? "").trim().toUpperCase();
    if (from && /^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT)$/.test(bodyText)) {
      await app.db
        .update(schema.notificationConsents)
        .set({ optedOut: true, consented: false, updatedAt: new Date() })
        .where(eq(schema.notificationConsents.phone, from));
    } else if (from && /^(START|UNSTOP|YES)$/.test(bodyText)) {
      await app.db
        .update(schema.notificationConsents)
        .set({ optedOut: false, consented: true, updatedAt: new Date() })
        .where(eq(schema.notificationConsents.phone, from));
    }
    reply.header("Content-Type", "text/xml");
    return reply.send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
  });

  /** Twilio SMS status callback. Signature-validated, idempotent. */
  app.post("/webhooks/twilio/message-status", async (request, reply) => {
    const cfg = config();
    const params = (request.body ?? {}) as Record<string, string>;
    const signature = request.headers["x-twilio-signature"];
    const sig = typeof signature === "string" ? signature : undefined;
    const urls = twilioSignatureUrls(request, "/webhooks/twilio/message-status", cfg.apiBaseUrl);
    if (!urls.some((url) => validateTwilioSignature(cfg.twilio.authToken ?? undefined, sig, url, params))) {
      return reply.code(403).send({ error: "Invalid Twilio signature" });
    }
    const tenantRows = await app.db
      .select({ tenantId: schema.notifications.tenantId })
      .from(schema.notifications)
      .where(eq(schema.notifications.providerSid, params.MessageSid ?? ""))
      .limit(1);
    if (tenantRows[0]) {
      await handleStatusCallback({ db: app.db, bus: app.eventBus, tenantId: tenantRows[0].tenantId }, params);
    }
    return reply.code(204).send();
  });
}
