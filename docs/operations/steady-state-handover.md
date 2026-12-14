# Steady-State Handover & Project Closure (T-129)

## Handover checklist
- [ ] Standing support model active: maintainer on-call rota, escalation path (runbook), training curriculum delivered (T-115)
- [ ] Ops rituals calendared: monthly maintenance (T-126), quarterly drills (T-127), quarterly reviews (T-125)
- [ ] Backlog + roadmap owned by Product (`docs/product/backlog-and-roadmap.md`)
- [ ] Artefacts archived in-repo: this tracker, PRD, ADRs, OpenAPI, runbooks, QA evidence, CHANGELOG
- [ ] Credentials/secrets ownership transferred (rotation owner named) — values never in git
- [ ] Open conditions explicitly carried: live-Twilio validation, pen-test retest (G13), coverage→80%

## Support model (steady state)
- L1: tenant admins + first-line support (user guide, demo guide)
- L2: maintainer on-call (runbook failure-handling, deploy/rollback scripts)
- L3: security owner (incident-response plan, compliance pack)

## Closure criteria
Project closes when: hypercare exited (T-123 retro done), steady-state rituals have run one full cycle, and stakeholders sign the G16 record in the tracker. Until then this file is the plan, not a claim.
