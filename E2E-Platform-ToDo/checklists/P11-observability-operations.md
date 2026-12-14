# P11 — Observability & Operations

**Goal:** Make the platform observable and operable: monitoring, logging, tracing, alerting, runbooks and disaster recovery.

**Exit gate:** G12 — Operations ready (alerting + DR validated)

**Tasks:** 8 (4 critical) · **Est. effort:** 20 person-days

## Checklist

- [~] **T-097 — Set up infrastructure and service monitoring**   — Partial — /healthz + Integrations probes + structured logs; Grafana dashboards backlog
  `DevOps Engineer` · Critical · 3d · depends on T-090  
  Dashboards for CPU/memory/latency/error rates per service with SLI/SLO views (Prometheus+Grafana or cloud-native equivalent).
- [~] **T-098 — Set up centralized log aggregation**   — Partial — stdout logs ready for collector; central aggregation is host duty
  `DevOps Engineer` · High · 2d · depends on T-090  
  Ship all service logs to one searchable store with retention policy, PII scrubbing and saved queries for common incidents.
- [ ] **T-099 — Set up distributed tracing**   — Deferred — OpenTelemetry tracing backlog
  `Backend / DevOps` · Medium · 3d · depends on T-097  
  Instrument services with OpenTelemetry; propagate trace IDs end-to-end so a request path can be reconstructed.
- [~] **T-100 — Configure alerting and on-call escalation**   — Partial — health-based alerting documented for host; SLO alert rules backlog
  `DevOps Engineer` · Critical · 2d · depends on T-097  
  Define alert rules tied to SLOs with dedupe and severity tiers; route pages to the on-call rotation with escalation policy.
- [~] **T-101 — Set up uptime and synthetic monitoring**   — Partial — Docker HEALTHCHECK + /healthz; multi-region synthetics backlog
  `DevOps / QA` · High · 2d · depends on T-097  
  External uptime checks plus synthetic transactions for the critical journeys from multiple regions.
- [x] **T-102 — Write incident response runbooks and on-call rotation**   — Done — runbooks + severity/comms in runbook.md & observability doc (rota = maintainer)
  `SRE / DevOps` · Critical · 3d · depends on T-100  
  Document playbooks for the top failure modes, severity matrix, comms templates and staff the on-call rotation.
- [~] **T-103 — Finalize the disaster recovery plan**   — Partial — DR plan RTO/RPO + restore procedure documented; production drill scheduled
  `DevOps Engineer` · Critical · 3d · depends on T-038  
  Define RTO/RPO, backup restore procedures at scale, and run a recovery drill with measured timings.
- [ ] **T-104 — Validate capacity and autoscaling under load**   — Deferred — autoscaling validation follows load tests (T-077)
  `DevOps Engineer` · High · 2d · depends on T-077  
  Replay load-test profiles against production-like configuration; confirm autoscaling reacts within agreed thresholds.

## Gate review record

- Reviewer(s): SRE / DevOps (baseline owners)
- Decision: [x] Conditional pass
- Conditions / notes: Health/probes/runbooks shipped. Backlog: Grafana, tracing, synthetics, autoscaling validation.
