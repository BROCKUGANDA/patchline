# Operations runbook

## Health

- `GET /healthz` returns database mode and timestamp.
- Integrations screen runs live probes for model, SMS and work-order adapters.
- SSE connection state is shown in the command centre header (`Live stream` /
  `Reconnecting` / `Offline`).

## Common tasks

| Task | Command / location |
|---|---|
| Apply migrations | `npm run db:migrate` |
| Seed demo data | `npm run db:seed` |
| Reset demo data | Console → Settings → Reset demonstration data |
| Register a Twilio number | Console → Settings → Phone numbers |
| Rotate the model key | Update `OPENAI_API_KEY` and restart the API |
| Inspect audit trail | `GET /api/audit` (reviewer+) or incident timeline |

## Failure handling

- **Model provider down or out of quota**: the API logs the primary error and
  uses the labelled fallback; Integrations shows the reason. No incident data
  is lost.
- **SMS provider failing**: notifications stay `FAILED` with the error and are
  retried with bounded exponential backoff; they are never silently dropped
  and never reported to the caller as sent.
- **Work-order provider failing**: the assignment is still approved and visible,
  with `externalRef` null and an audit entry naming the error.
- **WebSocket disconnect**: the relay session ends cleanly; the call is marked
  COMPLETED and its transcript is retained.
- **Duplicate webhook**: signature-validated, then deduplicated by `MessageSid`
  and idempotency keys.

## Data retention

Call audio is never stored. Transcripts, reports and audit events are retained
by tenant policy (`tenant_settings.retentionDays`). Notification bodies are kept
for delivery auditing.
