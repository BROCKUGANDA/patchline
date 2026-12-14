# ADR-0002 — The AI agent can never approve or verify

- **Status:** Accepted (as built)
- **Context:** Voice input is untrusted and may contain injection attempts; dispatch and verification affect the real world.

## Decision
Lifecycle policy (`packages/incident-engine/src/lifecycle.ts`) rejects AGENT actors for APPROVED, REJECTED, VERIFIED_RESOLVED, CLOSED, REOPENED and ASSIGNED. The agent tool registry contains no approval tool. VERIFIED_RESOLVED additionally requires evidence + reviewer/admin role.

## Consequences
Humans stay accountable for external effects. Slightly more operator clicks; correctness over automation theatre.
