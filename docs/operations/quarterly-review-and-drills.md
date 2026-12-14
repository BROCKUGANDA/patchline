# Quarterly Review Template (T-125) & Drill Calendar (T-126/T-127)

## T-125 Performance & cost review (quarterly, 90 min)
Agenda:
1. SLO check: p95 latency (load script + Grafana), error rate, job dead-letter count.
2. Capacity: DB size/connections, upload storage, SMS spend vs incidents.
3. Right-sizing actions (instance sizes, retention `retentionDays`, backup retention).
4. Dependency/certificate hygiene (`npm audit`, cert expiry dates).
Record decisions + owners below; carry actions into `docs/product/backlog-and-roadmap.md`.

## T-126 Maintenance calendar (monthly, owner: maintainer)
| Cadence | Task |
|---|---|
| Weekly | `npm audit` review, dead-letter jobs triage, smoke schedule check |
| Monthly | Dependency updates (minor/patch), backup verification (`backup-restore.ps1` dry run), cert expiry check |
| Quarterly | DR drill (below), incident drill (below), cost review (T-125), pen-test delta review |

## T-127 Drill calendar
| Drill | Procedure | Target | Evidence |
|---|---|---|---|
| Restore drill (quarterly) | `scripts/backup-restore.ps1` against prod dump → scratch verify | RTO ≤ 4h, RPO ≤ 24h | Output log attached to release notes |
| Incident drill (quarterly) | Rotate a credential via `scripts/rotate-secrets.ps1` on staging; simulate relay failure | Contain ≤ 30 min | Timeline in runbook addendum |
| Rollback drill (per release) | `scripts/deploy.ps1` previous-tag rollback on staging | ≤ 15 min | Timed in release PR |

Findings feed the backlog; repeat failures become release blockers.
