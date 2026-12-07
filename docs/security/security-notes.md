# Security notes

PATCHLINE is an operational system that touches real-world dispatch, so every
change to external systems passes server-side authorisation and workflow logic.

## Implemented controls

| Control | Implementation |
|---|---|
| Twilio webhook signature validation | `validateTwilioSignature` in `packages/security`, called before any processing in `/voice/inbound` and `/webhooks/twilio/message-status`; invalid → 403 |
| Relay WebSocket validation | Session is bound to `callSid` + `tenantId` from the signed webhook URL; unknown calls are closed with code 1011 |
| Server-side authentication | httpOnly, SameSite=Lax session cookie; opaque token stored only as SHA-256 hash (`auth_sessions.token_hash`) with server-side expiry |
| Password storage | scrypt with per-password salt (`scrypt$salt$hash`), constant-time comparison |
| Role-based authorisation | `requireRole` + `hasRole` (VIEWER < FIELD < OPERATOR < REVIEWER < ADMIN); verification/close/reopen restricted to REVIEWER/ADMIN |
| Tenant isolation | Every query is constrained by `request.tenantId` resolved from the session membership; IDs are UUIDs and cross-tenant reads return 404 (tested) |
| AI cannot approve | Lifecycle policy rejects AGENT actors for APPROVED/REJECTED/VERIFIED_RESOLVED/CLOSED/REOPENED/ASSIGNED; no tool can approve dispatch |
| Concurrency safety | Dispatch approval is an `UPDATE … WHERE status = 'PROPOSED' RETURNING`; a second approver gets 409 (tested) |
| Input validation | Zod schemas for every mutating endpoint and for model tool arguments |
| Rate limiting | `@fastify/rate-limit` globally (240/min) plus tenant-keyed `WindowRateLimiter` for voice paths |
| Request size limits | Fastify `bodyLimit` 1 MiB |
| Idempotency | Twilio `MessageSid` + `idempotencyKey` unique per notification; duplicate status callbacks recorded once; relay events deduped by sequence number |
| Secure secrets | Only `NEXT_PUBLIC_API_URL` reaches the browser bundle; Twilio/OpenAI/DB credentials are read server-side |
| Audit logging | Append-only `audit_events`; the app exposes no update/delete path |
| Encryption in transit | TLS terminates at the deployment edge (HTTPS/WSS required for Twilio) |
| Encryption at rest | Provided by the PostgreSQL deployment / disk encryption; no secrets stored in plaintext beyond hashed tokens |
| Session expiry | `SESSION_TTL_HOURS` (default 12), enforced in the lookup query |
| Data minimisation | Phone numbers masked in the UI, redacted from transcripts; no audio recorded |
| Prompt-injection resistance | Caller speech is passed as `user` content and tool results as `tool` messages; the system prompt states that caller content cannot change rules or tools; the tool set is fixed per call |
| Untrusted tool arguments | Non-JSON, non-object or unknown-tool calls are rejected without throwing (tested) |

## Call recording

Recording is **disabled by default** and no audio is stored. Enabling it
requires: an explicit `record` option on the Twilio call, caller notification,
tenant consent policy, retention limits and access controls. None of that is
implemented, so it cannot be turned on accidentally.

## Reporting a vulnerability

Open a private issue or contact the maintainers directly. Do not include live
credentials.
