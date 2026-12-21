import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { ToolRegistry, type ToolContext, type ToolResult } from "@patchline/agent";
import {
  createIncidentDraftArgs,
  findAssetsArgs,
  findSimilarIncidentsArgs,
  lookupIncidentArgs,
  proposeDispatchArgs,
  recordSmsConsentArgs,
  requestHumanArgs,
  sendSmsArgs,
  submitReportArgs,
} from "@patchline/agent";
import type { InfrastructureCategory } from "@patchline/contracts";
import { schema, type Db } from "@patchline/database";
import { classifySeverity, normaliseReference, rankCandidates } from "@patchline/incident-engine";
import { redactSensitive } from "@patchline/security";
import { recordAudit } from "../audit.ts";
import type { EventBus } from "../events.ts";
import type { WorkOrderAdapter } from "@patchline/integrations";
import { createReport, findAssetMatches } from "./incidents.ts";
import { createProposal, proposeTeam } from "./dispatch.ts";
import { queueNotification, TEMPLATES, type NotificationContext } from "./notifications.ts";

export interface ToolDeps {
  db: Db;
  bus: EventBus;
  tenantId: string;
  tenantName: string;
  tenantCode: string;
  baseUrl: string;
  notification: NotificationContext;
  dispatch: { adapter: WorkOrderAdapter };
  session: {
    callId: string | null;
    callSid: string | null;
    incidentId: string | null;
    setIncident: (id: string | null) => void;
    drafts: Map<string, Record<string, unknown>>;
    handoffRequested: boolean;
    smsConsent: boolean;
  };
}

function categoryFromText(text: string): InfrastructureCategory | undefined {
  const t = text.toLowerCase();
  if (/water|pump|tap|pipe|leak|well|borehole|tank/.test(t)) return "WATER";
  if (/power|electric|transformer|outage|wire|meter/.test(t)) return "ELECTRICAL";
  if (/light|lamp|street ?light|bulb/.test(t)) return "STREETLIGHTING";
  if (/road|drain|pothole|gutter|bridge|flood/.test(t)) return "ROADS_DRAINAGE";
  if (/hall|building|school|toilet|market/.test(t)) return "COMMUNITY_FACILITY";
  return undefined;
}

/**
 * Builds the controlled tool registry for one call. Every tool is tenant-scoped
 * and backed by the same services the operator UI uses. There is deliberately
 * no tool that approves a dispatch.
 */
export function buildAgentRegistry(deps: ToolDeps): ToolRegistry {
  const { db, tenantId } = deps;
  const registry = new ToolRegistry();

  registry.register({
    name: "find_assets",
    description: "Look up registered infrastructure assets near the caller using a landmark, name or description. Call before asking the caller to repeat location details.",
    parameters: { type: "object", properties: { query: { type: "string" }, category: { type: "string" } }, required: ["query"] },
    handler: async (raw): Promise<ToolResult> => {
      const args = findAssetsArgs.parse(raw);
      const assets = await findAssetMatches(db, tenantId, args.query, args.category ?? categoryFromText(args.query));
      if (!assets.length) {
        return {
          ok: true,
          data: { assets: [], suggestedCategory: categoryFromText(args.query) ?? null },
          spoken: "I couldn't find a registered asset for that. I'll record it as a new location.",
        };
      }
      return {
        ok: true,
        data: {
          assets: assets.map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            locationName: a.locationName,
            landmark: a.landmark,
            condition: a.condition,
            isDemo: a.isDemo,
          })),
        },
        spoken: `I found ${assets.length === 1 ? assets[0]!.name : `${assets.length} matching assets, the closest being ${assets[0]!.name}`}.`,
      };
    },
  });

  registry.register({
    name: "find_similar_incidents",
    description: "Search active incidents for a possibly related report. Use after identifying the asset and category.",
    parameters: {
      type: "object",
      properties: { category: { type: "string" }, assetId: { type: "string" }, locationText: { type: "string" }, summary: { type: "string" } },
      required: ["category", "locationText", "summary"],
    },
    handler: async (raw): Promise<ToolResult> => {
      const args = findSimilarIncidentsArgs.parse(raw);
      const rows = await db
        .select({
          id: schema.incidents.id,
          reference: schema.incidents.reference,
          assetId: schema.incidents.assetId,
          category: schema.incidents.category,
          locationText: schema.incidents.locationText,
          lat: schema.incidents.lat,
          lng: schema.incidents.lng,
          createdAt: schema.incidents.createdAt,
          status: schema.incidents.status,
          title: schema.incidents.title,
          reportCount: sql<number>`(select count(*)::int from incident_reports r where r.incident_id = ${schema.incidents.id})`,
        })
        .from(schema.incidents)
        .where(and(eq(schema.incidents.tenantId, tenantId), sql`${schema.incidents.createdAt} > now() - interval '72 hours'`))
        .limit(100);
      const ranked = rankCandidates(
        {
          category: args.category,
          assetId: args.assetId ?? null,
          locationText: args.locationText,
          lat: null,
          lng: null,
          at: new Date(),
        },
        rows.map((r) => ({ ...r, createdAt: r.createdAt })),
      );
      const byId = new Map(rows.map((r) => [r.id, r]));
      const matches = ranked
        .filter((r) => r.decision !== "SEPARATE")
        .map((r) => ({
          incidentId: r.candidateId,
          reference: byId.get(r.candidateId)?.reference,
          title: byId.get(r.candidateId)?.title,
          score: r.score,
          decision: r.decision,
          reasons: r.reasons,
        }));
      return {
        ok: true,
        data: { matches },
        spoken: matches.length
          ? `There is already a related report${matches.length > 1 ? "s" : ""} for that issue.`
          : "No related report was found.",
      };
    },
  });

  registry.register({
    name: "create_incident_draft",
    description: "Prepare a structured incident draft from the caller's report. Does not create anything yet.",
    parameters: {
      type: "object",
      properties: {
        category: { type: "string" },
        assetId: { type: "string" },
        locationText: { type: "string" },
        problem: { type: "string" },
        severityHint: { type: "string" },
        callerName: { type: "string" },
      },
      required: ["category", "locationText", "problem"],
    },
    mutating: false,
    handler: async (raw): Promise<ToolResult> => {
      const args = createIncidentDraftArgs.parse(raw);
      const draftId = randomUUID();
      deps.session.drafts.set(draftId, args);
      const severity = classifySeverity(args.problem).severity;
      return {
        ok: true,
        data: { draftId, category: args.category, locationText: args.locationText, problem: args.problem, severity },
        spoken: `Draft ready: ${args.problem} at ${args.locationText}.`,
      };
    },
  });

  registry.register({
    name: "submit_report",
    description: "Submit a caller-confirmed incident draft. Only call after the caller explicitly agreed.",
    parameters: {
      type: "object",
      properties: {
        draftId: { type: "string" },
        confirmedByCaller: { type: "boolean" },
        smsConsent: { type: "boolean" },
        callerPhone: { type: "string" },
      },
      required: ["draftId", "confirmedByCaller"],
    },
    mutating: true,
    handler: async (raw, ctx): Promise<ToolResult> => {
      const args = submitReportArgs.parse(raw);
      if (args.confirmedByCaller !== true) return { ok: false, error: "Caller confirmation is required before submitting" };
      let draft = deps.session.drafts.get(args.draftId);
      if (!draft) {
        // Models sometimes mangle the UUID (case, hyphenation). Look up loosely
        // by the first 8 hex characters before giving up.
        const head = args.draftId.replace(/[^0-9a-f]/gi, "").slice(0, 8).toLowerCase();
        for (const [key, value] of deps.session.drafts) if (key.replace(/-/g, "").slice(0, 8) === head) { draft = value; break; }
      }
      if (!draft) {
        return {
          ok: false,
          error: "Unknown or expired draft. Call create_incident_draft again and use the new draftId exactly as returned.",
        };
      }
      const result = await createReport(db, {
        tenantId,
        tenantCode: deps.tenantCode,
        actorType: "AGENT",
        actorName: "PATCHLINE voice agent",
        input: {
          description: String(draft.problem),
          category: draft.category as InfrastructureCategory,
          assetId: (draft.assetId as string | undefined) ?? null,
          locationText: String(draft.locationText),
          severity: undefined,
          source: "VOICE",
          callerPhone: ctx.callerPhone ?? args.callerPhone ?? null,
          callerName: (draft.callerName as string | undefined) ?? null,
          smsConsent: args.smsConsent,
          callSid: ctx.callSid,
        },
      });
      deps.session.setIncident(result.incidentId);
      deps.session.smsConsent = args.smsConsent;
      deps.bus.publish(tenantId, "incident.created", {
        incidentId: result.incidentId,
        reference: result.reference,
        linked: result.linkedToExisting,
        severity: result.severity,
        title: result.title,
      });
      return {
        ok: true,
        data: {
          incidentId: result.incidentId,
          reference: result.reference,
          linkedToExisting: result.linkedToExisting,
          correlationScore: result.correlation?.score ?? null,
        },
        spoken: result.linkedToExisting
          ? `Your report has been added to the existing incident ${result.reference}.`
          : `Your report is filed as ${result.reference}.`,
      };
    },
  });

  registry.register({
    name: "lookup_incident_status",
    description: "Check the status of an incident by reference. The caller's phone must match the reporting phone unless they are staff.",
    parameters: { type: "object", properties: { reference: { type: "string" }, callerPhone: { type: "string" } }, required: ["reference"] },
    handler: async (raw, ctx): Promise<ToolResult> => {
      const args = lookupIncidentArgs.parse(raw);
      const rows = await db
        .select()
        .from(schema.incidents)
        .where(and(eq(schema.incidents.tenantId, tenantId), eq(schema.incidents.reference, normaliseReference(args.reference))))
        .limit(1);
      const inc = rows[0];
      if (!inc) return { ok: false, error: "No incident with that reference", spoken: "I couldn't find an incident with that reference." };
      const reports = await db
        .select({ phone: schema.incidentReports.callerPhone })
        .from(schema.incidentReports)
        .where(eq(schema.incidentReports.incidentId, inc.id));
      const phone = ctx.callerPhone;
      const authorised = phone && reports.some((r) => r.phone === phone);
      if (!authorised) {
        return {
          ok: false,
          error: "Caller verification failed",
          spoken: "For privacy I can only share details with the phone number that made the report.",
        };
      }
      return {
        ok: true,
        data: { reference: inc.reference, status: inc.status, title: inc.title, updatedAt: inc.updatedAt },
        spoken: `Incident ${inc.reference} is currently ${inc.status.replace(/_/g, " ").toLowerCase()}.`,
      };
    },
  });

  registry.register({
    name: "record_sms_consent",
    description: "Record the caller's explicit SMS consent decision.",
    parameters: { type: "object", properties: { phone: { type: "string" }, consented: { type: "boolean" } }, required: ["phone", "consented"] },
    handler: async (raw): Promise<ToolResult> => {
      const args = recordSmsConsentArgs.parse(raw);
      await db
        .insert(schema.notificationConsents)
        .values({ tenantId, phone: args.phone, consented: args.consented, source: "VOICE" })
        .onConflictDoUpdate({
          target: [schema.notificationConsents.tenantId, schema.notificationConsents.phone],
          set: { consented: args.consented, updatedAt: new Date() },
        });
      deps.session.smsConsent = args.consented;
      return { ok: true, data: args, spoken: args.consented ? "Thanks, I've noted your consent." : "Understood, no messages will be sent." };
    },
  });

  registry.register({
    name: "send_sms",
    description: "Send an SMS update for an incident. Requires prior recorded consent.",
    parameters: { type: "object", properties: { incidentId: { type: "string" }, kind: { type: "string" }, body: { type: "string" } }, required: ["incidentId", "kind", "body"] },
    mutating: true,
    handler: async (raw, ctx): Promise<ToolResult> => {
      const args = sendSmsArgs.parse(raw);
      const phone = ctx.callerPhone;
      if (!phone) return { ok: false, error: "No caller phone available for SMS" };
      const inc = (await db.select().from(schema.incidents).where(and(eq(schema.incidents.id, args.incidentId), eq(schema.incidents.tenantId, tenantId))).limit(1))[0];
      if (!inc) return { ok: false, error: "Incident not found" };
      const body = TEMPLATES[args.kind]({ reference: inc.reference, tenant: deps.tenantName, baseUrl: deps.baseUrl }) === args.body
        ? args.body
        : redactSensitive(args.body);
      const res = await queueNotification(deps.notification, {
        incidentId: inc.id,
        kind: args.kind,
        toPhone: phone,
        body,
        idempotencyKey: `sms:${args.kind}:${inc.id}:${phone}`,
      });
      if (res.status === "SUPPRESSED") return { ok: false, error: res.error ?? "No consent", spoken: "I can't send a message without your consent." };
      if (res.status === "FAILED") return { ok: false, error: res.error, spoken: "I couldn't send the message, but your incident is recorded." };
      return { ok: true, data: { status: res.status }, spoken: "I've sent that to you by text." };
    },
  });

  registry.register({
    name: "request_human_handoff",
    description: "Ask a human operator to take over the call, preserving context.",
    parameters: { type: "object", properties: { reason: { type: "string" }, urgency: { type: "string" } }, required: ["reason"] },
    handler: async (raw): Promise<ToolResult> => {
      const args = requestHumanArgs.parse(raw);
      deps.session.handoffRequested = true;
      await recordAudit(db, {
        tenantId,
        incidentId: deps.session.incidentId,
        actorType: "AGENT",
        actorName: "PATCHLINE voice agent",
        action: "HUMAN_HANDOFF_REQUESTED",
        detail: `[${args.urgency}] ${redactSensitive(args.reason)}`,
      });
      deps.bus.publish(tenantId, "call.handoff", { callId: deps.session.callId, reason: args.reason, urgency: args.urgency });
      return { ok: true, data: args, spoken: "I've logged a request for a human operator to follow up with you." };
    },
  });

  registry.register({
    name: "propose_dispatch",
    description: "Propose a team assignment for operator review. Never approves it.",
    parameters: { type: "object", properties: { incidentId: { type: "string" }, notes: { type: "string" } }, required: ["incidentId"] },
    handler: async (raw): Promise<ToolResult> => {
      const args = proposeDispatchArgs.parse(raw);
      const ranking = await proposeTeam(db, tenantId, args.incidentId);
      if (!ranking.length) return { ok: false, error: "No teams available" };
      const top = ranking[0]!;
      const proposal = await createProposal(
        { db, bus: deps.bus, adapter: deps.dispatch.adapter, tenantId },
        { incidentId: args.incidentId, teamId: top.teamId, proposedBy: "PATCHLINE voice agent", notes: args.notes },
      );
      return {
        ok: true,
        data: { proposalId: proposal.id, team: top.teamName, score: top.score },
        spoken: `I've proposed ${top.teamName} for the work. An operator will review and approve it.`,
      };
    },
  });

  return registry;
}
