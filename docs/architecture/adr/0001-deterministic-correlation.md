# ADR-0001 — Deterministic correlation engine

- **Status:** Accepted (as built)
- **Context:** Duplicate reports of the same fault must link to one incident without relying on an LLM’s fuzzy judgement.

## Decision
Correlation is deterministic (`packages/incident-engine/src/correlation.ts`): asset match, category, proximity, location text and time window contribute explainable scores. Linked reports keep their own rows; the original caller’s report is never overwritten.

## Consequences
Predictable, testable behaviour (12 unit tests). Threshold tuning is explicit. Word-overlap alone never links.
