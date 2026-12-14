# Release Engineering, Rollback & Feature Flags (P09, T-083–T-089)

## Pipeline (T-083/T-084/T-085)
`.github/workflows/ci.yml` on push/PR to `master`:
1. `npm ci` (npm cache), 2. `npm run typecheck`, 3. `npm test`, 4. `npm run build:api`, 5. `npm run build:web`, 6. `npm run villa:check`, 7. `npm audit --audit-level=high` (quality gate), then Docker image builds (`Dockerfile.api`, `Dockerfile.web`).

Deployment: merge to `master` → rebuild images → `docker compose -f infrastructure/docker/docker-compose.prod.yml up -d --build` on the host (staging), promoting the same artifacts to production after smoke tests. Manual approval gates production promotion (host-side step; no auto-prod in v1).

## Migrations in pipeline (T-086)
Run `npm run db:migrate` as a deploy step before starting the new API (idempotent migrator; safe to re-run). Pre-flight: `GET /healthz` on the old version + a `pg_dump` backup. Rollback of a migration = restore backup (migrations are forward-only in v1 — state this plainly to operators).

## Feature flags / kill switches (T-087) — env-level
No flag service in v1. Kill switches are configuration: `DEMO_MODE=false` disables demo/dev endpoints; unset a provider key to fall back (labelled); deactivate a phone number in Settings to stop tenant routing. Progressive rollout = restart one host/container at a time (single-host v1).

## Versioning & changelog (T-088)
Semantic versioning (`package.json` → `0.1.0`; tag releases `vX.Y.Z`). Changelog maintained in `CHANGELOG.md` from merged PRs.

## Rollback runbook (T-088)
1. Stop the new API (`docker compose … stop api`), redeploy the previous image tag.
2. If migrations changed data incompatibly: restore the pre-deploy `pg_dump` (`docs/operations/data-and-backups.md`).
3. Start API, verify `GET /healthz`, run smoke (login, incident list, simulated call).
4. Announce rollback in the incident channel; file a defect with logs.

## End-to-end verification (T-089)
Pipeline evidence = green CI run on the release commit (typecheck/tests/builds/audit/villa-check/Docker). Gate G10 recorded on that evidence.
