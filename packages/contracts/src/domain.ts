export type TenantRole = "ADMIN" | "OPERATOR" | "REVIEWER" | "FIELD" | "VIEWER";

export type IncidentStatus =
  | "NEW"
  | "TRIAGING"
  | "AWAITING_REVIEW"
  | "APPROVED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "AWAITING_VERIFICATION"
  | "VERIFIED_RESOLVED"
  | "CLOSED"
  | "REOPENED"
  | "REJECTED"
  | "DUPLICATE_LINKED";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type InfrastructureCategory =
  | "WATER"
  | "ELECTRICAL"
  | "STREETLIGHTING"
  | "ROADS_DRAINAGE"
  | "COMMUNITY_FACILITY"
  | "OTHER";

export type ReportSource = "VOICE" | "SMS" | "WEB" | "OPERATOR" | "SEED";

export type AssignmentStatus =
  | "AWAITING_ASSIGNMENT"
  | "PROPOSED"
  | "APPROVED"
  | "TEAM_NOTIFIED"
  | "TEAM_ACCEPTED"
  | "EN_ROUTE"
  | "WORK_STARTED"
  | "WORK_COMPLETED"
  | "AWAITING_VERIFICATION"
  | "VERIFIED"
  | "REJECTED"
  | "REASSIGNED"
  | "CANCELLED"
  | "EXPIRED";

export type NotificationKind =
  | "INCIDENT_RECEIVED"
  | "INCIDENT_REFERENCE"
  | "INCIDENT_ASSIGNED"
  | "WORK_STARTED"
  | "ADDITIONAL_INFO_REQUESTED"
  | "AWAITING_VERIFICATION"
  | "VERIFIED_RESOLVED"
  | "INCIDENT_REOPENED";

export type NotificationStatus =
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "FAILED"
  | "UNDELIVERED"
  | "SUPPRESSED";

export type CallStatus =
  | "RINGING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "FAILED"
  | "NO_ANSWER"
  | "BUSY"
  | "CANCELED";

export type ConversationStage =
  | "GREETING"
  | "DISCOVERY"
  | "LOCATION"
  | "CLARIFICATION"
  | "SUMMARY"
  | "CONFIRMATION"
  | "SUBMITTED"
  | "HUMAN_HANDOFF"
  | "ENDED";

export type Speaker = "CALLER" | "AGENT" | "SYSTEM" | "OPERATOR";

export type AssetCondition =
  | "OPERATIONAL"
  | "DEGRADED"
  | "OUT_OF_SERVICE"
  | "UNKNOWN"
  | "ARCHIVED";

export type CorrelationDecision = "LINKED" | "PROPOSED" | "SEPARATE";

export const INCIDENT_STATUS_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  NEW: ["TRIAGING", "AWAITING_REVIEW", "DUPLICATE_LINKED", "REJECTED"],
  TRIAGING: ["AWAITING_REVIEW", "APPROVED", "DUPLICATE_LINKED", "REJECTED"],
  AWAITING_REVIEW: ["APPROVED", "REJECTED", "DUPLICATE_LINKED", "TRIAGING"],
  APPROVED: ["ASSIGNED", "AWAITING_REVIEW", "REJECTED"],
  ASSIGNED: ["IN_PROGRESS", "APPROVED", "AWAITING_REVIEW", "REOPENED"],
  IN_PROGRESS: ["AWAITING_VERIFICATION", "ASSIGNED", "REOPENED"],
  AWAITING_VERIFICATION: ["VERIFIED_RESOLVED", "IN_PROGRESS", "REOPENED"],
  VERIFIED_RESOLVED: ["CLOSED", "REOPENED"],
  CLOSED: ["REOPENED"],
  REOPENED: ["TRIAGING", "AWAITING_REVIEW", "ASSIGNED"],
  REJECTED: ["TRIAGING", "REOPENED"],
  DUPLICATE_LINKED: ["REOPENED"],
};

export function canTransition(from: IncidentStatus, to: IncidentStatus): boolean {
  return INCIDENT_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export const STATUS_LABELS: Record<IncidentStatus, string> = {
  NEW: "New",
  TRIAGING: "Triaging",
  AWAITING_REVIEW: "Awaiting review",
  APPROVED: "Approved",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  AWAITING_VERIFICATION: "Awaiting verification",
  VERIFIED_RESOLVED: "Verified resolved",
  CLOSED: "Closed",
  REOPENED: "Reopened",
  REJECTED: "Rejected",
  DUPLICATE_LINKED: "Duplicate linked",
};

export const ACTIVE_INCIDENT_STATUSES: IncidentStatus[] = [
  "NEW",
  "TRIAGING",
  "AWAITING_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "AWAITING_VERIFICATION",
  "REOPENED",
];

export const CATEGORY_LABELS: Record<InfrastructureCategory, string> = {
  WATER: "Water infrastructure",
  ELECTRICAL: "Electrical & power",
  STREETLIGHTING: "Streetlighting",
  ROADS_DRAINAGE: "Roads & drainage",
  COMMUNITY_FACILITY: "Community facility",
  OTHER: "Other infrastructure",
};
