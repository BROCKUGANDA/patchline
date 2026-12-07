import { describe, expect, it } from "vitest";
import { canTransition, INCIDENT_STATUS_TRANSITIONS } from "@patchline/contracts";
import { decideTransition } from "@patchline/incident-engine";

describe("incident lifecycle", () => {
  it("allows the documented forward path", () => {
    expect(canTransition("NEW", "TRIAGING")).toBe(true);
    expect(canTransition("AWAITING_REVIEW", "APPROVED")).toBe(true);
    expect(canTransition("ASSIGNED", "IN_PROGRESS")).toBe(true);
    expect(canTransition("IN_PROGRESS", "AWAITING_VERIFICATION")).toBe(true);
    expect(canTransition("AWAITING_VERIFICATION", "VERIFIED_RESOLVED")).toBe(true);
  });

  it("refuses skipping straight to resolved", () => {
    expect(canTransition("NEW", "VERIFIED_RESOLVED")).toBe(false);
    expect(canTransition("AWAITING_REVIEW", "IN_PROGRESS")).toBe(false);
  });

  it("never allows an AI agent to approve, reject, verify or close", () => {
    for (const to of ["APPROVED", "REJECTED", "VERIFIED_RESOLVED", "CLOSED", "REOPENED"] as const) {
      const from = to === "APPROVED" || to === "REJECTED" ? "AWAITING_REVIEW" : to === "VERIFIED_RESOLVED" ? "AWAITING_VERIFICATION" : to === "CLOSED" ? "VERIFIED_RESOLVED" : "CLOSED";
      const decision = decideTransition({ from, to, actorType: "AGENT" });
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe("ROLE_FORBIDDEN");
    }
  });

  it("allows a reviewer to verify with evidence", () => {
    expect(decideTransition({ from: "AWAITING_VERIFICATION", to: "VERIFIED_RESOLVED", actorType: "OPERATOR", actorRole: "REVIEWER" }).allowed).toBe(true);
    expect(decideTransition({ from: "AWAITING_VERIFICATION", to: "VERIFIED_RESOLVED", actorType: "OPERATOR", actorRole: "VIEWER" }).allowed).toBe(false);
  });

  it("keeps every transition target in a known state", () => {
    const states = Object.keys(INCIDENT_STATUS_TRANSITIONS);
    for (const targets of Object.values(INCIDENT_STATUS_TRANSITIONS)) {
      for (const t of targets) expect(states).toContain(t);
    }
  });
});
