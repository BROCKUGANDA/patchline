# Changelog

Semantic versioning. Entries describe merged, verified changes only.

## [Unreleased]
### Added
- Streaming agent turn loop (`runAgentTurnStream`): model tokens are forwarded to Conversation Relay as they arrive (final chunk carries `last: true`), and tool call/result exchanges stay in conversation history so follow-up turns (confirmation, correction) keep the draftId.
- Rule-based fallback rewritten as a stateful dialogue manager that completes the full report cycle (describe → locate → find assets → draft → confirm → submit), handles emergency advice, human handoff and reference lookup, and is covered by unit tests.
- Multi-turn simulated calls (`utterances[]`) through the real voice pipeline, wired to the Call centre simulator (one line per caller turn).
- Landing-page hosted callback trigger ("Prefer we call you?") backed by `outboundEnabled` in `GET /api/public/config`; outbound Twilio calls now pass a status callback.
- Conversation Relay TwiML enables `dtmfDetection`, speech barge-in (`interruptible="speech"`), `echoPromptFiltering` and `applicationReconnect`.
- E2E-Platform-ToDo program execution: PRD/UX/architecture baselines + ADRs, data-model note, OpenAPI spec, backend/frontend capability map, environment/config + onboarding + data/backup docs, QA test plan, observability/incident/privacy/compliance docs, release/rollback + production/launch runbooks, user guide.
- Production Dockerfiles (`Dockerfile.api`, `Dockerfile.web`) + `docker-compose.prod.yml`; GitHub Actions CI (typecheck, tests, builds, audit, villa-check, Docker builds) + PR template.
- Villa-check tracker conformance (`npm run villa:check`).

### Fixed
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
