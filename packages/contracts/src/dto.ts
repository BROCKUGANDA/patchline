import type {
  AssignmentStatus,
  CallStatus,
  ConversationStage,
  IncidentStatus,
  NotificationKind,
  NotificationStatus,
  ReportSource,
  Severity,
  Speaker,
  TenantRole,
  InfrastructureCategory,
} from "./domain.ts";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  tenantId: string;
  tenantName: string;
  role: TenantRole;
}

export interface AssetDTO {
  id: string;
  code: string;
  name: string;
  category: InfrastructureCategory;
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

export interface ReportDTO {
  id: string;
  incidentId: string;
  source: ReportSource;
  description: string;
  category: InfrastructureCategory;
  locationText: string;
  lat: number | null;
  lng: number | null;
  callerPhoneMasked: string | null;
  callerName: string | null;
  severity: Severity;
  createdAt: string;
  callSid: string | null;
}

export interface CorrelationDTO {
  id: string;
  decision: string;
  score: number;
  reasons: string[];
  createdAt: string;
}

export interface IncidentSummaryDTO {
  id: string;
  reference: string;
  title: string;
  category: InfrastructureCategory;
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

export interface IncidentDetailDTO extends IncidentSummaryDTO {
  description: string;
  lat: number | null;
  lng: number | null;
  reports: ReportDTO[];
  correlations: CorrelationDTO[];
  timeline: AuditEventDTO[];
  assignments: AssignmentDTO[];
  evidence: EvidenceDTO[];
  verifications: VerificationDTO[];
  notifications: NotificationDTO[];
}

export interface AuditEventDTO {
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

export interface AssignmentDTO {
  id: string;
  incidentId: string;
  teamId: string;
  teamName: string;
  status: AssignmentStatus;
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
  kind: NotificationKind;
  status: NotificationStatus;
  toPhoneMasked: string;
  body: string;
  providerSid: string | null;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface TeamDTO {
  id: string;
  name: string;
  specialisations: InfrastructureCategory[];
  coverageArea: string;
  status: string;
  activeAssignments: number;
}

export interface CallDTO {
  id: string;
  callSid: string;
  fromMasked: string;
  toNumber: string;
  status: CallStatus;
  stage: ConversationStage;
  startedAt: string;
  endedAt: string | null;
  incidentId: string | null;
  transcript?: TranscriptLineDTO[];
}

export interface TranscriptLineDTO {
  id: string;
  speaker: Speaker;
  text: string;
  final: boolean;
  createdAt: string;
}

export interface OverviewDTO {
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
  priorityIncidents: IncidentSummaryDTO[];
  recentActivity: AuditEventDTO[];
  loom: LoomGraphDTO;
}

export interface LoomNodeDTO {
  id: string;
  kind: "ASSET" | "INCIDENT" | "REPORT" | "TEAM";
  label: string;
  sublabel: string;
  status: string;
  category: InfrastructureCategory | null;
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

export interface AnalyticsDTO {
  incidentVolume: { date: string; count: number }[];
  byCategory: { category: InfrastructureCategory; count: number }[];
  duplicateReduction: { totalReports: number; linkedReports: number; separateIncidents: number };
  timing: {
    reportToReviewHours: number | null;
    reviewToAssignmentHours: number | null;
    assignmentToCompletionHours: number | null;
  };
  verifiedResolutionRate: number | null;
  reopenedRate: number | null;
  smsDelivery: { delivered: number; failed: number; pending: number };
  teamWorkload: { team: string; active: number; completed: number }[];
  recurringAssets: { asset: string; incidents: number }[];
  dataQuality: { realRecords: number; demoRecords: number; insufficient: string[] };
}

export interface IntegrationStatusDTO {
  key: string;
  name: string;
  configured: boolean;
  healthy: boolean | null;
  detail: string;
  mode: "LIVE" | "DEMO" | "SANDBOX" | "DISABLED";
}

export interface ApiError {
  error: string;
  code?: string;
  details?: unknown;
}
