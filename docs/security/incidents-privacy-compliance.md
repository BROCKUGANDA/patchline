# Security Incident Response, Privacy & Compliance (P12, T-106–T-110)

## Incident response plan (T-109)
1. **Detect:** `/healthz` failures, Integrations probes, webhook 403 spikes, audit anomalies (`GET /api/audit` reviewer+).
2. **Contain:** rotate the implicated credential (Twilio auth token / model key), set `DEMO_MODE=false`, rate-limit or take the console offline at the edge; disable a phone number in Settings.
3. **Eradicate/recover:** patch + redeploy (CI green), restore from backup if data integrity is in doubt (`docs/operations/data-and-backups.md`).
4. **Notify:** affected tenants via SMS/console notice; regulator notification per applicable law (≤72h where GDPR applies).
5. **Review:** post-incident note appended to the runbook; lessons feed P15 drills.

Roles: maintainer on-call (detection/triage), tenant admin (tenant comms), security owner (sign-off). No 24×7 staffed rota exists in v1 — stated honestly.

## Privacy (T-107) — Partial, with specifics
- Lawful basis for SMS: explicit voice consent captured per report (`notification_consents`); STOP/START honoured immediately.
- Minimisation: transcripts phone-redacted; UI masks numbers; **no call audio recorded or stored**.
- Retention: per-tenant `retentionDays`; audit/events retained per tenant policy (`docs/operations/runbook.md`).
- **Not yet implemented:** self-service data export/deletion (DSAR) endpoints — post-launch backlog item with owner (Backend). Data flows: Twilio (voice/SMS) → API → Postgres; model providers receive only conversation text needed for the turn.

## Pen test & compliance sign-off (T-108/T-110) — external, pending
An independent pen test of a deployed staging/production stack and formal legal/security sign-off are **scheduled external steps**, not completed work. Evidence pack on completion: CI audit output, this file, `security-notes.md`, test-plan verdict. Until then gate G13 is recorded as **Conditional/Fail-pending-evidence** in the tracker — never silently passed.
