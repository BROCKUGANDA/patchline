# Changelog

Semantic versioning. Entries describe merged, verified changes only.

## [Unreleased]
### Added
- Render production deployment: `render.yaml` Blueprint, root `start` script, `DATA_DIR`-aware PGlite/evidence storage, startup migrations and first-boot demo self-seeding (`seedDemoOrganisation` shared with `db:seed`), `/healthz` check, 5 GB persistent disk; live at https://patchline-3i4e.onrender.com with Twilio number `+12674904795`. See `docs/operations/render-deploy.md`.
- Deep UI/UX polish: self-hosted Space Grotesk / Inter / IBM Plex Mono via `next/font`, favicon and open-graph metadata, rebuilt landing (hero, live pipeline card, callback form, workflow steps, audience, honest demo-vs-live panel), rebuilt login, responsive console layouts (`.calls-layout`, `.detail-layout`, incident lifecycle stepper, mobile bottom nav with sign-out), unified notices, focus rings, hover/entry motion with reduced-motion respected, self-hosted scrollbars, responsive Loom detail card and a WebGL error boundary + post-first-paint mount.
- Demo video pipeline (`scripts/demo-video/`): Gemini flash-TTS narration (9 scenes, 155 s), Playwright Chromium 1080p capture of real production flows with a visible cursor, HyperFrames (`hyperframes@0.10.59`) intro / real-call-replay / outro cards with GSAP timelines, ffmpeg assembly (CRF 16, AAC, faststart); output `docs/demo/patchline-demo.mp4` (2:46, 1920×1080, 22 MiB).
- Live verification on production: signed Twilio inbound webhook → Conversation Relay TwiML → capability-token WSS (forged token rejected 1008) → live subq model filing `PL-DEMO-2600001` over two turns; outbound callback to the verified Ugandan number rang and ended `NO_ANSWER` (~56 s); full admin dispatch → evidence → verification flow exercised via Playwright.
- Streaming agent turn loop (`runAgentTurnStream`): model tokens are forwarded to Conversation Relay as they arrive (final chunk carries `last: true`), and tool call/result exchanges stay in conversation history so follow-up turns (confirmation, correction) keep the draftId.
- Rule-based fallback rewritten as a stateful dialogue manager that completes the full report cycle (describe → locate → find assets → draft → confirm → submit), handles emergency advice, human handoff and reference lookup, and is covered by unit tests.
- Multi-turn simulated calls (`utterances[]`) through the real voice pipeline, wired to the Call centre simulator (one line per caller turn).
- Landing-page hosted callback trigger ("Prefer we call you?") backed by `outboundEnabled` in `GET /api/public/config`; outbound Twilio calls now pass a status callback.
- Conversation Relay TwiML enables `dtmfDetection`, speech barge-in (`interruptible="speech"`), `echoPromptFiltering` and `applicationReconnect`.
- Custom domain assignment: Render service `patchline` now serves **https://patchline.aiazimara.com** (Cloudflare DNS-only CNAME, Render-verified TLS) alongside the onrender alias; Twilio webhooks and Render env URLs moved to it; host-aware Twilio signature validation added (`apps/api/src/twilio-urls.ts`, 4 unit tests) so both hosts verify during/after cutover; live signed webhook + relay probe re-run on the custom domain.
- YouTube thumbnail: `docs/demo/patchline-thumbnail.jpg`/`.png` (1280×720, `scripts/demo-video/thumbnail.html` + `make_thumbnail.mjs`), outro card domain updated to `patchline.aiazimara.com` and video re-rendered.
- E2E-Platform-ToDo program execution: PRD/UX/architecture baselines + ADRs, data-model note, OpenAPI spec, backend/frontend capability map, environment/config + onboarding + data/backup docs, QA test plan, observability/incident/privacy/compliance docs, release/rollback + production/launch runbooks, user guide.
- Documentation refresh for the live deployment: Render deployment runbook (`docs/operations/render-deploy.md`), updated demo guide (live URLs, evidence-before-verify path, Twilio +1 PCP caveat), QA test plan and environments/config docs, demo-video pipeline README and publishing checklist.
- Production Dockerfiles (`Dockerfile.api`, `Dockerfile.web`) + `docker-compose.prod.yml`; GitHub Actions CI (typecheck, tests, builds, audit, villa-check, Docker builds) + PR template.
- Villa-check tracker conformance (`npm run villa:check`).

### Fixed
- UI API base URL defaults to same-origin (`""`) instead of `http://localhost:3001`, so the exported web console works on the single-service deployment without a build-time `NEXT_PUBLIC_API_URL`.
- Conversation Relay WebSocket frames are processed strictly in arrival order; a prompt arriving right behind `setup` can no longer race session creation and be dropped.
- Outbound callback records the call row when Twilio accepts the dial, so `ringing` / `answered` / `no-answer` / `busy` / `failed` / `completed` status callbacks update a visible call; terminal statuses set stage `ENDED`; Twilio block errors (geo / 21216 Primary Customer Profile) map to an honest dial-in hint.
- 3D Repair Loom mounts after first paint and survives WebGL failures through an error boundary that renders the 2D SVG fallback; haptics respect the stored preference and reduced-motion.
- Incident titles truncate on word boundaries (no mid-word cut) and seeded demo reports are labelled clearly in incident detail.
- Voice session tool-state propagation: `handoffRequested` and `smsConsent` set by tools now reach the session (previously copied by value and lost).
- Relay reconnects: transcript event sequence resumes from the persisted maximum (unique `(callId, seq)` no longer drops replayed events), capability token TTL covers a full call (4h), dropped sockets get a grace window before the call is marked complete, and a terminal Twilio status callback is never overwritten with `COMPLETED`.
- Relay WebSocket lacks a fail-closed guard when `NODE_ENV=production` and no Twilio auth token is configured; caller prompts are serialised so two turns never generate concurrently; silence counter resets when the caller speaks; in-flight generation stops on end/suspend.
- Streaming failover no longer replays a partial answer through the fallback provider after tokens were already sent.
- Test suite hermeticity: clears `SUBQ_API_KEY` so tests never call a live model provider from the machine environment.
- Static web export is located from the repo root, not the process cwd (workspace scripts run with cwd=`apps/api`, so `npm run start:api` previously returned 404 for `/` despite a built `apps/web/out`).
- Demo seed registers `TWILIO_PHONE_NUMBER` when set, so inbound calls and the hosted callback trigger resolve the demo tenant without manually re-entering the number.
- Relay WebSocket authorisation: short-lived HMAC capability token (`rt`) bound to callSid+tenantId, issued in signature-validated TwiML; upgrade accepts token or Twilio signature (previously header-only fail-closed could reject legitimate live sockets).
- Hosted callback tenant routing: outbound TwiML now matches either call party to a registered Twilio number (judge number is `To`, Twilio number is `From` on outbound legs); human caller derived correctly for SMS.
- Asset CSV export route registered before `/:id` so the static segment is never shadowed.

## [0.1.0]
- PATCHLINE voice-to-action platform: Twilio Conversation Relay voice agent, deterministic correlation, role-gated lifecycle with evidence-gated verification, human-approved dispatch, SMS consent/status loop, multi-tenant console with Repair Loom, simulated voice path. 49 automated tests.
