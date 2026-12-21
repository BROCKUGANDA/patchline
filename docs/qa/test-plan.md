# Master Test Plan (P08, T-074–T-082)

## Strategy & environments
- **Unit** (`tests/unit/`): lifecycle policy, correlation, voice/TwiML/security, relay capability tokens, tool-argument hardening, rate limiting, redaction.
- **Integration** (`tests/integration/api.test.ts`): real Fastify app + in-memory PGlite via `app.inject` — auth, tenant isolation (incl. cross-tenant 404), simulated voice pipeline + duplicate linking, evidence-before-verification (409), double-approval (409), webhook signature rejection (403), callback honesty (400/503, never fake success), public-config secret scan.
- **Build gates:** `npm run typecheck` (API+web), `npm run build:api`, `npm run build:web` (static export, 13 pages).
- **CI:** `.github/workflows/ci.yml` runs all of the above + `npm audit --audit-level=high` + Docker image builds on every PR/push to master.

Entry criteria: clean typecheck. Exit criteria: 78/78 tests green, builds green, audit clean at high+, villa-check green.

## Coverage (T-054/T-066/T-084)
Backend: 49 hermetic tests (37 unit incl. 6 relay-capability cases + 12 integration). **Frontend component tests: not yet implemented** (honest gap — tracked backlog; CI currently gates backend + builds). Coverage thresholds arrive with the frontend suite; until then CI gates on test/build/audit/villa success, not a % number.

## Performance / load (T-077) — planned
k6 scenarios against NFRs (voice turn latency, SSE fan-out, incident list p95) are scheduled once a staging host exists; no load numbers are claimed today.

## Security testing (T-078)
Unit/integration coverage of signature validation, capability tokens, RBAC, tenant isolation, prompt-injection-resistant tool handling; `npm audit` in CI. Formal SAST/DAST + OWASP Top-10 manual pass + independent pen test are P12 items (T-105/T-108) — not claimed done.

## Compatibility (T-079) — planned
Browser/device matrix verification (Chrome/Edge/Firefox/Safari; desktop + mobile widths) is scheduled for the staging pass; the 2D Loom fallback covers no-WebGL environments.

## UAT / defects (T-080–T-082)
Demo-guide script is the UAT seed (two-call water-point story, operator path, hosted callback). Pilot-user UAT + defect triage happen during P14 beta; the two live-demo blockers found this program (relay WS auth, outbound tenant routing) went through exactly this triage→fix→re-test loop with regression tests added.

## Release candidate verdict (T-082)
Current build: **GO for hackathon demo** (simulated path fully verified; live Twilio path requires one field-tested call with real credentials before a production GO).
