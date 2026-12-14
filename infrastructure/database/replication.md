# Database HA / replication (T-039)

v1 topology is single-instance Postgres (see ADR-0004). Production HA options, in order of operational simplicity:

## Option A — Managed Postgres with provider failover (recommended)
RDS/Cloud SQL/Azure Flexible: enable Multi-AZ (Postgres 16), automated
backups (7–35d), `Multi-AZ DB cluster` for near-zero failover. Point
`DATABASE_URL` at the writer endpoint; PATCHLINE is stateless outside the DB
(in-process limiters/jobs degrade safely), so an API restart during failover
is sufficient. Monitor with the provider's replication lag metric + `GET /healthz`.

## Option B — Self-managed streaming replication
1. Primary: `wal_level=replica`, `max_wal_senders=3`, replication user.
2. Standby: `pg_basebackup -R`, promote with `pg_ctl promote` on failover
   (or Patroni for automated election).
3. Replica lag check: `SELECT * FROM pg_stat_replication;` — alert > 5s.

## Verification drill
1. Induce failover on staging; time API recovery via `/healthz`.
2. Confirm `__patchline_migrations` + row counts match pre-failover backup.
3. Record RTO in `docs/operations/data-and-backups.md` (target ≤ 4h, typically < 60s managed).

Multi-instance API note: the job queue claim (`UPDATE … WHERE status='QUEUED'`)
and tenant-scoped queries are already replica-safe; rate limiters remain
per-process until Redis lands (documented in README limitations).
