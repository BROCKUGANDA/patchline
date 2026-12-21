# PATCHLINE

**One call. One connected response.** Voice-to-action infrastructure intelligence for community infrastructure.

PATCHLINE lets anyone report a broken water point, dark street or blocked drain over an ordinary phone call. The voice agent understands the caller, the incident engine links duplicate reports, operators approve dispatch, and an incident is only marked resolved after field evidence is verified by an authorised reviewer.

Built for the **Twilio Voice AI Hackathon**, Track 1 (The Voice AI Agent).

## Live submission

| | |
|---|---|
| **Hosted product (web + API + relay)** | **https://patchline.aiazimara.com/** (Render default alias: https://patchline-3i4e.onrender.com/) |
| **Dial-in line (judges can call this)** | **+1 267 490 4795** |
| **Operations console logins** | `admin@patchline.demo` · `reviewer@patchline.demo` · `field@patchline.demo` — password `patchline-demo` |
| **Demo video (2:46, under 3 min)** | [`docs/demo/patchline-demo.mp4`](docs/demo/patchline-demo.mp4) — narrated walkthrough with a real Conversation Relay session replay and recorded production flows (`scripts/demo-video/`). YouTube thumbnail (1280×720): [`docs/demo/patchline-thumbnail.jpg`](docs/demo/patchline-thumbnail.jpg) / `.png` |
| **Repository** | https://github.com/BROCKUGANDA/patchline (MIT) |
| **Render service** | `srv-dckp4pt6e07s73cvpong` — see [`render.yaml`](render.yaml) and [`docs/operations/render-deploy.md`](docs/operations/render-deploy.md) |

Outbound "Call me" form works for destinations Twilio permits. This Twilio account (`Aotema`, Full) was created outside the US/Canada; calling **+1 destinations** returns Twilio error `21216` until a Primary Customer Profile is approved in Trust Hub, so the hosted page explains that honestly and judges should **dial +1 267 490 4795** instead.

---

## What is actually implemented

| Capability | Status | Where |
|---|---|---|
| Twilio inbound voice webhook with signature validation | Implemented and **live** on Render (`+1 267 490 4795`) | `apps/api/src/routes/voice.ts` |
| Twilio Conversation Relay WebSocket (setup, prompt, interrupt, dtmf, error) | Implemented and verified against production with the live model | `apps/api/src/routes/voice.ts`, `apps/api/src/voice/session.ts` |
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
| Hosted callback trigger (landing-page "Call me" form + `POST /api/public/callback-request`) | Implemented and exercised live; non-+1 destinations ring, +1 blocked by Twilio PCP rule | `apps/web/components/landing.tsx`, `apps/api/src/routes/callback.ts` |
| SMS inbound opt-out (STOP/START) and status callbacks | Implemented | `/webhooks/twilio/*` |
| Twilio webhook auth: HMAC capability token (4 h, covers reconnect) or Twilio signature; signature validation accepts the configured public URL **and** the host actually presented, so `patchline.aiazimara.com` and `patchline-3i4e.onrender.com` both verify; relay frames processed strictly in order | Implemented, unit-tested; signed webhook + relay verified live on both hosts (custom after cutover; forged token rejected 1008) | `apps/api/src/twilio-urls.ts`, `apps/api/src/routes/voice.ts`, `apps/api/src/routes/callback.ts`, `apps/api/src/routes/overview.ts` |
| Production deployment on Render: one service serves API + SSE + WSS + exported web at **patchline.aiazimara.com** (verified custom domain, Cloudflare DNS-only CNAME) plus the onrender alias; persistent disk at `/var/data`; migrations + demo self-seed on first boot; `/healthz` | Live | `render.yaml`, `apps/api/src/server.ts`, `apps/api/src/config.ts`, `docs/operations/render-deploy.md` |
| Deep UI/UX polish: self-hosted Space Grotesk / Inter / IBM Plex Mono (`next/font`), favicon + metadata, rebuilt landing/login/console, lifecycle stepper, responsive mobile bottom nav with sign-out, notices, focus rings, reduced-motion support, Loom error boundary + post-paint WebGL mount | Implemented | `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/components/*` |
| Demo video pipeline: Gemini TTS narration, Playwright production flow capture, HyperFrames title/call-replay/outro cards, ffmpeg assembly; rendered MP4 | Implemented | `scripts/demo-video/`, `docs/demo/patchline-demo.mp4` |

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
| `DATA_DIR` | Root for PGlite + uploaded evidence (set `/var/data` on Render) | repo `data/` |
| `PGLITE_DIR` | Explicit PGlite directory | `{DATA_DIR}/pglite` |
| `DEMO_MODE` | `false` disables demo/dev endpoints | demo endpoints enabled |
| `AUTO_SEED_DEMO` | `false` skips first-boot demo seeding | seeds the demo org + demo world when the database has no tenant |
| `NEXT_PUBLIC_API_URL` (web build) | Only for split-host development; leave unset in the single-service deployment | same-origin (`""`) |

Secrets are only read server-side. The browser bundle receives no secrets; in the single-service deployment it calls the API on the same origin.

## Twilio setup

1. Buy a voice-capable number in Twilio.
2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, and `API_BASE_URL` to the public HTTPS URL of the API.
3. Configure the number's **Voice → A call comes in** webhook to `POST {API_BASE_URL}/voice/inbound`.
4. Ensure the API is reachable over WSS: the relay endpoint is `{wss://API_BASE_URL}/voice/relay`.
5. Register the number in the console under Settings → Phone numbers (tenant routing is by dialled number). `npm run db:seed` registers `TWILIO_PHONE_NUMBER` automatically when it is set in `.env`.
6. Set the number's **Status callback URL** to `POST {API_BASE_URL}/voice/status` (outbound callback calls pass it automatically) so call rows record ringing/completed/failed truthfully.
7. For SMS, enable messaging on the number and set `TWILIO_MESSAGING_NUMBER`; status callbacks go to `POST {API_BASE_URL}/webhooks/twilio/message-status`.

The generated TwiML turns on `dtmfDetection`, speech barge-in (`interruptible="speech"`), `echoPromptFiltering` (so speaker bleed does not make the agent interrupt itself) and `applicationReconnect` (Twilio re-opens the same signed WSS URL after a drop; the session restores history, incident state and transcript sequence by `CallSid`). The landing page shows the dial-in number and, when outbound calling is configured, a "Call me" form that triggers an outbound call without logging in.

**Outbound +1 restriction (verified live):** Twilio accepts the call to a non-+1 verified number and rings it, but blocks **+1 destinations** on accounts created outside the US/Canada on or after 8 Oct 2025 until a **Business Primary Customer Profile** is approved in Trust Hub (error `21216`). The account here is Full, not trial. Inbound calls to `+1 267 490 4795` are unaffected. The callback route records the dial row immediately so `ringing`, `answered`, `no-answer`, `busy` and `completed` status callbacks update the Call centre truthfully.

Both webhooks validate `X-Twilio-Signature` against the exact public URL before doing anything.

## Verification and tests

```bash
npm run typecheck   # backend + shared packages + web
npm test            # vitest: 82 unit + integration tests (in-memory PGlite)
npm run test:web    # vitest + Testing Library: 9 web tests
npm run villa:check # tracker conformance (129 tasks accounted for)
```

Covered scenarios include: lifecycle policy (agents can never verify/approve), correlation linking vs separation, lookback windows, severity classification, TwiML escaping and relay hardening attributes, Twilio webhook signature and relay capability-token accept/reject, password hashing, transcript redaction, rate limiting, tool-argument hardening, tenant isolation, cross-tenant incident reads, simulated single- and multi-turn voice calls (including the rule-based fallback filing a complete report), invalid login, verification requires evidence + role, event title word-boundary trimming, host-aware Twilio signature URLs, and double-approval prevention. 82 backend tests + 9 web tests.

**Live verification against Render production (21–22 Dec 2026):**

- Signed Twilio inbound webhook → 200 Conversation Relay TwiML with `interruptible="speech"`, `dtmfDetection`, `echoPromptFiltering`, `applicationReconnect`, and a signed WSS URL; forged capability token rejected with `1008`.
- Real relay session with the **live subq model** (`CA_live_mxxry1v99255572f`): caller reports no water at the North Gate community hall → agent finds the asset, links an existing report, drafts, gets "Yes, please file it" and files `PL-DEMO-2600001` with tool calls `find_assets`, `find_similar_incidents`, `create_incident_draft`, `submit_report`; transcript persisted and visible in the Call centre.
- Outbound callback to the verified Ugandan (`+256…`) number: Twilio created call `CAe043a0…`, it rang and ended `NO_ANSWER` after ~56 s. Status callbacks are configured on the call; the production build shipped afterwards records the outbound call row at dial time so ringing/answered/`NO_ANSWER`/`COMPLETED` update the Call centre (not re-dialled after that change). Attacking +1 destinations returns Twilio `21216` (PCP requirement above).
- Production demo flow through the browser: admin login → dispatch approval → work started/completed → field evidence attached → reviewer notes → **Verified Resolved**; plus simulated call, incident links, analytics and integrations (Twilio voice LIVE, subq model live, PGlite SANDBOX, work orders DEMO).

## Incident lifecycle

`NEW → TRIAGING → AWAITING_REVIEW → APPROVED → ASSIGNED → IN_PROGRESS → AWAITING_VERIFICATION → VERIFIED_RESOLVED → CLOSED`, plus `REOPENED`, `REJECTED`, `DUPLICATE_LINKED`.

Rules enforced server-side:

- The AI agent can **never** set `APPROVED`, `REJECTED`, `VERIFIED_RESOLVED`, `CLOSED`, `REOPENED` or `ASSIGNED`.
- `VERIFIED_RESOLVED` requires `AWAITING_VERIFICATION` **and** at least one field evidence record **and** a reviewer/admin role.
- Every transition writes an append-only audit row with actor, from/to status and reason.
- A linked report keeps its own row; the original caller's report is never overwritten.

## Design system: THE SIGNAL FABRIC

Dark industrial surfaces, Signal Lime (`#C7F36B`) for live actions, Electric Teal (`#58D8CA`) for progressing states, Amber for attention, Incident Coral for danger. Space Grotesk display, Inter UI, IBM Plex Mono for identifiers — self-hosted through `next/font` (no runtime font requests). Bespoke SVG icon family, favicon, and open-graph metadata. Landing, login, command centre, call centre, incident lifecycle stepper, dispatch, analytics and integrations share one responsive system (single column below 980 px, bottom nav with sign-out below 860 px). Notices carry real server messages; colour is never the only signal; focus rings, skip link and `prefers-reduced-motion` are honoured; haptics are opt-in and only where `navigator.vibrate` exists. The 3D Repair Loom mounts after first paint, falls back to the 2D SVG on WebGL failure via an error boundary, and is tested on desktop and mobile.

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

### Render (live)

`render.yaml` describes the production service: Node runtime, `npm ci && npm run build`, `npm run start:api`, health check `/healthz`, a 5 GB disk at `/var/data` (`DATA_DIR=/var/data`), and `https://patchline.aiazimara.com` for `API_BASE_URL`, `WEB_BASE_URL` and `CORS_ORIGINS` (the onrender alias stays reachable). Custom domain `patchline.aiazimara.com` is a DNS-only CNAME in Cloudflare to `patchline-3i4e.onrender.com`; Render issued TLS and marks it verified. One process serves REST, SSE, the Conversation Relay WebSocket and the exported web build. Migrations run before the listener starts and the demo organisation (including `TWILIO_PHONE_NUMBER`) self-seeds on first boot when `DEMO_MODE=true`.

```bash
render blueprints validate render.yaml
render deploys create srv-dckp4pt6e07s73cvpong --wait --confirm -o json
```

Full service configuration, Twilio webhook URLs, rotation and rollback are in [`docs/operations/render-deploy.md`](docs/operations/render-deploy.md).

## Known limitations

- **Conversation Relay protocol**: the signed Twilio webhook, relay capability-token auth, WebSocket session and live subq model have been exercised end-to-end against the production Render URL with the real Twilio message shapes. A human-answered PSTN call (Twilio-side speech recognition and TTS audio) has not been observed by a human in this environment; field-test by dialling **+1 267 490 4795**.
- **Outbound +1 calls** are blocked by Twilio error `21216` for this account until a Business Primary Customer Profile is approved in Trust Hub (account created outside the US/Canada on/after 8 Oct 2025). Outbound to other permitted destinations works; inbound dial-in is unaffected.
- **Redis / BullMQ** are not required: rate limiting is in-process and notifications retry in-process. Multi-instance deployments should move both to Redis (interfaces are already isolated).
- **Speech recognition / TTS** are Twilio's (Conversation Relay). No audio is recorded or stored.
- **Provider order** is subq → OpenAI → rule-based fallback; each failure is logged and labelled in Integrations. With no model key configured the fallback is deterministic (not an LLM) and still completes the full report flow end to end; set `SUBQ_API_KEY` or `OPENAI_API_KEY` for open-ended natural language.
- **Human handoff** records a handoff request and audit event; it does not perform a live warm transfer to a human number.
- **Hosted callback form** requires the public HTTPS deployment and Twilio credentials; it reports Twilio's real error (blocked country/number, +1 PCP block) instead of faking a call. Unanswered outbound calls are kept as `NO_ANSWER` rows via status callbacks.
- **Demo video** — `docs/demo/patchline-demo.mp4` is 2:46 (1920×1080, H.264/AAC, narrated with Gemini TTS, cards rendered with HyperFrames, product flows recorded with Playwright, assembled with ffmpeg); its 1280×720 thumbnail is `docs/demo/patchline-thumbnail.jpg`. It still needs to be uploaded to a public YouTube link with that thumbnail by the team; YouTube credentials are not available in this environment. The recorded production data was reset after capture; the demo walkthrough itself exercised the real admin, dispatch, evidence and verification flow.
- **MapLibre** is included as a dependency for optional geo views; the console ships the Loom and asset registry as the primary spatial views.
- **3D Loom** needs WebGL; without it the identical graph renders as accessible 2D SVG.
- Demo assets are fictional and marked `DEMO` throughout.
- **API pagination**: list endpoints are tenant-scoped and bounded for v1 dataset sizes; cursor pagination is a scheduled hardening item (see `docs/architecture/architecture.md`).

## License

MIT. See `LICENSE`.
