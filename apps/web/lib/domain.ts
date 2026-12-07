export type Role = "ADMIN" | "OPERATOR" | "REVIEWER" | "FIELD" | "VIEWER";

export interface Me {
  id: string;
  email: string;
  name: string;
  tenantId: string;
  tenantName: string;
  role: Role;
}

export interface StreamEvent {
  id: number;
  type: string;
  payload: Record<string, unknown>;
  at: string;
}

export const ROLE_RANK: Record<Role, number> = { VIEWER: 1, FIELD: 2, OPERATOR: 3, REVIEWER: 4, ADMIN: 5 };

export function hasRole(role: Role | undefined, min: Role): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

export function formatHours(h: number | null): string {
  if (h == null) return "Not enough data";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} d`;
}

export function statusTone(status: string): "ok" | "warn" | "bad" | "live" | "info" | "muted" {
  switch (status) {
    case "NEW":
    case "REOPENED":
      return "live";
    case "TRIAGING":
    case "AWAITING_REVIEW":
    case "AWAITING_VERIFICATION":
      return "warn";
    case "APPROVED":
    case "ASSIGNED":
    case "IN_PROGRESS":
      return "info";
    case "VERIFIED_RESOLVED":
      return "ok";
    case "CLOSED":
      return "muted";
    case "REJECTED":
    case "DUPLICATE_LINKED":
      return "bad";
    default:
      return "muted";
  }
}

export function statusLabel(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
