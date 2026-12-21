# Environments & Configuration (P03, T-027–T-034)

PATCHLINE v1 runs one codebase in three shapes; there is deliberately **no Kubernetes/Terraform** in v1 (single-node hackathon topology — see PRD out-of-scope). The same images/promotion path serve every environment.

| Environment | Shape | Data |
|---|---|---|
| **Local dev** | `npm run dev:api` (:3001) + `npm run dev:web` (:3100), or API serving `apps/web/out` | Embedded PGlite `data/pglite` (zero-install) or Compose Postgres |
| **Staging** (judge/demo) | `docker-compose.prod.yml` on a host with public HTTPS/WSS (`API_BASE_URL`), or the Render service | Postgres volume `pgdata`; Render uses PGlite on the `/var/data` disk |
| **Production** | Same compose behind TLS termination (reverse proxy / cloud LB); `NODE_ENV=production`, `DEMO_MODE=false` | Managed Postgres recommended; scheduled encrypted backups |
| **Hackathon live deployment** | Render web service `patchline` (`srv-dckp4pt6e07s73cvpong`) — https://patchline.aiazimara.com (alias https://patchline-3i4e.onrender.com), `render.yaml`, Node runtime, `npm ci && npm run build` → `npm run start:api`, `/healthz`, persistent disk `/var/data` (`DATA_DIR`) | Embedded PGlite `{DATA_DIR}/pglite`, migrations + demo self-seed on first boot; evidence uploads under `{DATA_DIR}/uploads` — details in `docs/operations/render-deploy.md` |

## Infrastructure as code / containers (T-027/T-028)
- `infrastructure/docker/docker-compose.yml` — local Postgres (+ optional Redis).
- `infrastructure/docker/docker-compose.prod.yml` — postgres + api + web (nginx static), healthchecks, restart policies.
- `infrastructure/docker/Dockerfile.api` — node:22-alpine, non-root `patchline` user, `/healthz` HEALTHCHECK, runs `tsx apps/api/src/server.ts`.
- `infrastructure/docker/Dockerfile.web` — builds the Next static export, serves via nginx:alpine.
- `infrastructure/docker/.dockerignore` — excludes node_modules/build artefacts/secrets from context.
- `render.yaml` — Render Blueprint for the live single-service deployment (API + SSE + Conversation Relay WSS + exported web; 5 GB disk at `/var/data`; health check `/healthz`; secrets `sync: false`).

No Terraform/Kubernetes (T-027/T-029 Partial): reproducibility is via Dockerfiles + Compose; cluster orchestration is a post-launch decision once multi-instance scaling (Redis limiters) lands.

## Secrets (T-030/T-106)
- Secrets come only from environment variables (`.env` locally — gitignored; Render dashboard/API env vars in the live deployment). Never committed; the web build needs no API URL in the single-service deployment (same-origin), so no config or secret is baked into the bundle. Twilio/subq keys are stored only on Render (`sync: false` in `render.yaml`).
- Rotation: rotate Twilio auth token / OpenAI / subq keys in the provider console, update env, restart the API (documented in the runbook). No automated Vault rotation in v1 (documented gap).

## Artifact registry / dependency mirroring (T-031)
Not stood up in v1 (Deferred): builds use the public npm registry + Docker Hub base images pinned by major version (`node:22-alpine`, `postgres:16-alpine`). CI caches layers instead. A private registry/mirror is a post-launch hardening item.

## Configuration management (T-032)
Single precedence: host env > `.env` > code defaults (`apps/api/src/config.ts`, `.env.example` annotated). Per-environment promotion = change the env file/vars, restart. Validate with `GET /healthz` + Integrations screen.

## Developer onboarding (T-033)
See `docs/operations/developer-onboarding.md` (one-command path: install → migrate → seed → dev).

## Readiness (T-034)
Gate G4 is **Pass for the hackathon deployment**: live Render service verified (HTTPS, `/healthz`, persistent disk, seeded demo, signed Twilio webhook + live-model relay protocol, browser walkthroughs); Docker Compose remains the portable path for other hosts. Caveats: +1 outbound awaits an approved Primary Customer Profile, a human-answered PSTN call still needs an ear-to-ear test, and the demo video awaits YouTube upload.
