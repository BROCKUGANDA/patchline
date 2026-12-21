import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { InfrastructureCategory, IncidentStatus, ReportInput, Severity } from "@patchline/contracts";
import { schema, type Db } from "@patchline/database";
import {
  classifySeverity,
  rankCandidates,
  type CandidateSignal,
  type CorrelationResult,
} from "@patchline/incident-engine";
import { decideTransition } from "@patchline/incident-engine";
import { recordAudit } from "../audit.ts";
import { maskPhone } from "@patchline/security";

export interface CreateReportOptions {
  tenantId: string;
  tenantCode: string;
  input: ReportInput;
  actorType: "AGENT" | "OPERATOR" | "SYSTEM" | "CALLER";
  actorName: string;
  actorId?: string | null;
  isDemo?: boolean;
  forceSeparate?: boolean;
}

export interface CreateReportResult {
  incidentId: string;
  reportId: string;
  reference: string;
  linkedToExisting: boolean;
  correlation: CorrelationResult | null;
  severity: Severity;
  title: string;
}

function titleFor(category: InfrastructureCategory, problem: string): string {
  void category;
  const clean = problem.replace(/\s+/g, " ").trim();
  let short = clean;
  if (clean.length > 90) {
    const cut = clean.slice(0, 87);
    const lastSpace = cut.lastIndexOf(" ");
    const head = (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:!?-]+$/, "");
    short = `${head}…`;
  }
  return short.charAt(0).toUpperCase() + short.slice(1);
}

async function nextReference(db: Db, tenantId: string, tenantCode: string): Promise<string> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.incidents)
    .where(eq(schema.incidents.tenantId, tenantId));
  const seq = (rows[0]?.n ?? 0) + 1;
  const y = new Date().getUTCFullYear().toString().slice(2);
  return `PL-${tenantCode.toUpperCase()}-${y}${String(seq).padStart(5, "0")}`;
}

/**
 * Creates a report and either attaches it to a strongly-matched incident or
 * opens a new incident. Deterministic scoring decides; the AI only extracts.
 */
export async function createReport(db: Db, opts: CreateReportOptions): Promise<CreateReportResult> {
  const { tenantId, input } = opts;
  const at = input.occurredAt ? new Date(input.occurredAt) : new Date();
  const severityInfo = input.severity
    ? { severity: input.severity, confidence: 80, matched: [] }
    : classifySeverity(input.description);
  const severity = severityInfo.severity;

  let correlation: CorrelationResult | null = null;
  let targetIncidentId: string | null = null;

  if (!opts.forceSeparate) {
    const active = await db
      .select({
        id: schema.incidents.id,
        assetId: schema.incidents.assetId,
        category: schema.incidents.category,
        locationText: schema.incidents.locationText,
        lat: schema.incidents.lat,
        lng: schema.incidents.lng,
        createdAt: schema.incidents.createdAt,
        status: schema.incidents.status,
        reportCount: sql<number>`(select count(*)::int from incident_reports r where r.incident_id = ${schema.incidents.id})`,
      })
      .from(schema.incidents)
      .where(and(eq(schema.incidents.tenantId, tenantId), sql`${schema.incidents.createdAt} > now() - interval '72 hours'`))
      .orderBy(desc(schema.incidents.createdAt))
      .limit(200);
    const candidates: CandidateSignal[] = active.map((a) => ({
      id: a.id,
      assetId: a.assetId,
      category: a.category,
      locationText: a.locationText,
      lat: a.lat,
      lng: a.lng,
      createdAt: a.createdAt,
      status: a.status,
      reportCount: a.reportCount,
    }));
    const ranked = rankCandidates(
      {
        category: input.category,
        assetId: input.assetId ?? null,
        locationText: input.locationText,
        lat: input.coordinates?.lat ?? null,
        lng: input.coordinates?.lng ?? null,
        at,
      },
      candidates,
    );
    const best = ranked[0] ?? null;
    correlation = best;
    if (best && best.decision === "LINKED") targetIncidentId = best.candidateId;
  }

  const existing = targetIncidentId
    ? (await db.select().from(schema.incidents).where(and(eq(schema.incidents.id, targetIncidentId), eq(schema.incidents.tenantId, tenantId))).limit(1))[0]
    : undefined;

  let incidentId: string;
  let reference: string;
  let title: string;

  if (existing) {
    incidentId = existing.id;
    reference = existing.reference;
    title = existing.title;
  } else {
    reference = await nextReference(db, tenantId, opts.tenantCode);
    title = titleFor(input.category, input.description);
    const inserted = await db
      .insert(schema.incidents)
      .values({
        tenantId,
        reference,
        title,
        description: input.description,
        category: input.category,
        assetId: input.assetId ?? null,
        locationText: input.locationText,
        lat: input.coordinates?.lat ?? null,
        lng: input.coordinates?.lng ?? null,
        coordinatesProvenance: input.coordinates?.provenance ?? null,
        severity,
        confidence: severityInfo.confidence,
        status: "NEW",
        isDemo: opts.isDemo ?? false,
        firstReportAt: at,
      })
      .returning({ id: schema.incidents.id });
    incidentId = inserted[0]!.id;
    await recordAudit(db, {
      tenantId,
      incidentId,
      actorType: opts.actorType,
      actorId: opts.actorId ?? null,
      actorName: opts.actorName,
      action: "INCIDENT_CREATED",
      toStatus: "NEW",
      detail: `Incident ${reference} created from ${input.source} report`,
      metadata: { severity, category: input.category },
    });
  }

  const reportRows = await db
    .insert(schema.incidentReports)
    .values({
      tenantId,
      incidentId,
      source: input.source,
      description: input.description,
      category: input.category,
      locationText: input.locationText,
      lat: input.coordinates?.lat ?? null,
      lng: input.coordinates?.lng ?? null,
      callerPhone: input.callerPhone ?? null,
      callerName: input.callerName ?? null,
      severity,
      smsConsent: input.smsConsent ?? false,
      callSid: input.callSid ?? null,
      occurredAt: at,
    })
    .returning({ id: schema.incidentReports.id });
  const reportId = reportRows[0]!.id;

  if (correlation && existing) {
    await db.insert(schema.incidentRelationships).values({
      tenantId,
      incidentId: existing.id,
      candidateIncidentId: existing.id,
      reportId,
      decision: correlation.decision,
      score: correlation.score,
      reasons: correlation.reasons,
      decidedBy: "engine",
    });
    await recordAudit(db, {
      tenantId,
      incidentId,
      actorType: opts.actorType,
      actorId: opts.actorId ?? null,
      actorName: opts.actorName,
      action: "REPORT_LINKED",
      detail: `Report linked to existing incident (score ${correlation.score})`,
      metadata: { reasons: correlation.reasons, reportId },
    });
  }

  if (input.smsConsent && input.callerPhone) {
    await db
      .insert(schema.notificationConsents)
      .values({ tenantId, phone: input.callerPhone, consented: true, source: input.source })
      .onConflictDoUpdate({
        target: [schema.notificationConsents.tenantId, schema.notificationConsents.phone],
        set: { consented: true, updatedAt: new Date() },
      });
  }

  return {
    incidentId,
    reportId,
    reference,
    linkedToExisting: Boolean(existing),
    correlation,
    severity,
    title,
  };
}

export interface StatusChangeOptions {
  tenantId: string;
  incidentId: string;
  to: IncidentStatus;
  actorType: "AGENT" | "OPERATOR" | "FIELD" | "SYSTEM";
  actorId?: string | null;
  actorName: string;
  actorRole?: string;
  reason?: string;
}

export async function changeIncidentStatus(db: Db, opts: StatusChangeOptions): Promise<{ ok: boolean; error?: string; from?: string }> {
  const rows = await db
    .select()
    .from(schema.incidents)
    .where(and(eq(schema.incidents.id, opts.incidentId), eq(schema.incidents.tenantId, opts.tenantId)))
    .limit(1);
  const incident = rows[0];
  if (!incident) return { ok: false, error: "Incident not found" };
  const decision = decideTransition({
    from: incident.status,
    to: opts.to,
    actorType: opts.actorType,
    actorRole: opts.actorRole,
    reason: opts.reason,
  });
  if (!decision.allowed) return { ok: false, error: decision.message };
  await db
    .update(schema.incidents)
    .set({
      status: opts.to,
      updatedAt: new Date(),
      ...(opts.to === "VERIFIED_RESOLVED" ? { resolvedAt: new Date() } : {}),
      ...(opts.to === "REOPENED" || opts.to === "IN_PROGRESS" ? { resolvedAt: null } : {}),
    })
    .where(eq(schema.incidents.id, opts.incidentId));
  await recordAudit(db, {
    tenantId: opts.tenantId,
    incidentId: opts.incidentId,
    actorType: opts.actorType,
    actorId: opts.actorId ?? null,
    actorName: opts.actorName,
    action: "STATUS_CHANGED",
    fromStatus: incident.status,
    toStatus: opts.to,
    detail: opts.reason ?? `Status ${incident.status} → ${opts.to}`,
  });
  return { ok: true, from: incident.status };
}

export async function findAssetMatches(
  db: Db,
  tenantId: string,
  query: string,
  category?: string,
  limit = 5,
) {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const rows = await db
    .select()
    .from(schema.infrastructureAssets)
    .where(
      and(
        eq(schema.infrastructureAssets.tenantId, tenantId),
        sql`${schema.infrastructureAssets.archivedAt} IS NULL`,
        category ? eq(schema.infrastructureAssets.category, category as InfrastructureCategory) : sql`true`,
        words.length
          ? sql`(${sql.join(
              words.slice(0, 6).map(
                (w) => sql`(lower(${schema.infrastructureAssets.name}) LIKE ${`%${w}%`} OR lower(${schema.infrastructureAssets.locationName}) LIKE ${`%${w}%`} OR lower(${schema.infrastructureAssets.landmark}) LIKE ${`%${w}%`} OR lower(${schema.infrastructureAssets.description}) LIKE ${`%${w}%`})`,
              ),
              sql` OR `,
            )})`
          : sql`true`,
      ),
    )
    .limit(limit);
  return rows;
}

export async function listTenantTeams(db: Db, tenantId: string) {
  return db.select().from(schema.teams).where(eq(schema.teams.tenantId, tenantId));
}

export async function incidentById(db: Db, tenantId: string, incidentId: string) {
  const rows = await db
    .select()
    .from(schema.incidents)
    .where(and(eq(schema.incidents.id, incidentId), eq(schema.incidents.tenantId, tenantId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function incidentsByIds(db: Db, tenantId: string, ids: string[]) {
  if (!ids.length) return [];
  return db
    .select()
    .from(schema.incidents)
    .where(and(eq(schema.incidents.tenantId, tenantId), inArray(schema.incidents.id, ids)));
}

export function maskedCaller(phone: string | null): string | null {
  return maskPhone(phone);
}
