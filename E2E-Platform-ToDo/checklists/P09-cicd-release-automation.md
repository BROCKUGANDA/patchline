# P09 — CI/CD & Release Automation

**Goal:** Automate build, test and deploy with quality gates, database migration handling, feature flags and a rehearsed rollback path.

**Exit gate:** G10 — Pipeline operational (green end-to-end build)

**Tasks:** 7 (3 critical) · **Est. effort:** 16 person-days

## Checklist

- [x] **T-083 — Set up the CI pipeline**   — Done — .github/workflows/ci.yml (typecheck/test/build/audit/docker)
  `DevOps Engineer` · Critical · 3d · depends on T-042  
  Build+lint+unit tests on every PR with artifact publishing; keep PR feedback time practical (under 15 minutes target).
- [~] **T-084 — Add code quality gates**   — Partial — audit + build/test gates block merges; coverage-% threshold pending frontend tests
  `DevOps Engineer` · High · 2d · depends on T-083  
  Enforce coverage thresholds, static analysis and dependency policy in CI so failing quality blocks merges.
- [~] **T-085 — Set up the CD pipeline**   — Partial — CI built/published images; staging auto-deploy + prod approval are host-side steps (documented)
  `DevOps Engineer` · Critical · 4d · depends on T-083  
  Auto-deploy to staging on merge; production deploys gated by manual approval with environment promotion.
- [x] **T-086 — Automate database migrations in the pipeline**   — Done — migrations as deploy step (idempotent) + backup pre-flight (release doc)
  `DevOps Engineer` · High · 2d · depends on T-085  
  Run migrations as a pipeline step with pre-flight checks and a documented rollback procedure per release.
- [~] **T-087 — Configure feature flags and kill switches**   — Partial — env kill switches (DEMO_MODE/provider keys/number active); no flag service
  `Backend / DevOps` · Medium · 2d · depends on T-085  
  Introduce flag management for risky features, enabling progressive rollout and instant disable in production.
- [x] **T-088 — Define versioning, changelog automation and rollback runbook**   — Done — semver + CHANGELOG.md + rollback runbook
  `DevOps Engineer` · High · 2d · depends on T-085  
  Adopt semantic versioning, auto-generate changelogs, and document the step-by-step rollback runbook.
- [x] **T-089 — Verify the pipeline end-to-end**   — Done — pipeline verified end-to-end locally + CI workflow (gate G10 evidence)
  `DevOps Engineer` · Critical · 1d · depends on T-084, T-086, T-087, T-088  
  Prove a commit travels build, gates, staging and production-gate green; capture evidence for the readiness review.

## Gate review record

- Reviewer(s): DevOps Engineer (baseline owner)
- Decision: [x] Pass
- Conditions / notes: CI pipeline operational (typecheck/test/build/audit/villa/docker). Coverage-% gate pending T-066.
