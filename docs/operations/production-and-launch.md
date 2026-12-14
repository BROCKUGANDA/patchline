# Production Deployment & Launch (P10/P14, T-090–T-123)

## Production topology (T-090/T-091/T-092)
Single-host Docker Compose (`docker-compose.prod.yml`): Postgres 16, API (non-root, healthchecked), web (nginx static). **You** terminate TLS (reverse proxy/cloud LB) and point DNS; `API_BASE_URL`/`WEB_BASE_URL` must be the public HTTPS/WSS-reachable URLs or Twilio webhooks/relay will fail. Blue-green/canary (T-092) = build new images alongside, switch the proxy upstream, keep the previous tag for instant revert (single-host approximation, documented).

## Data migration & smoke (T-093/T-094)
Fresh production = `db:migrate` then (optionally) seed demo tenant. Smoke checklist: `/healthz` OK → login as admin → create asset → simulated call creates incident → dispatch approve → evidence → verify (409 without evidence) → Integrations probes truthful. Record results in the release PR.

## Cutover rehearsal (T-095)
Dry-run on staging: backup → deploy new images → migrate → smoke → rollback drill (previous tag + backup restore) with timings noted. Update `runbook.md` with findings before the real cutover.

## Go/no-go (T-096) — current verdict
**GO for hackathon demo** (simulator path fully verified). **Conditional for public production**: requires (a) one live Twilio inbound + outbound call field test, (b) TLS host, (c) first backup/restore drill. These are external conditions, tracked at gates G11/G15 — not waived silently.

## Launch sequence (P14)
1. **T-117** Launch checklist = this file + gate evidence; comms: submission page + demo guide + operator walkthrough.
2. **T-118** Beta: judges/pilot tenants on the hosted deployment, full-verbosity logging, feedback channel = issues + console audit.
3. **T-119** Daily triage; fix blockers (target: live-call protocol issues first).
4. **T-120** Final go/no-go on beta stability + defect burn-down.
5. **T-121** GA: flip traffic (`DEMO_MODE=false` for real tenants), publish announcements.
6. **T-122** 72-hour hypercare war room: leads on deck, elevated monitoring (`/healthz`, Integrations, audit), hotfix path = CI → images → redeploy.
7. **T-123** Retrospective → backlog + runbook updates (feeds P15).

## Post-launch rhythm (P15)
- **T-124** Review `/api/analytics` + feedback weekly; prioritised improvement backlog (frontend tests, DSAR, Redis limiters, i18n UI, load tests).
- **T-125** Quarterly perf/cost review (right-size Postgres/host, re-check SLOs).
- **T-126** Monthly maintenance calendar: dependency updates (CI audit), cert renewals, backup verification — named owner: maintainer.
- **T-127** Quarterly DR + incident drills using `data-and-backups.md` / `incidents-privacy-compliance.md`.
- **T-128** Roadmap per release cycle from the backlog.
- **T-129** Steady-state handover: standing support = runbook + on-call maintainer; project artefacts (this tracker) archived with the repo.
