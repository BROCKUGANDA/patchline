# PATCHLINE — Data Model (ERD summary, T-020)

Source of truth: `packages/database/src/schema.ts` + `migrations/0000_massive_jack_flag.sql`. All domain tables are tenant-scoped (`tenant_id` + indexes).

## Entities
- **Identity/tenancy:** `tenants`, `users`, `tenant_memberships` (role), `roles`, `auth_sessions` (hashed token + expiry), `tenant_settings`.
- **Telephony/voice:** `phone_numbers` (unique e164), `calls` (unique call_sid), `call_sessions` (unique session_key), `conversation_events` (unique call_id+seq), `agent_tool_calls`.
- **Incidents:** `infrastructure_assets` (unique tenant+code), `asset_categories`, `incidents`, `incident_reports`, `incident_relationships`, `incident_evidence`, `verification_records`.
- **Operations:** `teams`, `team_members`, `dispatch_requests`, `assignments`, `work_orders`.
- **Comms:** `notification_consents` (unique tenant+phone), `notifications` (unique idempotency_key), `notification_delivery_events`.
- **Platform:** `integration_connections`, `audit_events` (append-only), `idempotency_records`, `demo_scenarios`, `event_stream`, `__patchline_migrations` (migrator bookkeeping).

## Keys, constraints, indexes (T-037)
- PKs: UUID `defaultRandom()`; `event_stream.id` serial for SSE ordering.
- FKs with cascade/set-null/restrict per ownership (see schema).
- Hot-path indexes: tenant+status, tenant+created_at, tenant+asset, incident, call+seq, tenant+provider, token hash.
- Query plans validated by the integration suite against PGlite/Postgres parity; volume-based EXPLAIN tuning is a post-launch ops task (T-037 remains Partial — indexes exist and are exercised, formal EXPLAIN report under load not yet produced).

## Growth assumptions
Transcripts/events/audit grow linearly with call volume; retention is per-tenant (`tenant_settings.retentionDays`). No partitioning in v1.
