# Developer Onboarding (P13, T-114)

Get PATCHLINE running locally in minutes. Requires Node ≥ 22.6 and npm.

## One-command path
```bash
cp .env.example .env   # optional — sensible localhost defaults included
npm install
npm run db:migrate     # embedded PGlite by default (data/pglite), no Postgres needed
npm run db:seed        # demo org, assets, incident, teams, accounts
npm run dev:api        # API http://localhost:3001 (serves apps/web/out when built)
npm run dev:web        # console dev server http://localhost:3100 (second terminal)
```

Demo logins (password `patchline-demo`): `admin@patchline.demo`, `reviewer@patchline.demo`, `field@patchline.demo`.

## Architecture orientation (5 minutes)
- `apps/api` — Fastify server: REST, SSE, Twilio webhooks + Conversation Relay WSS.
- `apps/web` — Next.js static-export console + landing.
- `packages/` — contracts (Zod DTOs), database (Drizzle schema/migrations/PGlite-or-Postgres), incident-engine (correlation + lifecycle policy), agent (prompt/tools/orchestration), voice-engine (TwiML/relay/watchdog), integrations (model/SMS/work-order adapters), security (hashing, Twilio signatures, relay capability tokens, redaction, rate limiting), notifications, dispatch-engine.
- Start at `docs/architecture/architecture.md`, then `docs/product/PRD.md`.

## Coding standards / PR process
- TypeScript strict (`noUncheckedIndexedAccess`); run `npm run typecheck` and `npm test` before pushing (CI enforces both — see `.github/workflows/ci.yml`).
- Validate inputs with Zod at boundaries; constrain every query by tenant; never add an agent tool that can approve/verify (ADR-0002).
- Branch → PR → green CI → merge. Keep changes surgical; document limitations honestly (README “Known limitations”).
- Tests: unit in `tests/unit/`, integration (in-memory PGlite) in `tests/integration/`.

## Docker (optional)
```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d   # Postgres (+ optional Redis) for DATABASE_URL dev
```
