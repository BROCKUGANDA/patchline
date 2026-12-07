import { canTransition, type IncidentStatus } from "@patchline/contracts";

export interface TransitionInput {
  from: IncidentStatus;
  to: IncidentStatus;
  actorType: "AGENT" | "OPERATOR" | "FIELD" | "SYSTEM";
  actorRole?: string;
  reason?: string;
}

export interface TransitionDecision {
  allowed: boolean;
  code?: "INVALID_TRANSITION" | "ROLE_FORBIDDEN";
  message?: string;
}

/** States only a human operator may move an incident into. */
const OPERATOR_ONLY_TARGETS: IncidentStatus[] = [
  "APPROVED",
  "REJECTED",
  "VERIFIED_RESOLVED",
  "CLOSED",
  "REOPENED",
  "ASSIGNED",
];

const REVIEW_ROLES = new Set(["ADMIN", "REVIEWER", "OPERATOR"]);
const FIELD_ROLES = new Set(["ADMIN", "FIELD", "OPERATOR"]);

/**
 * Authoritative lifecycle gate: the AI agent can never approve, reject,
 * verify or close an incident; only authenticated operator workflows can.
 */
export function decideTransition(input: TransitionInput): TransitionDecision {
  if (!canTransition(input.from, input.to)) {
    return {
      allowed: false,
      code: "INVALID_TRANSITION",
      message: `Cannot move incident from ${input.from} to ${input.to}`,
    };
  }
  if (input.actorType === "AGENT" && OPERATOR_ONLY_TARGETS.includes(input.to)) {
    return {
      allowed: false,
      code: "ROLE_FORBIDDEN",
      message: `AI agents may not set incident status to ${input.to}; a human operator must decide`,
    };
  }
  if (input.actorType === "OPERATOR" && !REVIEW_ROLES.has(input.actorRole ?? "")) {
    return { allowed: false, code: "ROLE_FORBIDDEN", message: `Role ${input.actorRole} cannot change incident status` };
  }
  if (
    input.actorType === "FIELD" &&
    (!FIELD_ROLES.has(input.actorRole ?? "") || !["IN_PROGRESS", "AWAITING_VERIFICATION"].includes(input.to))
  ) {
    return { allowed: false, code: "ROLE_FORBIDDEN", message: `Field role cannot set ${input.to}` };
  }
  return { allowed: true };
}
