# PATCHLINE — Architecture & Technical Design (P02)

## Stack (T-017)
Node ≥22.6 (ESM, `process.loadEnvFile`), TypeScript, Fastify API, Next.js (static export) console, PostgreSQL or embedded PGlite via Drizzle ORM, Twilio Voice/Conversation Relay + SMS, model providers subq → OpenAI → rule-based fallback, work-order adapters (demo REST-labelled or external REST). npm workspaces monorepo. Vitest.

## System architecture (T-018)

```mermaid
flowchart LR
  Caller([Caller]) -- phone --> Twilio[Twilio Voice]
  Twilio -- "POST /voice/inbound (signed)" --> API
  Twilio <-- "WSS Conversation Relay + rt token" --> API
  API[Fastify API<br/>apps/api]
  Web[Next.js console<br/>apps/web] -- "REST + SSE" --> API
  API --> Agent[Agent orchestration<br/>packages/agent]
  API --> Engine[Incident + correlation<br/>packages/incident-engine]
  API --> Dispatch[Dispatch engine]
  API --> Notify[Notifications]
  Agent --> Model{Model provider}
  Model --> OpenAI[OpenAI API]
  Model -.-> Fallback[Rule-based fallback]
  Dispatch --> WO{Work-order adapter}
  WO --> Demo[Demo adapter]
  WO --> REST[External REST]
  Notify --> TwilioSMS[Twilio Messaging]
  API --> DB[(PostgreSQL / PGlite)]
```

Voice is independently deployable from the web UI. Failure modes: model down → labelled fallback; SMS failing → FAILED + bounded retries (never faked as sent); work-order failing → assignment visible with audit; WS disconnect → session ends, transcript retained.

## ADRs (T-019) — summary (full records in `docs/architecture/adr/`)
- **ADR-0001** Deterministic correlation engine (no LLM dedupe).
- **ADR-0002** Agent can never approve/verify (policy + no approval tool).
- **ADR-0003** Relay WebSocket authorised by HMAC capability token (Twilio WS signature headers are unreliable) with signature as secondary signal.
- **ADR-0004** Embedded PGlite default with Postgres parity via Drizzle (zero-install demo).
- **ADR-0005** Static-export web + long-lived API process (no SSR server needed).

## Data model (T-020)
Drizzle schema in `packages/database/src/schema.ts` (see `docs/architecture/data-model.md` for the ERD summary): tenants, users/memberships/roles/sessions, phone_numbers, assets/categories, incidents/reports/relationships, calls/sessions/conversation_events/agent_tool_calls, teams/members, dispatch_requests/assignments/work_orders, notification consents/notifications/delivery events, evidence/verifications, integrations, audit_events, idempotency_records, tenant_settings, demo_scenarios, event_stream. Tenant-scoped indexes on hot paths; unique constraints for idempotency (notifications, conversation seq, callSid, e164).

## API standards (T-021)
REST under `/api/*`, JSON + Zod validation, `{ error, code? }` envelope from the central error handler, cookie session auth, RBAC guards, tenant scoping on every query. Public config is an allowlist (`phoneNumber`, `demoMode`, `product`) — no secrets. Formal spec: `docs/api/openapi.yaml`. Pagination: current list endpoints are tenant-scoped and bounded by dataset size; cursor pagination is a post-launch hardening item (documented, not claimed).

## AuthN/AuthZ (T-022)
Opaque session tokens (random, SHA-256 hash stored, server-side expiry `SESSION_TTL_HOURS`, httpOnly SameSite=Lax; Secure in production). Passwords: scrypt + per-password salt, constant-time verify. Roles: VIEWER < FIELD < OPERATOR < REVIEWER < ADMIN; verification/close/reopen REVIEWER/ADMIN. MFA: not implemented (documented gap; session + RBAC is the v1 boundary).

## Scalability & capacity (T-023)
v1 topology: one long-lived API process + Postgres (pool max 10) + in-process rate limiting/retries/SSE fan-out. Known limits (README): multi-instance needs Redis-backed limiters/queues (interfaces isolated) and multiple API replicas behind a load balancer; WebSocket relay is inherently stateful per process. No autoscaling/Kubernetes in v1 (see P03/P10 notes).

## Threat model (T-024) — STRIDE summary
| Threat | Mitigation |
|---|---|
| Spoofing (fake Twilio webhooks) | `validateTwilioSignature` before processing; 403 on invalid |
| Tampering (forged WS upgrade) | HMAC `rt` capability bound to callSid+tenantId, 10-min TTL, constant-time verify; unknown call → 1011 |
| Repudiation | Append-only audit_events for transitions/admin actions |
| Information disclosure | Tenant-scoped queries, phone redaction/masking, secrets server-side only, public-config allowlist |
| DoS | Global + per-key rate limits, 1 MiB body limit, callback limiter |
| Elevation (agent approves) | Lifecycle policy rejects AGENT actors for privileged transitions; no approval tool exists |
| Prompt injection | Caller text as `user` content, tool results as `tool`; fixed tool set per call; untrusted args rejected without throwing |

## Review (T-025)
Baseline sign-off recorded at gate G3 in the tracker; open items (live Twilio field test, MFA) are tracked as conditions, not silently waived.
