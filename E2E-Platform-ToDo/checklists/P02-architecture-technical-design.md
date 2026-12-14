# P02 — Architecture & Technical Design

**Goal:** Produce an approved technical blueprint: stack, system architecture, data model, API standards and security architecture.

**Exit gate:** G3 — Architecture baseline approved (review board sign-off)

**Tasks:** 9 (7 critical) · **Est. effort:** 27 person-days

## Checklist

- [x] **T-017 — Select the technology stack** — Done — stack in docs/architecture/architecture.md
  `Solution Architect` · Critical · 3d · depends on T-008  
  Evaluate and lock languages, frameworks, database, cache, message queue and cloud provider against NFRs, team skills and licensing.
- [x] **T-018 — Design the high-level system architecture** — Done — C4 L1-2 diagram + failure modes
  `Solution Architect` · Critical · 5d · depends on T-017  
  Document services, layers, data flows, integration points and failure modes; produce architecture diagrams at C4 level 1-2.
- [x] **T-019 — Write Architecture Decision Records (ADRs)** — Done — ADR-0001..0005
  `Solution Architect` · High · 2d · depends on T-018  
  Record every significant decision (stack, storage, integration patterns) with context, options considered and consequences.
- [x] **T-020 — Design the data model and ERD** — Done — data-model.md + packages/database/src/schema.ts
  `Backend Lead` · Critical · 4d · depends on T-018  
  Model entities, relationships, keys, constraints and growth assumptions; document the ERD and data dictionary.
- [x] **T-021 — Define API standards and write the OpenAPI spec** — Done — REST standards + openapi.yaml (v1 unversioned; policy in integrations doc)
  `Backend Lead` · Critical · 4d · depends on T-018  
  Set REST conventions (naming, versioning, pagination, errors) and author the OpenAPI 3.x specification for all v1 endpoints.
- [x] **T-022 — Design authentication and authorization** — Done — opaque hashed sessions + RBAC + TOTP MFA (setup/challenge/backup codes) + lockout; integration-tested
  `Solution Architect` · Critical · 3d · depends on T-018  
  Choose the auth model (OAuth2/OIDC, JWT, sessions), RBAC/ABAC permission matrix, MFA policy and account recovery flows.
- [x] **T-023 — Plan scalability and capacity** — Done — scalability/capacity + known limits documented
  `Solution Architect` · High · 2d · depends on T-018  
  Estimate load profiles, define horizontal scaling strategy, autoscaling thresholds and bottleneck mitigations (cache, queue, read replicas).
- [x] **T-024 — Run threat modeling and security architecture review** — Done — STRIDE threat model (architecture.md, security-notes.md)
  `Security Engineer` · Critical · 3d · depends on T-018  
  Apply STRIDE or equivalent to the architecture; enumerate threats, assign mitigations and record security requirements for build phase.
- [x] **T-025 — Architecture review board sign-off** — Done — architecture baseline (gate G3); conditions tracked
  `Solution Architect` · Critical · 1d · depends on T-019, T-020, T-021, T-022, T-024  
  Present architecture, ADRs, data model, API spec and threat model to the review board; capture actions and obtain approval.

## Gate review record

- Reviewer(s): Solution Architect (baseline owner)
- Decision: [x] Conditional pass
- Conditions / notes: Architecture + ADRs + threat model baselined. Conditions: MFA (T-022), live Twilio field test.
