# Support & Commercial Training Curriculum (T-115)

## Audience 1 — First-line support (45 min)
1. What PATCHLINE does (voice → verified incident) and the lifecycle states.
2. Reading the console: incidents, dispatch, calls, integrations truth states.
3. Top scenarios: "number not configured", "no SMS" (consent/STOP), "DEMO-WO" meaning, duplicate linking explained.
4. Escalation: tenant admin → maintainer, always with incident reference + audit context (`GET /api/audit`).
Materials: `docs/guides/user-guide.md`, `docs/demo/demo-guide.md`, `docs/operations/runbook.md`.

## Audience 2 — Operators/dispatchers (60 min, hands-on)
1. Triage flow + role-gated transitions (why the agent can't approve).
2. Dispatch proposals + concurrency (409) etiquette.
3. Evidence + verification discipline; MFA enrolment (required for admins).
Lab: seeded tenant, two-call water story end-to-end.

## Audience 3 — Commercial/demo presenters (30 min)
1. The two-call story (duplicate linking as the hero moment).
2. Hosted callback ("we call you") with trial-account caveats stated plainly.
3. Honest limitations script: what's simulated and how it's labelled.

## Scheduling
Sessions run at launch (P14) and for each new tenant onboarding. Attendance + materials version recorded in the launch kit; refresher each minor release.
