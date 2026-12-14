# P12 — Security & Compliance

**Goal:** Close the security posture: supply-chain scanning, privacy requirements, independent pen test and formal sign-off.

**Exit gate:** G13 — Security cleared (compliance sign-off)

**Tasks:** 6 (4 critical) · **Est. effort:** 16 person-days

## Checklist

- [x] **T-105 — Enable dependency and container vulnerability scanning** — Done — Trivy fs+image scanning + CodeQL + npm audit gates in CI (security.yml)
  `Security Engineer` · Critical · 2d · depends on T-083  
  Add SCA scanning for dependencies and images to CI with severity thresholds that block releases.
- [~] **T-106 — Finalize secrets rotation and key management policy** — Partial — guided rotation script + policy shipped; executed rotation pending real credentials
  `Security Engineer` · High · 2d · depends on T-030  
  Document rotation schedules for all credentials and keys and verify automation executes rotation correctly.
- [x] **T-107 — Implement data privacy requirements** — Done — consent/opt-out + redaction/retention + DSAR export & caller erasure endpoints (tested)
  `Backend Engineer` · Critical · 4d · depends on T-045  
  Deliver consent capture, data export and deletion flows per GDPR/applicable local law; document data flows and retention.
- [ ] **T-108 — Commission the independent penetration test** — Deferred — SOW ready (docs/security/pentest-and-compliance-pack.md); external engagement not yet run
  `Security Engineer` · Critical · 5d · depends on T-078  
  Have a third party test the staging/production stack; remediate findings and re-verify fixes before sign-off.
- [x] **T-109 — Document the security incident response plan** — Done — incident-response plan (incidents-privacy-compliance.md)
  `Security Engineer` · High · 2d · depends on T-102  
  Define roles, detection sources, containment steps, notification obligations and post-incident review process.
- [ ] **T-110 — Obtain compliance sign-off** — Deferred — evidence pack assembled; formal sign-off awaits pen-test retest (G13 pending)
  `Product Manager` · Critical · 1d · depends on T-107, T-108, T-109  
  Compile evidence (scan results, pen test report, privacy docs) and obtain legal/security formal approval to launch.

## Gate review record

- Reviewer(s): Security Engineer (baseline owner)
- Decision: [x] Fail (pending evidence)
- Conditions / notes: Controls + audit gate shipped. BLOCKED on external pen test (T-108) and formal sign-off (T-110) - not waived.
