import { z } from "zod";

export const IncidentStatusSchema = z.enum([
  "NEW",
  "TRIAGING",
  "AWAITING_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "AWAITING_VERIFICATION",
  "VERIFIED_RESOLVED",
  "CLOSED",
  "REOPENED",
  "REJECTED",
  "DUPLICATE_LINKED",
]);

export const SeveritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

export const CategorySchema = z.enum([
  "WATER",
  "ELECTRICAL",
  "STREETLIGHTING",
  "ROADS_DRAINAGE",
  "COMMUNITY_FACILITY",
  "OTHER",
]);

export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  provenance: z.enum(["CALLER_GPS", "CALLER_STATED", "ASSET_REGISTRY", "OPERATOR", "GEOCODED"]),
});

export const LoginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(8).max(200),
});

export const RegisterSchema = LoginSchema.extend({
  name: z.string().min(1).max(120),
  tenantName: z.string().min(1).max(160),
});

export const AssetInputSchema = z.object({
  code: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  category: CategorySchema,
  description: z.string().max(4000).optional().default(""),
  locationName: z.string().min(1).max(300),
  landmark: z.string().max(300).optional().default(""),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  condition: z.enum(["OPERATIONAL", "DEGRADED", "OUT_OF_SERVICE", "UNKNOWN", "ARCHIVED"]).optional(),
  isDemo: z.boolean().optional(),
});

export const IncidentFilterSchema = z.object({
  q: z.string().max(200).optional(),
  status: z.string().optional(),
  category: CategorySchema.optional(),
  severity: SeveritySchema.optional(),
  assetId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  cursor: z.string().optional(),
});

export const ReportInputSchema = z.object({
  description: z.string().min(3).max(8000),
  category: CategorySchema,
  assetId: z.string().uuid().nullable().optional(),
  locationText: z.string().min(1).max(500),
  coordinates: CoordinatesSchema.nullable().optional(),
  severity: SeveritySchema.optional(),
  source: z.enum(["VOICE", "SMS", "WEB", "OPERATOR", "SEED"]),
  callerPhone: z.string().max(40).nullable().optional(),
  callerName: z.string().max(120).nullable().optional(),
  smsConsent: z.boolean().optional().default(false),
  callSid: z.string().max(64).nullable().optional(),
  occurredAt: z.string().datetime().nullable().optional(),
});

export const StatusChangeSchema = z.object({
  status: IncidentStatusSchema,
  reason: z.string().max(2000).optional(),
});

export const AssignmentProposalSchema = z.object({
  incidentId: z.string().uuid(),
  teamId: z.string().uuid(),
  notes: z.string().max(2000).optional(),
});

export const AssignmentDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().max(2000).optional(),
});

export const VerificationSchema = z.object({
  outcome: z.enum(["PASS", "FAIL"]),
  evidenceNotes: z.string().min(3).max(4000),
  evidenceUrl: z.string().url().max(2000).nullable().optional(),
});

export const TeamInputSchema = z.object({
  name: z.string().min(1).max(160),
  specialisations: z.array(CategorySchema).min(1),
  coverageArea: z.string().max(300).default(""),
  status: z.enum(["AVAILABLE", "BUSY", "OFFLINE"]).optional(),
});

export const EvidenceInputSchema = z.object({
  kind: z.enum(["NOTE", "PHOTO_URL", "DOCUMENT_URL", "FIELD_REPORT"]),
  content: z.string().min(1).max(8000),
  url: z.string().url().max(2000).nullable().optional(),
});

export type AssetInput = z.infer<typeof AssetInputSchema>;
export type ReportInput = z.infer<typeof ReportInputSchema>;
export type IncidentFilter = z.infer<typeof IncidentFilterSchema>;
export type TeamInput = z.infer<typeof TeamInputSchema>;
