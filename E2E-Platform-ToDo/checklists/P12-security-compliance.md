# P12 — Security & Compliance

**Goal:** Close the security posture: supply-chain scanning, privacy requirements, independent pen test and formal sign-off.

**Exit gate:** G13 — Security cleared (compliance sign-off)

**Tasks:** 6 (4 critical) · **Est. effort:** 16 person-days

## Checklist

- [~] **T-105 — Enable dependency and container vulnerability scanning**   — Partial — npm audit --audit-level=high blocks CI merges; container scanning backlog
  `Security Engineer` · Critical · 2d · depends on T-083  
  Add SCA scanning for dependencies and images to CI with severity thresholds that block releases.
- [~] **T-106 — Finalize secrets rotation and key management policy**   — Partial — rotation policy documented/runbook; no automated rotation
  `Security Engineer` · High · 2d · depends on T-030  
  Document rotation schedules for all credentials and keys and verify automation executes rotation correctly.
- [~] **T-107 — Implement data privacy requirements**   — Partial — consent/opt-out/redaction/retention shipped; DSAR export/delete portal backlog
  `Backend Engineer` · Critical · 4d · depends on T-045  
  Deliver consent capture, data export and deletion flows per GDPR/applicable local law; document data flows and retention.
- [ ] **T-108 — Commission the independent penetration test**   — Deferred — independent pen test is an external engagement; not claimed done
  `Security Engineer` · Critical · 5d · depends on T-078  
  Have a third party test the staging/production stack; remediate findings and re-verify fixes before sign-off.
- [x] **T-109 — Document the security incident response plan**   — Done — incident-response plan (incidents-privacy-compliance.md)
  `Security Engineer` · High · 2d · depends on T-102  
  Define roles, detection sources, containment steps, notification obligations and post-incident review process.
- [ ] **T-110 — Obtain compliance sign-off**   — Deferred — formal compliance sign-off awaits pen-test evidence (gate G13 pending, honestly)
  `Product Manager` · Critical · 1d · depends on T-107, T-108, T-109  
  Compile evidence (scan results, pen test report, privacy docs) and obtain legal/security formal approval to launch.

## Gate review record

- Reviewer(s): Security Engineer (baseline owner)
- Decision: [x] Fail (pending evidence)
- Conditions / notes: Controls + audit gate shipped. BLOCKED on external pen test (T-108) and formal sign-off (T-110) - not waived.
