# P04 — Database Build

**Goal:** Implement the approved data layer: schema with migrations, seed data, indexing, backups and high availability.

**Exit gate:** G5 — Data layer ready (migrations, backups and HA verified)

**Tasks:** 7 (2 critical) · **Est. effort:** 17 person-days

## Checklist

- [ ] **T-035 — Implement database schema and migration framework**  
  `Backend Lead` · Critical · 4d · depends on T-020, T-027  
  Translate the ERD into DDL using a migration tool (Flyway/Alembic/Prisma); every change versioned and reversible.
- [ ] **T-036 — Create seed data and test fixtures**  
  `Backend Engineer` · Medium · 2d · depends on T-035  
  Provide realistic anonymized seed datasets and deterministic fixtures for automated tests across all environments.
- [ ] **T-037 — Define indexing strategy and validate query plans**  
  `Backend Lead` · High · 2d · depends on T-035  
  Profile expected hot queries, add indexes, and validate plans with EXPLAIN against projected data volumes.
- [ ] **T-038 — Configure automated backups and restore drills**  
  `DevOps Engineer` · Critical · 2d · depends on T-035  
  Schedule encrypted backups with defined RPO; document and rehearse a full restore into a scratch environment.
- [ ] **T-039 — Set up database high availability**  
  `DBA / DevOps` · High · 3d · depends on T-035  
  Configure replicas/failover topology per the scalability plan; verify failover behavior and replica lag monitoring.
- [ ] **T-040 — Implement the data access layer and ORM mappings**  
  `Backend Engineer` · High · 3d · depends on T-035  
  Build repositories/ORM models with transaction boundaries, connection pooling and query logging conventions.
- [ ] **T-041 — Data model review and sign-off**  
  `Solution Architect` · High · 1d · depends on T-037, T-039, T-040  
  Walk the architecture board through the physical schema, access patterns and HA setup; capture actions and approve.

## Gate review record

- Reviewer(s): 
- Decision: ☐ Pass  ☐ Conditional pass  ☐ Fail
- Conditions / notes: 
