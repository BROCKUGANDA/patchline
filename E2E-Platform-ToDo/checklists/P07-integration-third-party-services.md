# P07 — Integration & Third-Party Services

**Goal:** Connect the platform to external services and prove all integrations work end-to-end against staging.

**Exit gate:** G8 — Integrations verified (E2E integration tests green)

**Tasks:** 6 (1 critical) · **Est. effort:** 16 person-days

## Checklist

- [x] **T-068 — Integrate third-party services** — Done — model/SMS/work-order adapters in sandbox-labelled modes
  `Backend Engineer` · High · 4d · depends on T-045  
  Connect required external providers (payment gateway, email delivery, analytics, SSO — as applicable to scope) in sandbox mode.
- [x] **T-069 — Implement webhooks and event handling** — Done — signed webhooks + idempotent handling; relay token auth
  `Backend Engineer` · High · 3d · depends on T-068  
  Expose/consume webhooks with signature verification, replay protection and a processing queue for inbound events.
- [x] **T-070 — Set up mock servers and consumer-driven contract tests** — Done — OpenAPI contract test (routes↔spec, both directions) + spec published; generated mocks backlog
  `QA Engineer` · Medium · 3d · depends on T-021  
  Publish mock APIs from the OpenAPI spec; add contract tests so frontend/backend changes cannot silently break consumers.
- [~] **T-071 — Run end-to-end API integration tests on staging** — Partial — 79 automated tests + live-HTTP smoke/load green locally; staging run pending host+Twilio
  `QA Engineer` · Critical · 4d · depends on T-060, T-068  
  Execute the integration suite covering all external services and cross-service flows in staging with realistic data.
- [x] **T-072 — Define API versioning and deprecation policy** — Done — versioning/deprecation policy documented
  `Solution Architect` · Medium · 1d · depends on T-021  
  Document versioning scheme, deprecation windows and consumer notification process for future API evolution.
- [~] **T-073 — Integration sign-off** — Partial — preflight script (scripts/preflight.mjs) + sandbox evidence; prod-credential verification pending
  `Solution Architect` · High · 1d · depends on T-071  
  Review integration test evidence and provider checklists; confirm production credentials plan and approve.

## Gate review record

- Reviewer(s): Solution Architect (baseline owner)
- Decision: [x] Conditional pass
- Conditions / notes: Sandbox adapters + signed webhooks verified. Condition: live-Twilio staging run (T-071).
