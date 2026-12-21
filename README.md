# PATCHLINE

**One call. One connected response.** Voice-to-action infrastructure intelligence for community infrastructure.

PATCHLINE lets anyone report a broken water point, dark street or blocked drain over an ordinary phone call. The voice agent understands the caller, the incident engine links duplicate reports, operators approve dispatch, and an incident is only marked resolved after field evidence is verified by an authorised reviewer.

Built for the **Twilio Voice AI Hackathon**, Track 1 (The Voice AI Agent).

---

## What is actually implemented

| Capability | Status | Where |
|---|---|---|
| Twilio inbound voice webhook with signature validation | Implemented, needs Twilio credentials to go live | `apps/api/src/routes/voice.ts` |
| Twilio Conversation Relay WebSocket (setup, prompt, interrupt, dtmf, error) | Implemented | `apps/api/src/routes/voice.ts`, `apps/api/src/voice/session.ts` |
| Streaming relay tokens (token-by-token TTS start), interruption cancels generation, DTMF `0` for a human, silence watchdog | Implemented | `apps/api/src/voice/session.ts`, `packages/voice-engine/src/relay.ts` |
| Relay resilience: speech barge-in, echo-prompt filtering, `applicationReconnect` + session restore by callSid, durable tool history across turns | Implemented | `packages/voice-engine/src/relay.ts`, `apps/api/src/routes/voice.ts`, `packages/agent/src/orchestrator.ts` |
| Controlled agent tool registry (10 tools, no approval tool) | Implemented | `apps/api/src/services/agent-tools.ts` |
| Rule-based fallback completes the full report cycle (describe → locate → draft → confirm → submit) when no model key is set | Implemented, tested | `packages/integrations/src/scripted.ts` |
| Deterministic correlation engine (asset, category, proximity, location, time) | Implemented | `packages/incident-engine/src/correlation.ts` |
| Incident lifecycle with role-gated transitions + immutable audit | Implemented | `packages/incident-engine/src/lifecycle.ts`, `apps/api/src/services/incidents.ts` |
| Dispatch proposal → human approval → work order (demo or REST adapter) | Implemented | `apps/api/src/services/dispatch.ts` |
| Concurrency-safe approval (second approver gets 409) | Implemented, tested | `tests/integration/api.test.ts` |
| SMS consent, idempotent notifications, status callbacks, bounded retries | Implemented | `apps/api/src/services/notifications.ts` |
| Multi-tenant isolation on every query | Implemented, tested | `apps/api/src/auth.ts` |
| Live Repair Loom (R3F 3D + accessible 2D fallback) | Implemented | `apps/web/components/loom.tsx` |
| SSE live command centre, analytics, integrations, settings | Implemented | `apps/web/app/console/*` |
| Voice simulation through the real pipeline, single or multi-turn (`utterances[]`) | Implemented (clearly labelled) | `POST /api/dev/calls`, Call centre UI |
| Hosted callback trigger (landing-page "Call me" form + `POST /api/public/callback-request`) | Implemented, needs Twilio + verified number | `apps/web/components/landing.tsx`, `apps/api/src/routes/callback.ts` |
| SMS inbound opt-out (STOP/START) and status callbacks | Implemented | `/webhooks/twilio/*` |
| Relay WebSocket auth: short-lived HMAC capability token or Twilio signature when an auth token is configured | Implemented | `apps/api/src/routes/voice.ts`, `apps/api/src/routes/callback.ts`, `packages/security` |

Honest limits are listed in [Known limitations](#known-limitations).

## Architecture

```mermaid
flowchart LR
  Caller([Caller]) -- phone --> Twilio[Twilio Voice]
  Twilio -- "POST /voice/inbound (signed)" --> API
  Twilio <-- "WSS Conversation Relay" --> API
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

Voice is independently deployable from the web UI: the relay WebSocket and webhook live in the API, and the web console is a static export talking to the API.

## Monorepo layout

```text
apps/
  api/        Fastify server: REST, SSE, voice webhook + Conversation Relay WS
  web/        Next.js console + landing page (static export)
packages/
  contracts/     domain enums, DTOs, zod schemas
  database/      Drizzle schema, migrations, seed, client (Postgres or PGlite)
  incident-engine/  deterministic correlation + lifecycle policy
  agent/         system prompt, tool registry, orchestration loop
  voice-engine/  TwiML builders, relay protocol helpers, silence watchdog
  integrations/  model, SMS and work-order adapters + interfaces
  security/      password hashing, Twilio signature checks, redaction, rate limiting
infrastructure/ docker-compose for Postgres
docs/           architecture, security, operations, demo
tests/          unit + integration
```

## Quick start

Prerequisites: Node 22.6+ (uses `process.loadEnvFile`), npm.

```bash
npm install
npm run db:migrate     # creates tables (embedded PGlite by default)
npm run db:seed        # demo org, assets, incident, teams, accounts
npm run dev:api        # API on http://localhost:3001
npm run dev:web        # console on http://localhost:3100
```

Without `DATABASE_URL` the API runs on **embedded PostgreSQL (PGlite)** stored in `data/pglite`, so there is nothing else to install. Set `DATABASE_URL=postgres://…` to use a real PostgreSQL server instead (see `infrastructure/docker`).

Demo accounts (seeded, password `patchline-demo`):

| Role | Email |
|---|---|
| Administrator | `admin@patchline.demo` |
| Reviewer | `reviewer@patchline.demo` |
| Field technician | `field@patchline.demo` |

## Configuration

Copy `.env.example` to `.env`. Everything is optional; each integration degrades to a labelled fallback:

| Variable | Effect when set | Effect when unset |
|---|---|---|
| `DATABASE_URL` | PostgreSQL server | Embedded PGlite |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Real calls and signed webhooks | Voice webhook rejects unsigned requests; integrations show DISABLED |
| `TWILIO_MESSAGING_NUMBER` | Real SMS | SMS recorded as FAILED with reason (never faked as sent) |
| `SUBQ_API_KEY`, `SUBQ_MODEL`, `SUBQ_BASE_URL` | LLM-driven agent via subq (OpenAI-compatible) | falls through to OpenAI |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | LLM-driven agent | Rule-based fallback (labelled in Integrations) |
| `WORK_ORDER_BASE_URL`, `WORK_ORDER_TOKEN` | External REST work orders | Clearly-labelled demo adapter (`DEMO-WO-…`) |
| `API_BASE_URL`, `WEB_BASE_URL`, `CORS_ORIGINS` | Public URLs used in signatures/links | localhost defaults |
| `DEMO_MODE` | `false` disables demo/dev endpoints | demo endpoints enabled |

Secrets are only read server-side. The browser bundle receives only `NEXT_PUBLIC_API_URL`.

## Twilio setup

1. Buy a voice-capable number in Twilio.
2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, and `API_BASE_URL` to the public HTTPS URL of the API.
3. Configure the number's **Voice → A call comes in** webhook to `POST {API_BASE_URL}/voice/inbound`.
4. Ensure the API is reachable over WSS: the relay endpoint is `{wss://API_BASE_URL}/voice/relay`.
5. Register the number in the console under Settings → Phone numbers (tenant routing is by dialled number). `npm run db:seed` registers `TWILIO_PHONE_NUMBER` automatically when it is set in `.env`.
6. Set the number's **Status callback URL** to `POST {API_BASE_URL}/voice/status` (outbound callback calls pass it automatically) so call rows record ringing/completed/failed truthfully.
7. For SMS, enable messaging on the number and set `TWILIO_MESSAGING_NUMBER`; status callbacks go to `POST {API_BASE_URL}/webhooks/twilio/message-status`.

The generated TwiML turns on `dtmfDetection`, speech barge-in (`interruptible="speech"`), `echoPromptFiltering` (so speaker bleed does not make the agent interrupt itself) and `applicationReconnect` (Twilio re-opens the same signed WSS URL after a drop; the session restores history, incident state and transcript sequence by `CallSid`). The landing page shows the dial-in number and, when outbound calling is configured, a "Call me" form that triggers an outbound call without logging in.

Both webhooks validate `X-Twilio-Signature` against the exact public URL before doing anything.

## Verification and tests

```bash
npm run typecheck   # backend + shared packages
npm test            # vitest: unit + integration against in-memory PGlite
```

Covered scenarios include: lifecycle policy (agents can never verify/approve), correlation linking vs separation, lookback windows, severity classification, TwiML escaping and relay hardening attributes, Twilio webhook signature and relay capability-token accept/reject, password hashing, transcript redaction, rate limiting, tool-argument hardening, tenant isolation, cross-tenant incident reads, simulated single- and multi-turn voice calls (including the rule-based fallback filing a complete report), invalid login, verification requires evidence + role, and double-approval prevention. 78 tests.

## Incident lifecycle

`NEW → TRIAGING → AWAITING_REVIEW → APPROVED → ASSIGNED → IN_PROGRESS → AWAITING_VERIFICATION → VERIFIED_RESOLVED → CLOSED`, plus `REOPENED`, `REJECTED`, `DUPLICATE_LINKED`.

Rules enforced server-side:

- The AI agent can **never** set `APPROVED`, `REJECTED`, `VERIFIED_RESOLVED`, `CLOSED`, `REOPENED` or `ASSIGNED`.
- `VERIFIED_RESOLVED` requires `AWAITING_VERIFICATION` **and** at least one field evidence record **and** a reviewer/admin role.
- Every transition writes an append-only audit row with actor, from/to status and reason.
- A linked report keeps its own row; the original caller's report is never overwritten.

## Design system: THE SIGNAL FABRIC

Dark industrial surfaces, Signal Lime (`#C7F36B`) for live actions, Electric Teal (`#58D8CA`) for progressing states, Amber for attention, Incident Coral for danger. Space Grotesk display, Inter UI, IBM Plex Mono for identifiers. Bespoke SVG icon family (water, power, light, road, building, report, team, route, verify, loom, brand mark). Colour is never the only signal; every badge carries text. Motion respects `prefers-reduced-motion`; haptics are opt-in and only where `navigator.vibrate` exists.

## Deployment

The web app is a static export:

```bash
npm run build:web     # writes apps/web/out
```

Serve `apps/web/out` from any static host (or let the API serve it, as it does when present) and run the API as a long-lived Node process:

```bash
npm run start:api
```

For production use real PostgreSQL (`infrastructure/docker/docker-compose.yml`), set `NODE_ENV=production` (secure cookies), and put the API behind HTTPS so the Twilio webhook and WSS relay are reachable.

## Known limitations

- **Conversation Relay protocol**: built against Twilio's documented message shapes (`setup`, `prompt`, `interrupt`, `dtmf`, `error`; outbound `text`/`end`) and TwiML attributes (`dtmfDetection`, `interruptible`, `echoPromptFiltering`, `applicationReconnect`, `speechTimeout`). Streaming, interruption cancellation, reconnect restore and the rule-based fallback are covered by tests, but it has not been exercised against a live Twilio call in this environment (the stored Twilio credentials were rejected by Twilio's API with 401), so field-test with valid credentials before judging.
- **Redis / BullMQ** are not required: rate limiting is in-process and notifications retry in-process. Multi-instance deployments should move both to Redis (interfaces are already isolated).
- **Speech recognition / TTS** are Twilio's (Conversation Relay). No audio is recorded or stored.
- **Provider order** is subq → OpenAI → rule-based fallback; each failure is logged and labelled in Integrations. With no model key configured the fallback is deterministic (not an LLM) and still completes the full report flow end to end; set `SUBQ_API_KEY` or `OPENAI_API_KEY` for open-ended natural language.
- **Human handoff** records a handoff request and audit event; it does not perform a live warm transfer to a human number.
- **Hosted callback form** requires a public HTTPS deployment and valid Twilio credentials; it reports Twilio's real error (rate limit, geo-permission, unverified destination on trial accounts) instead of faking a call.
- **Twilio trial accounts** play a trial message before TwiML and only allow verified numbers; calls must also come from a verified number.
- **Hosted callback** places an outbound call only when Twilio is configured and the destination is verified (trial).
- **MapLibre** is included as a dependency for optional geo views; the console ships the Loom and asset registry as the primary spatial views.
- **3D Loom** needs WebGL; without it the identical graph renders as accessible 2D SVG.
- Demo assets are fictional and marked `DEMO` throughout.
- **API pagination**: list endpoints are tenant-scoped and bounded for v1 dataset sizes; cursor pagination is a scheduled hardening item (see `docs/architecture/architecture.md`).

## License

MIT. See `LICENSE`.
