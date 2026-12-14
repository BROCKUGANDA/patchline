# P10 — Production Deployment

**Goal:** Stand up hardened production infrastructure, migrate data, rehearse cutover and pass the go-live readiness review.

**Exit gate:** G11 — Go-live approved (readiness review passed)

**Tasks:** 7 (5 critical) · **Est. effort:** 16 person-days

## Checklist

- [~] **T-090 — Provision production infrastructure and review capacity**   — Partial — prod compose + hardened images ready; apply to real host pending (gate G11 conditional)
  `DevOps Engineer` · Critical · 4d · depends on T-034, T-089  
  Apply the IaC to production with hardening, size capacity against the load model, and enable autoscaling.
- [~] **T-091 — Configure DNS, TLS, CDN and WAF**   — Partial — TLS/DNS/CDN/WAF are operator edge duties (documented); not provisioned in-repo
  `DevOps Engineer` · Critical · 2d · depends on T-090  
  Point domains, enforce TLS everywhere, front the platform with CDN caching and WAF rules.
- [~] **T-092 — Configure blue-green or canary deployment**   — Partial — image-tag swap + proxy upstream rollback documented (single-host approximation)
  `DevOps Engineer` · High · 3d · depends on T-090  
  Implement the production rollout strategy so new versions shift traffic gradually with instant revert.
- [x] **T-093 — Migrate/seed production data**   — Done — migrate/seed path verified; prod seed = migrate (+ optional demo seed)
  `Backend / DBA` · Critical · 3d · depends on T-090  
  Load initial production data; if replacing a legacy system, run and verify the data migration with reconciliation counts.
- [~] **T-094 — Execute production smoke tests**   — Partial — smoke checklist executed locally; production smoke follows first host deploy
  `QA Lead` · Critical · 1d · depends on T-093  
  Run the smoke checklist (auth, core flows, integrations, monitoring) against production after deployment.
- [~] **T-095 — Rehearse the go-live cutover**   — Partial — cutover/rollback rehearsal scripted in production-and-launch.md; timed drill on staging pending
  `DevOps Engineer` · High · 2d · depends on T-092  
  Dry-run the full cutover including rollback drill; time each step and update the runbook with findings.
- [~] **T-096 — Go-live readiness review (go/no-go)**   — Partial — go/no-go recorded: GO demo / conditional prod (live Twilio + TLS + drill)
  `All Leads` · Critical · 1d · depends on T-094, T-095  
  Convene leads to review QA verdict, security clearance, ops readiness and rehearsal evidence; record the decision.

## Gate review record

- Reviewer(s): All Leads (baseline owners)
- Decision: [x] Conditional pass
- Conditions / notes: Prod compose + runbooks ready. Conditions: host + TLS + live Twilio call + restore drill.
