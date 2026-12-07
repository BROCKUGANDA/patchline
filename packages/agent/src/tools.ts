import { z } from "zod";

export const CATEGORY_VALUES = [
  "WATER",
  "ELECTRICAL",
  "STREETLIGHTING",
  "ROADS_DRAINAGE",
  "COMMUNITY_FACILITY",
  "OTHER",
] as const;

export const findAssetsArgs = z.object({
  query: z.string().max(300).describe("Landmark, name or description of the infrastructure the caller mentioned"),
  category: z.enum(CATEGORY_VALUES).optional().describe("Category only if the caller clearly indicated it"),
});

export const findSimilarIncidentsArgs = z.object({
  category: z.enum(CATEGORY_VALUES),
  assetId: z.string().uuid().nullable().optional(),
  locationText: z.string().max(500),
  summary: z.string().max(1000).describe("Short factual summary of the problem reported"),
});

export const createIncidentDraftArgs = z.object({
  category: z.enum(CATEGORY_VALUES),
  assetId: z.string().uuid().nullable().optional(),
  locationText: z.string().min(1).max(500),
  problem: z.string().min(3).max(4000).describe("What is wrong, in the caller's terms"),
  severityHint: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  callerName: z.string().max(120).nullable().optional(),
});

export const submitReportArgs = z.object({
  draftId: z.string().uuid().describe("Draft returned by create_incident_draft"),
  confirmedByCaller: z.literal(true).describe("Only when the caller explicitly agreed to submit"),
  smsConsent: z.boolean().describe("Caller explicitly agreed to SMS updates"),
  callerPhone: z.string().max(40).nullable().optional(),
});

export const lookupIncidentArgs = z.object({
  reference: z.string().max(40),
  callerPhone: z.string().max(40).nullable().optional().describe("Phone the caller is calling from, for verification"),
});

export const recordSmsConsentArgs = z.object({
  phone: z.string().max(40),
  consented: z.boolean(),
});

export const sendSmsArgs = z.object({
  incidentId: z.string().uuid(),
  kind: z.enum([
    "INCIDENT_REFERENCE",
    "INCIDENT_ASSIGNED",
    "WORK_STARTED",
    "ADDITIONAL_INFO_REQUESTED",
    "AWAITING_VERIFICATION",
    "VERIFIED_RESOLVED",
    "INCIDENT_REOPENED",
  ]),
  body: z.string().max(480),
});

export const requestHumanArgs = z.object({
  reason: z.string().min(3).max(1000),
  urgency: z.enum(["NORMAL", "URGENT"]).default("NORMAL"),
});

export const proposeDispatchArgs = z.object({
  incidentId: z.string().uuid(),
  notes: z.string().max(1000).optional(),
});
