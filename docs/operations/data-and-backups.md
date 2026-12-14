# Data Layer, Backups & Recovery (P04, T-035–T-041)

## Schema & migrations (T-035)
Drizzle schema (`packages/database/src/schema.ts`) + versioned SQL migrations (`packages/database/migrations/`, currently `0000_massive_jack_flag`). Custom idempotent migrator (`src/migrate.ts`) applies `.sql` files in order and records them in `__patchline_migrations`, so reruns are no-ops. Works identically on PGlite and Postgres. Generate new migrations with `npm run db:generate` (drizzle-kit).

## Seed & fixtures (T-036)
`npm run db:seed` (`src/seed.ts` + `apps/api/src/seed-demo.ts`) creates the demo org, fictional assets (marked `DEMO`), an incident with two linked reports, teams and the three demo accounts. Tests use deterministic in-memory PGlite + `app.inject` fixtures (no shared mutable state between files).

## Indexing (T-037) — Partial
Tenant-scoped composite indexes on hot paths (status/created/asset/incident/call+seq/provider) are defined in the schema and exercised by the integration suite. A formal EXPLAIN-under-load report is outstanding (needs representative data volume) — recorded as Partial, not Done.

## Backups & restore (T-038/T-103) — host responsibility, drill documented
Postgres volume `pgdata` (Compose) is the system of record. Production duty:
```bash
# logical backup (example)
pg_dump "$DATABASE_URL" -Fc -f patchline-$(date +%F).dump
# restore drill into a scratch database
createdb patchline_restore_drill
pg_restore -d patchline_restore_drill patchline-<date>.dump
npm run db:migrate   # (idempotent; no-op on a restored current schema)
```
Define encrypted off-host copies with retention ≥ 30 days; **RPO ≤ 24h, RTO ≤ 4h** targets for v1 single-host. PGlite (local dev only) is backed up by copying `data/pglite`. Restore drills are scheduled ops rituals (P15), not yet executed against production — tracked honestly.

## High availability (T-039) — Deferred (documented)
v1 is single-instance (in-process limiters/retries/SSE). HA = managed Postgres (provider failover) + restartable API container; multi-instance API needs the Redis work in the README limitations. No replica-lag monitoring in v1.

## Data access layer (T-040)
Drizzle ORM over `pg` Pool (Postgres, max 10) or PGlite; repositories are the route/service modules in `apps/api/src`; transactions used where atomicity matters (dispatch approval is a guarded `UPDATE … WHERE status='PROPOSED'`). Query logging via Fastify logger at the edge.

## Review (T-041)
Schema/index/access-pattern review recorded at gate G5 (Conditional pass, conditions: EXPLAIN-under-load report + first production restore drill).
