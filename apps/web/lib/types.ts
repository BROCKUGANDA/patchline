export type Category = "WATER" | "ELECTRICAL" | "STREETLIGHTING" | "ROADS_DRAINAGE" | "COMMUNITY_FACILITY" | "OTHER";
export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IncidentStatus =
  | "NEW" | "TRIAGING" | "AWAITING_REVIEW" | "APPROVED" | "ASSIGNED" | "IN_PROGRESS"
  | "AWAITING_VERIFICATION" | "VERIFIED_RESOLVED" | "CLOSED" | "REOPENED" | "REJECTED" | "DUPLICATE_LINKED";

export interface LoomNodeDTO {
  id: string;
  kind: "ASSET" | "INCIDENT" | "REPORT" | "TEAM";
  label: string;
  sublabel: string;
  status: string;
  category: Category | null;
  severity: Severity | null;
  isDemo: boolean;
}

export interface LoomEdgeDTO {
  id: string;
  source: string;
  target: string;
  kind: "ASSET_LINK" | "REPORT_LINK" | "DISPATCH_LINK" | "CORRELATION";
  active: boolean;
}

export interface LoomGraphDTO {
  nodes: LoomNodeDTO[];
  edges: LoomEdgeDTO[];
  generatedAt: string;
}

export interface IncidentSummary {
  id: string;
  reference: string;
  title: string;
  category: Category;
  severity: Severity;
  status: IncidentStatus;
  locationText: string;
  assetId: string | null;
  assetName: string | null;
  reportCount: number;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface AuditEvent {
  id: string;
  incidentId: string | null;
  actorType: string;
  actorName: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  detail: string;
  createdAt: string;
}

export interface ReportDTO {
  id: string;
  incidentId: string;
  source: string;
  description: string;
  category: Category;
  locationText: string;
  callerPhoneMasked: string | null;
  callerName: string | null;
  severity: Severity;
  createdAt: string;
  callSid: string | null;
}

export interface AssignmentDTO {
  id: string;
  incidentId: string;
  teamId: string;
  teamName: string;
  status: string;
  proposedBy: string;
  approvedBy: string | null;
  externalRef: string | null;
  externalAdapter: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceDTO {
  id: string;
  incidentId: string;
  kind: string;
  content: string;
  url: string | null;
  submittedBy: string;
  createdAt: string;
}

export interface VerificationDTO {
  id: string;
  incidentId: string;
  outcome: string;
  evidenceNotes: string;
  verifiedBy: string;
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  incidentId: string | null;
  kind: string;
  status: string;
  toPhoneMasked: string;
  body: string;
  providerSid: string | null;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface IncidentDetail extends IncidentSummary {
  description: string;
  lat: number | null;
  lng: number | null;
  reports: ReportDTO[];
  correlations: { id: string; decision: string; score: number; reasons: string[]; createdAt: string }[];
  timeline: AuditEvent[];
  assignments: AssignmentDTO[];
  evidence: EvidenceDTO[];
  verifications: VerificationDTO[];
  notifications: NotificationDTO[];
}

export interface OverviewData {
  metrics: {
    activeIncidents: number;
    awaitingReview: number;
    awaitingAssignment: number;
    ongoingWork: number;
    verifiedResolutions: number;
    callsToday: number;
    reportsToday: number;
    linkedReports: number;
  };
  priorityIncidents: IncidentSummary[];
  recentActivity: AuditEvent[];
  loom: LoomGraphDTO;
}

export interface AssetDTO {
  id: string;
  code: string;
  name: string;
  category: Category;
  description: string;
  locationName: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
  condition: string;
  isDemo: boolean;
  archivedAt: string | null;
  createdAt: string;
  openIncidents?: number;
}

export interface TeamDTO {
  id: string;
  name: string;
  specialisations: Category[];
  coverageArea: string;
  status: string;
  activeAssignments: number;
}

export interface ProposalDTO {
  id: string;
  incidentId: string;
  teamId: string;
  teamName: string;
  status: string;
  proposedBy: string;
  notes: string;
  rationale: { score?: number; reasons?: string[] } | Record<string, unknown>;
  createdAt: string;
  reference: string;
  title: string;
  severity: Severity;
  category: Category;
}

export interface AssignmentRowDTO {
  id: string;
  incidentId: string;
  teamId: string;
  teamName: string;
  status: string;
  approvedBy: string | null;
  externalRef: string | null;
  externalAdapter: string | null;
  createdAt: string;
  updatedAt: string;
  reference: string;
  title: string;
}

export interface CallRowDTO {
  id: string;
  callSid: string;
  fromMasked: string;
  toNumber: string;
  status: string;
  stage: string;
  startedAt: string;
  endedAt: string | null;
  incidentId: string | null;
}

export interface CallDetail {
  call: CallRowDTO & { fromNumber: string | null; tenantId: string };
  transcript: { id: string; speaker: string; text: string | null; final: boolean; eventType: string; createdAt: string }[];
  toolCalls: { id: string; tool: string; ok: boolean; error: string | null; createdAt: string }[];
}

export interface AnalyticsData {
  incidentVolume: { date: string; count: number }[];
  byCategory: { category: Category; count: number }[];
  duplicateReduction: { totalReports: number; linkedReports: number; separateIncidents: number };
  timing: { reportToReviewHours: number | null; reviewToAssignmentHours: number | null; assignmentToCompletionHours: number | null };
  verifiedResolutionRate: number | null;
  reopenedRate: number | null;
  smsDelivery: { delivered: number; failed: number; pending: number };
  teamWorkload: { team: string; active: number; completed: number }[];
  recurringAssets: { asset: string; incidents: number }[];
  dataQuality: { realRecords: number; demoRecords: number; insufficient: string[] };
}

export interface IntegrationStatus {
  key: string;
  name: string;
  configured: boolean;
  healthy: boolean | null;
  detail: string;
  mode: "LIVE" | "DEMO" | "SANDBOX" | "DISABLED";
}
