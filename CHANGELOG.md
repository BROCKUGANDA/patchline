# Changelog

Semantic versioning. Entries describe merged, verified changes only.

## [Unreleased]
### Added
- E2E-Platform-ToDo program execution: PRD/UX/architecture baselines + ADRs, data-model note, OpenAPI spec, backend/frontend capability map, environment/config + onboarding + data/backup docs, QA test plan, observability/incident/privacy/compliance docs, release/rollback + production/launch runbooks, user guide.
- Production Dockerfiles (`Dockerfile.api`, `Dockerfile.web`) + `docker-compose.prod.yml`; GitHub Actions CI (typecheck, tests, builds, audit, villa-check, Docker builds) + PR template.
- Villa-check tracker conformance (`npm run villa:check`).

### Fixed
- Relay WebSocket authorisation: short-lived HMAC capability token (`rt`) bound to callSid+tenantId, issued in signature-validated TwiML; upgrade accepts token or Twilio signature (previously header-only fail-closed could reject legitimate live sockets).
- Hosted callback tenant routing: outbound TwiML now matches either call party to a registered Twilio number (judge number is `To`, Twilio number is `From` on outbound legs); human caller derived correctly for SMS.
- Asset CSV export route registered before `/:id` so the static segment is never shadowed.

## [0.1.0]
- PATCHLINE voice-to-action platform: Twilio Conversation Relay voice agent, deterministic correlation, role-gated lifecycle with evidence-gated verification, human-approved dispatch, SMS consent/status loop, multi-tenant console with Repair Loom, simulated voice path. 49 automated tests.
