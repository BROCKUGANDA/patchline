# Launch Kit (P14, T-117–T-123) — runbook for launch week

## T-117 Launch checklist & comms plan
- [ ] Gate evidence compiled (tracker G1–G16 states reviewed; G13 condition acknowledged)
- [ ] Production host + TLS live; `preflight.mjs` clean; backup taken
- [ ] Live Twilio call tested (inbound + hosted callback)
- [ ] Announcement assets: submission page update, demo video script (`docs/demo/demo-guide.md`), operator email
- [ ] Support rota staffed (maintainer on-call), known-issues list published

## T-118 Soft launch / beta (limited tenants)
Enable 2–5 pilot tenants; `DEMO_MODE=false` for real tenants (demo tenant separate);
full-verbosity logs; feedback channel = GitHub Issues + in-console audit context.
Exit criteria: 7 days, zero S1s open, smoke green daily (`scripts/smoke.mjs` scheduled).

## T-119 Beta monitoring & triage
Daily 30-min triage: defects by severity (S1 fix same-day), `/api/client-errors` review,
Integrations truth-states, SMS delivery failures. Hotfix path: PR → CI → `scripts/deploy.ps1`.

## T-120 Final go/no-go
Inputs: beta stability (error budget), defect burn-down, pen-test status (G13), ops readiness.
Decision + conditions recorded here and in gate G15; dissent noted, not smoothed over.

## T-121 Full launch
Flip traffic to GA tenants, publish announcements, activate support readiness (training curriculum delivered).

## T-122 Hypercare war room (first 72 hours)
All leads on deck; dashboards at elevated refresh (`/healthz`, Integrations, `/api/jobs`, client-errors);
incident comms every 4h; rollback ready (`deploy.ps1` previous tag + backup restore).

## T-123 Retrospective (within 7 days)
What worked / what didn't across beta→GA; convert lessons to backlog items (feeds P15);
update runbooks; publish retro notes against this file.
