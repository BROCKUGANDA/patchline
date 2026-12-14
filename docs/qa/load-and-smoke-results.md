# Load & Smoke Results (T-077, T-094, T-101)

Executed 2026-12-14 via `npx tsx scripts/run-smoke-load.ts` (real API over HTTP, in-memory PGlite, single host).

## Smoke (scripts/smoke.mjs) — 6/6 PASS
- `GET /healthz` → 200 with DB mode/timestamp
- Register → session cookie issued
- `GET /api/auth/me` → identity matches
- Create asset + incident → search finds it
- Verify without evidence → **409** (gate enforced)
- `GET /api/integrations` → truthful states

## Load (scripts/load-test.mjs) — OK
8 workers × 25 iterations (400 requests: `/healthz` + authenticated `/api/overview`) in 1.2s ≈ **330 req/s**:

| Endpoint | p50 | p95 | p99 | max |
|---|---|---|---|---|
| `/healthz` | 11.9ms | 61.3ms | 71.5ms | 83.8ms |
| `/api/overview` | 15.3ms | 70.6ms | 88.6ms | 95.7ms |

- **0 errors.** 169 × HTTP 429 = the global rate limiter (240/min) correctly shedding excess — expected behaviour, not failures.
- Caveat: in-memory DB on one host; production numbers need the staging host + k6 (script-ready). Latency headroom vs a 2s p95 budget is ~28× locally.

## Synthetic monitoring (T-101)
`scripts/smoke.mjs` doubles as the synthetic: schedule it externally (cron/CI) against staging/production every 5 min. Multi-region synthetics remain a hosting choice (see observability stack).
