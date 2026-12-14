# Observability, Incident Response & DR (P10–P12 evidence)

## Monitoring (T-097/T-098/T-101) — Partial
- `GET /healthz` (DB mode + timestamp) + Docker HEALTHCHECKs; Integrations screen runs live probes (model/SMS/work-order) with truthful states.
- Structured Fastify logs (JSON in production via stdout) with request context; errors centralised in `server.ts` handler. Log aggregation/retention is the host’s job (ship stdout to your collector; PII already minimised/redacted upstream).
- Prometheus/Grafana dashboards, OpenTelemetry tracing (T-099), synthetic multi-region checks (T-101): **not implemented in v1** — documented backlog, operators use `/healthz` + Integrations + audit views meanwhile.

## Alerting & on-call (T-100/T-102) — Partial
Alert-on-healthz-failure is the host/reverse-proxy duty. Severity matrix + comms templates live in the runbook (`docs/operations/runbook.md`); a staffed on-call rotation is an organisational step recorded at closure (P15), not code.

## DR (T-103)
See `docs/operations/data-and-backups.md`: RPO ≤ 24h / RTO ≤ 4h targets, logical dump + restore-drill procedure, quarterly drill schedule (P15). First production restore drill is an open ops action.

## Capacity/autoscaling validation (T-104) — planned with load tests (T-077).

## Security operations (P12)
- **SCA (T-105):** `npm audit --audit-level=high` in CI blocks merges on high/critical dependency findings. Container-image scanning joins with the registry step (backlog).
- **Secrets (T-106):** env-only secrets, rotation = provider-console rotate + env update + API restart (runbook).
- **Privacy (T-107) — Partial:** consent capture + STOP/START opt-out, phone redaction/masking, retention policy field, no audio storage. Self-service export/deletion (DSAR) portal is post-launch work — stated plainly.
- **Pen test (T-108), incident-response plan (T-109), compliance sign-off (T-110):** external/procedural — tracked in `docs/security/incident-response.md`; **not faked as done.**
