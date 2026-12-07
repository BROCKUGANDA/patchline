# P03 — Environments & Infrastructure

**Goal:** Stand up reproducible dev/staging/production infrastructure with IaC, containers and secrets management before feature code lands.

**Exit gate:** G4 — Environments ready (dev/staging/prod provisioned)

**Tasks:** 9 (3 critical) · **Est. effort:** 21 person-days

## Checklist

- [ ] **T-026 — Set up repositories, branching strategy and PR workflow**  
  `DevOps Engineer` · Critical · 1d  
  Create Git repos, define trunk-based or GitFlow branching, PR templates, CODEOWNERS and mandatory review rules.
- [ ] **T-027 — Provision environments with Infrastructure as Code**  
  `DevOps Engineer` · Critical · 5d · depends on T-025  
  Author Terraform (or equivalent) for dev/staging/prod: networks, compute, managed DBs, buckets; make environments reproducible from code.
- [ ] **T-028 — Containerize the services**  
  `DevOps Engineer` · High · 3d · depends on T-025  
  Write Dockerfiles per service, define docker-compose for local development, and standardize base images and tagging.
- [ ] **T-029 — Set up the Kubernetes cluster (or chosen orchestrator)**  
  `DevOps Engineer` · High · 4d · depends on T-027  
  Create cluster(s) with namespaces, resource quotas, ingress, and HPA policies; validate a canary service deploys cleanly.
- [ ] **T-030 — Configure secrets management and rotation**  
  `DevOps Engineer` · Critical · 2d · depends on T-027  
  Introduce Vault/cloud KMS/SSM; migrate all credentials out of code; define rotation schedules and least-privilege access policies.
- [ ] **T-031 — Set up artifact registry and dependency mirroring**  
  `DevOps Engineer` · Medium · 1d · depends on T-026  
  Stand up container/npm/pip registries with retention policy; mirror critical dependencies to protect builds from upstream outages.
- [ ] **T-032 — Define configuration management strategy**  
  `DevOps Engineer` · Medium · 2d · depends on T-027  
  Standardize environment variables/config service usage, precedence rules, and per-environment config promotion.
- [ ] **T-033 — Write the developer onboarding guide and bootstrap script**  
  `DevOps Engineer` · Medium · 2d · depends on T-028  
  One-command local setup (script + docs) so a new developer reaches a running stack in under half a day.
- [ ] **T-034 — Environment readiness review**  
  `DevOps Engineer` · High · 1d · depends on T-029, T-030, T-031, T-032  
  Verify all three environments pass smoke deployment, secrets load, and monitoring agents report; obtain DevOps + Architect approval.

## Gate review record

- Reviewer(s): 
- Decision: ☐ Pass  ☐ Conditional pass  ☐ Fail
- Conditions / notes: 
