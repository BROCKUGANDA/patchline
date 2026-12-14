# Improvement Backlog & Roadmap (P15, T-124/T-128)

Seeded from analytics review + known gaps. Prioritised by impact/effort; estimates in story points (SP).

## Now (next release)
| Item | Why | SP | Notes |
|---|---|---|---|
| Raise coverage 51% → 65% (voice session, overview/loom) | T-054 gate quality | 8 | Ratchet floor rises with each gain |
| Live Twilio field test + protocol hardening | Production GO condition | 5 | Inbound + callback + alerting on relay errors |
| Pen test engagement + fixes | T-108/G13 | 13 | Scope ready (`pentest-and-compliance-pack.md`) |
| Cursor pagination on list endpoints | Scale beyond v1 sizes | 5 | Documented limitation |

## Next
| Item | Why | SP |
|---|---|---|
| Redis-backed rate limiters + job queue (multi-instance) | Horizontal scale | 13 |
| Full-text search (tsvector) replacing LIKE scoring | Search quality at volume | 5 |
| Object storage for uploads (S3-compatible) + virus-scan hook | T-046 completion | 8 |
| OpenTelemetry SDK tracing | T-099 completion | 5 |
| Grafana dashboards as code in prod + alert routing to on-call | T-097/T-100 completion | 5 |
| i18n: translate console strings (es full, +locale) | T-064 completion | 8 |

## Later
Managed DB HA (T-039), K8s GitOps (Argo CD), multi-region synthetics (T-101), MapLibre geo views, native-voice languages beyond `VOICE_LANGUAGE`.

## Review cadence (T-124)
Weekly: `/api/analytics` + client-errors + jobs dead-letters → backlog reprioritise.
Quarterly: full roadmap re-plan (this file) aligned to the P15 review template.
