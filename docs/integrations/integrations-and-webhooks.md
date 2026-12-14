# Integrations, Webhooks & API Evolution (P07, T-068–T-073)

## Providers (T-068)
| Integration | Adapter | Sandbox/labels |
|---|---|---|
| Model | subq → OpenAI → rule-based fallback (`packages/integrations`, `apps/api/src/providers.ts`) | Each failure logged + labelled in Integrations; never silently faked |
| SMS | Twilio Messaging (`TWILIO_MESSAGING_NUMBER`) | Unconfigured → recorded FAILED with reason (never “sent”) |
| Work orders | Demo adapter (`DEMO-WO-…`, labelled SIMULATED EXTERNAL) or external REST (`WORK_ORDER_BASE_URL/TOKEN`) | Consent/idempotency/retries in `services/notifications.ts` / `services/dispatch.ts` |
| Voice | Twilio Conversation Relay (STT/TTS by Twilio; no audio stored) | Trial limits honoured honestly (503/502 paths) |

## Webhooks (T-069)
- `POST /voice/inbound`, `/voice/outbound-twiml`, `/voice/status`, `/webhooks/twilio/sms-inbound`, `/webhooks/twilio/message-status` — all signature-validated (`validateTwilioSignature`, official SDK over exact URL + sorted params) before processing; invalid → 403.
- Relay WSS authorised by HMAC capability token or Twilio signature (ADR-0003); unknown callSid → close 1011.
- Replay protection: `MessageSid` + `idempotencyKey` uniqueness, delivery-event dedupe, single-use relay `setup`. Inbound events are processed synchronously in-process (queue deferred — see backend map T-049).

## Contracts & mocks (T-070) — Partial
`docs/api/openapi.yaml` is the contract (also the P13 portal source). Consumer-driven contract tests (mock server generated from the spec) are **not yet implemented**; the integration suite exercises the real handlers via `app.inject`, and frontend types mirror `packages/contracts`. Recorded Partial.

## E2E on staging (T-071) — Partial
49 automated tests (unit + API integration incl. simulated voice pipeline, webhook rejection, double-approval, tenant isolation) run against in-memory PGlite/Postgres parity. A dedicated staging run with live Twilio + realistic data is required before production sign-off (external condition — see README limitations).

## Versioning & deprecation (T-072)
- API is unversioned under `/api/*` for v1 (single deployable). **Policy:** additive changes only within `/api/*`; breaking changes ship under `/api/v2/*` with v1 maintained ≥ 90 days, announced in release notes + Integrations screen. TwiML/relay wire shapes follow Twilio’s documented protocol independently.
- Changelog/semver: package version `0.1.0`; releases tagged `vX.Y.Z` (see P09).

## Sign-off (T-073)
Gate G8 **Conditional pass**: sandbox adapters + signed webhooks verified locally; production-credential verification awaits live Twilio credentials (external condition).
