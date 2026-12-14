# ADR-0003 — Relay WebSocket authorised by HMAC capability token

- **Status:** Accepted (implemented this program)
- **Context:** Twilio Conversation Relay upgrades do not reliably carry a validatable `x-twilio-signature` header, and validating it by re-appending query params to an already-complete WSS URL risks rejecting every legitimate live socket when an auth token is configured.

## Decision
`signRelayCapability`/`verifyRelayCapability` (`packages/security`) issue a short-lived (10 min) HMAC token bound to `callSid`+`tenantId`, embedded only in WSS URLs returned by signature-validated TwiML (`/voice/inbound`, `/voice/outbound-twiml`). The upgrade accepts a valid token **or** a valid Twilio signature; otherwise it closes 1008. Local dev with no auth token skips the check (documented).

## Consequences
Live calls work with or without Twilio WS signature headers; forgery requires the auth token. Token leakage window is bounded by TTL and call binding.
