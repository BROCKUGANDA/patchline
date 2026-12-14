import {
  pgTable,
  uuid,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  jsonb,
  index,
  uniqueIndex,
  pgEnum,
  serial,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const now = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const incidentStatusEnum = pgEnum("incident_status", [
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

export const severityEnum = pgEnum("severity", ["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

export const categoryEnum = pgEnum("infra_category", [
  "WATER",
  "ELECTRICAL",
  "STREETLIGHTING",
  "ROADS_DRAINAGE",
  "COMMUNITY_FACILITY",
  "OTHER",
]);

export const tenants = pgTable("tenants", {
  id: id(),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [uniqueIndex("tenants_slug_uq").on(t.slug)]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  failedLoginCount: integer("failed_login_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  mfaSecret: text("mfa_secret"),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  mfaBackupCodeHashes: jsonb("mfa_backup_code_hashes").$type<string[]>().notNull().default([]),
  createdAt: now(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email)]);

export const passwordResets = pgTable("password_resets", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: now(),
}, (t) => [uniqueIndex("password_resets_token_uq").on(t.tokenHash), index("password_resets_user_idx").on(t.userId)]);

export const tenantMemberships = pgTable("tenant_memberships", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  createdAt: now(),
}, (t) => [
  uniqueIndex("membership_tenant_user_uq").on(t.tenantId, t.userId),
  index("membership_user_idx").on(t.userId),
]);

export const roles = pgTable("roles", {
  id: id(),
  key: text("key").notNull(),
  label: text("label").notNull(),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
}, (t) => [uniqueIndex("roles_key_uq").on(t.key)]);

export const phoneNumbers = pgTable("phone_numbers", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  e164: text("e164").notNull(),
  label: text("label").notNull().default(""),
  capabilities: jsonb("capabilities").$type<string[]>().notNull().default(["voice", "sms"]),
  active: boolean("active").notNull().default(true),
  createdAt: now(),
}, (t) => [
  uniqueIndex("phone_e164_uq").on(t.e164),
  index("phone_tenant_idx").on(t.tenantId),
]);

export const assetCategories = pgTable("asset_categories", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  label: text("label").notNull(),
  icon: text("icon").notNull().default("generic"),
  createdAt: now(),
}, (t) => [uniqueIndex("asset_cat_tenant_key_uq").on(t.tenantId, t.key)]);

export const infrastructureAssets = pgTable("infrastructure_assets", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  name: text("name").notNull(),
  category: categoryEnum("category").notNull(),
  description: text("description").notNull().default(""),
  locationName: text("location_name").notNull(),
  landmark: text("landmark").notNull().default(""),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  condition: text("condition").notNull().default("UNKNOWN"),
  isDemo: boolean("is_demo").notNull().default(false),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("assets_tenant_code_uq").on(t.tenantId, t.code),
  index("assets_tenant_category_idx").on(t.tenantId, t.category),
  index("assets_tenant_name_idx").on(t.tenantId, t.name),
]);

export const incidents = pgTable("incidents", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  reference: text("reference").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: categoryEnum("category").notNull(),
  assetId: uuid("asset_id").references(() => infrastructureAssets.id, { onDelete: "set null" }),
  locationText: text("location_text").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  coordinatesProvenance: text("coordinates_provenance"),
  severity: severityEnum("severity").notNull().default("MEDIUM"),
  confidence: integer("confidence").notNull().default(0),
  status: incidentStatusEnum("status").notNull().default("NEW"),
  isDemo: boolean("is_demo").notNull().default(false),
  parentIncidentId: uuid("parent_incident_id"),
  firstReportAt: timestamp("first_report_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("incidents_reference_uq").on(t.reference),
  index("incidents_tenant_status_idx").on(t.tenantId, t.status),
  index("incidents_tenant_asset_idx").on(t.tenantId, t.assetId),
  index("incidents_tenant_created_idx").on(t.tenantId, t.createdAt),
]);

export const incidentReports = pgTable("incident_reports", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  description: text("description").notNull(),
  category: categoryEnum("category").notNull(),
  locationText: text("location_text").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  callerPhone: text("caller_phone"),
  callerName: text("caller_name"),
  severity: severityEnum("severity").notNull().default("MEDIUM"),
  smsConsent: boolean("sms_consent").notNull().default(false),
  callSid: text("call_sid"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [
  index("reports_incident_idx").on(t.incidentId),
  index("reports_tenant_created_idx").on(t.tenantId, t.createdAt),
]);

export const incidentRelationships = pgTable("incident_relationships", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  candidateIncidentId: uuid("candidate_incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  reportId: uuid("report_id").references(() => incidentReports.id, { onDelete: "set null" }),
  decision: text("decision").notNull(),
  score: integer("score").notNull(),
  reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
  decidedBy: text("decided_by").notNull().default("engine"),
  createdAt: now(),
}, (t) => [
  index("relationships_incident_idx").on(t.incidentId),
  index("relationships_candidate_idx").on(t.candidateIncidentId),
]);

export const calls = pgTable("calls", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  callSid: text("call_sid").notNull(),
  fromNumber: text("from_number"),
  toNumber: text("to_number").notNull(),
  status: text("status").notNull().default("IN_PROGRESS"),
  stage: text("stage").notNull().default("GREETING"),
  incidentId: uuid("incident_id").references(() => incidents.id, { onDelete: "set null" }),
  startedAt: now(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  lastEventAt: timestamp("last_event_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("calls_sid_uq").on(t.callSid),
  index("calls_tenant_started_idx").on(t.tenantId, t.startedAt),
]);

export const callSessions = pgTable("call_sessions", {
  id: id(),
  callId: uuid("call_id").notNull().references(() => calls.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  sessionKey: text("session_key").notNull(),
  state: jsonb("state").$type<Record<string, unknown>>().notNull().default({}),
  lastSeq: integer("last_seq").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("call_sessions_key_uq").on(t.sessionKey)]);

export const conversationEvents = pgTable("conversation_events", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  callId: uuid("call_id").notNull().references(() => calls.id, { onDelete: "cascade" }),
  seq: integer("seq").notNull(),
  eventType: text("event_type").notNull(),
  speaker: text("speaker"),
  text: text("text"),
  final: boolean("final").notNull().default(false),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [
  uniqueIndex("conv_events_call_seq_uq").on(t.callId, t.seq),
  index("conv_events_tenant_idx").on(t.tenantId, t.createdAt),
]);

export const agentToolCalls = pgTable("agent_tool_calls", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  callId: uuid("call_id").references(() => calls.id, { onDelete: "set null" }),
  toolName: text("tool_name").notNull(),
  arguments: jsonb("arguments").$type<Record<string, unknown>>().notNull().default({}),
  result: jsonb("result").$type<Record<string, unknown>>().notNull().default({}),
  ok: boolean("ok").notNull().default(true),
  error: text("error"),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: now(),
}, (t) => [index("tool_calls_tenant_idx").on(t.tenantId, t.createdAt)]);

export const teams = pgTable("teams", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  specialisations: jsonb("specialisations").$type<string[]>().notNull().default([]),
  coverageArea: text("coverage_area").notNull().default(""),
  status: text("status").notNull().default("AVAILABLE"),
  createdAt: now(),
}, (t) => [index("teams_tenant_idx").on(t.tenantId)]);

export const teamMembers = pgTable("team_members", {
  id: id(),
  teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("field"),
  createdAt: now(),
});

export const dispatchRequests = pgTable("dispatch_requests", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("PROPOSED"),
  proposedBy: text("proposed_by").notNull(),
  rationale: jsonb("rationale").$type<Record<string, unknown>>().notNull().default({}),
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  rejectedBy: text("rejected_by"),
  rejectionReason: text("rejection_reason"),
  notes: text("notes").notNull().default(""),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("dispatch_incident_idx").on(t.incidentId),
  index("dispatch_tenant_status_idx").on(t.tenantId, t.status),
]);

export const assignments = pgTable("assignments", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  dispatchRequestId: uuid("dispatch_request_id").references(() => dispatchRequests.id, { onDelete: "set null" }),
  teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("APPROVED"),
  approvedBy: text("approved_by"),
  externalRef: text("external_ref"),
  externalAdapter: text("external_adapter"),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("assignments_incident_idx").on(t.incidentId),
  index("assignments_team_idx").on(t.teamId),
]);

export const workOrders = pgTable("work_orders", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  assignmentId: uuid("assignment_id").notNull().references(() => assignments.id, { onDelete: "cascade" }),
  adapter: text("adapter").notNull(),
  externalId: text("external_id").notNull(),
  status: text("status").notNull().default("OPEN"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationConsents = pgTable("notification_consents", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  phone: text("phone").notNull(),
  consented: boolean("consented").notNull().default(false),
  optedOut: boolean("opted_out").notNull().default(false),
  source: text("source").notNull().default("VOICE"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("consent_tenant_phone_uq").on(t.tenantId, t.phone)]);

export const notifications = pgTable("notifications", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").references(() => incidents.id, { onDelete: "set null" }),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("QUEUED"),
  toPhone: text("to_phone").notNull(),
  body: text("body").notNull(),
  providerSid: text("provider_sid"),
  idempotencyKey: text("idempotency_key").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  provider: text("provider").notNull().default("twilio"),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("notifications_idem_uq").on(t.idempotencyKey),
  index("notifications_incident_idx").on(t.incidentId),
  index("notifications_tenant_status_idx").on(t.tenantId, t.status),
]);

export const notificationDeliveryEvents = pgTable("notification_delivery_events", {
  id: id(),
  notificationId: uuid("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
  providerSid: text("provider_sid"),
  providerStatus: text("provider_status").notNull(),
  errorCode: text("error_code"),
  raw: jsonb("raw").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [index("delivery_events_notification_idx").on(t.notificationId)]);

export const incidentEvidence = pgTable("incident_evidence", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  content: text("content").notNull(),
  url: text("url"),
  submittedBy: text("submitted_by").notNull(),
  createdAt: now(),
}, (t) => [index("evidence_incident_idx").on(t.incidentId)]);

export const verificationRecords = pgTable("verification_records", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
  outcome: text("outcome").notNull(),
  evidenceNotes: text("evidence_notes").notNull(),
  verifiedBy: text("verified_by").notNull(),
  createdAt: now(),
}, (t) => [index("verification_incident_idx").on(t.incidentId)]);

export const integrationConnections = pgTable("integration_connections", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  adapter: text("adapter").notNull(),
  mode: text("mode").notNull().default("DISABLED"),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
  lastHealthCheckAt: timestamp("last_health_check_at", { withTimezone: true }),
  lastHealthStatus: text("last_health_status"),
  createdAt: now(),
}, (t) => [uniqueIndex("integration_tenant_provider_uq").on(t.tenantId, t.provider)]);

export const auditEvents = pgTable("audit_events", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  incidentId: uuid("incident_id").references(() => incidents.id, { onDelete: "set null" }),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id"),
  actorName: text("actor_name").notNull(),
  action: text("action").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  detail: text("detail").notNull().default(""),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [
  index("audit_tenant_created_idx").on(t.tenantId, t.createdAt),
  index("audit_incident_idx").on(t.incidentId),
]);

export const idempotencyRecords = pgTable("idempotency_records", {
  id: id(),
  scope: text("scope").notNull(),
  key: text("key").notNull(),
  result: jsonb("result").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [uniqueIndex("idem_scope_key_uq").on(t.scope, t.key)]);

export const tenantSettings = pgTable("tenant_settings", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("tenant_settings_key_uq").on(t.tenantId, t.key)]);

export const demoScenarios = pgTable("demo_scenarios", {
  id: id(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  label: text("label").notNull(),
  description: text("description").notNull().default(""),
  state: jsonb("state").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [uniqueIndex("demo_scenario_key_uq").on(t.tenantId, t.key)]);

export const authSessions = pgTable("auth_sessions", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: now(),
}, (t) => [uniqueIndex("auth_sessions_token_uq").on(t.tokenHash), index("auth_sessions_user_idx").on(t.userId)]);

export const eventStream = pgTable("event_stream", {
  id: serial("id").primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: now(),
}, (t) => [index("event_stream_tenant_idx").on(t.tenantId, t.id)]);

export const jobs = pgTable("jobs", {
  id: id(),
  tenantId: uuid("tenant_id"),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("QUEUED"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  lastError: text("last_error"),
  idempotencyKey: text("idempotency_key"),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("jobs_status_run_idx").on(t.status, t.runAt),
  index("jobs_tenant_idx").on(t.tenantId, t.createdAt),
  uniqueIndex("jobs_idem_uq").on(t.idempotencyKey),
]);

export const featureFlags = pgTable("feature_flags", {
  id: id(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  description: text("description").notNull().default(""),
  updatedBy: text("updated_by"),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("feature_flags_tenant_key_uq").on(t.tenantId, t.key), index("feature_flags_key_idx").on(t.key)]);

export const clientErrors = pgTable("client_errors", {
  id: id(),
  tenantId: uuid("tenant_id"),
  userId: uuid("user_id"),
  message: text("message").notNull(),
  stack: text("stack"),
  url: text("url"),
  userAgent: text("user_agent"),
  traceId: text("trace_id"),
  createdAt: now(),
}, (t) => [index("client_errors_tenant_created_idx").on(t.tenantId, t.createdAt)]);
