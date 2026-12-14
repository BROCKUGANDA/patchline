# ADR-0004 — Embedded PGlite default, Postgres parity

- **Status:** Accepted (as built)
- **Context:** Judges/developers must run the demo with zero installs, while production needs real PostgreSQL.

## Decision
Drizzle schema + custom idempotent migrator (`packages/database`) target both Postgres (`DATABASE_URL`, `pg` Pool max 10) and embedded PGlite (`PGLITE_DIR`, `:memory:` in tests). Same migrations, same schema.

## Consequences
One-command local demo; tests hermetic. PGlite is single-process only — production must set `DATABASE_URL`.
