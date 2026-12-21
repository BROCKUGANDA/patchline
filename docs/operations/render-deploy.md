# Render deployment — PATCHLINE

Live service: **https://patchline.aiazimara.com/** (custom domain, verified; Render default alias https://patchline-3i4e.onrender.com/) — `srv-dckp4pt6e07s73cvpong`, workspace "My Workspace", region Frankfurt, plan `2c-4g`.

`render.yaml` at the repo root is the Blueprint source of truth for this service. The existing service was originally created from the dashboard with `startCommand: bun start` (which fails — the repo is npm workspaces and has no root `start` script at the time) and no disk; it is now fixed in both the live service and `render.yaml`.

## Current service configuration

| Setting | Value |
|---|---|
| Repo / branch | `https://github.com/BROCKUGANDA/patchline` · `master` · auto-deploy on commit |
| Runtime | `node` (Node 22 per `engines`) |
| Build command | `npm ci && npm run build` (builds the static web export then typechecks the API) |
| Start command | `npm run start:api` → `tsx apps/api/src/server.ts` |
| Health check | `GET /healthz` (must return 200; also used by the server boot smoke) |
| Persistent disk | `patchline-data`, 5 GB, mounted at `/var/data` |
| Port / host | `PORT=3001`, `HOST=0.0.0.0` (Render routes 443 → 3001) |
| Static web | `apps/web/out` is served by the API process (same origin; no second service) |
| Database | Embedded PGlite at `/var/data/pglite` (`DATA_DIR=/var/data`); migrations run before listening and the demo organisation self-seeds on an empty database |

### Environment variables (set on the service)

| Key | Value / notes |
|---|---|
| `NODE_ENV` | set by Render (`production` → secure cookies, relay fails closed without Twilio auth) |
| `PORT`, `HOST` | `3001`, `0.0.0.0` |
| `DEMO_MODE` | `true` |
| `DATA_DIR` | `/var/data` |
| `PGLITE_DIR` | `/var/data/pglite` |
| `API_BASE_URL` | `https://patchline.aiazimara.com` (links + relay WSS URL; signature validation accepts this URL **and** the host actually presented) |
| `WEB_BASE_URL` | `https://patchline.aiazimara.com` |
| `CORS_ORIGINS` | `https://patchline.aiazimara.com,https://patchline-3i4e.onrender.com` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Twilio credentials (mark as secret; rotate in Render and Twilio together) |
| `TWILIO_PHONE_NUMBER`, `TWILIO_MESSAGING_NUMBER` | `+12674904795` |
| `SUBQ_API_KEY`, `SUBQ_MODEL` | `subq-savant-latest` — primary LLM provider (verified live) |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | optional fallback; the current OpenAI key returns 429 `insufficient_quota` so subq is primary and the scripted fallback is last |

Never commit secrets. `AUTO_SEED_DEMO=false` skips first-boot seeding if an empty database is wanted.

## Deploying

```bash
# 1. Validate the Blueprint against Render's schema
render blueprints validate render.yaml

# 2. Deploy the current branch (auto-deploy also runs on every push to master)
render deploys create srv-dckp4pt6e07s73cvpong --wait --confirm -o json

# 3. Check the live service
curl -fsS https://patchline.aiazimara.com/healthz
curl -fsS https://patchline.aiazimara.com/api/public/config
```

Apply service updates with the Render API or CLI rather than the dashboard when possible:

```bash
render services update srv-dckp4pt6e07s73cvpong \
  --build-command "npm ci && npm run build" \
  --start-command "npm run start:api" \
  --health-check-path "/healthz"
```

Do not put `maxShutdownDelaySeconds` on a service with a disk: the Blueprint validator rejects it ("max shutdown delay is not supported for services with a disk").

## Custom domain (patchline.aiazimara.com)

- Render custom domain: `patchline.aiazimara.com` — status **verified**, TLS issued by Render.
- Cloudflare DNS in zone `aiazimara.com`: `CNAME patchline → patchline-3i4e.onrender.com`, **proxied: false (DNS-only)** so Twilio webhooks, SSE and WSS reach Render directly and client IPs stay intact. Record id `de01281832c96351b30423ea234a6a79`.
- The onrender alias stays live; `twilioSignatureUrls()` accepts signatures computed against the configured URL or the request host, so both hostnames validate during/after cutover.
- Verified 21 Dec 2026: signed inbound webhook on `https://patchline.aiazimara.com/voice/inbound` → 200 TwiML with `wss://patchline.aiazimara.com/voice/relay?...`, forged relay token rejected `1008`, live model filed `PL-DEMO-2600001`.

## Twilio wiring (live)

| Twilio setting | Value |
|---|---|
| Voice webhook (POST) | `https://patchline.aiazimara.com/voice/inbound` |
| Status callback (POST) | `https://patchline.aiazimara.com/voice/status` |
| Messaging webhook (POST) | `https://patchline.aiazimara.com/webhooks/twilio/sms-inbound` |
| Number | `+12674904795` (also registered to the demo tenant by the seed) |

Account note (verified 2026-12-21): the account is Full with ~$25 balance; US/UG/GB geo permissions allow low-risk numbers. **+1 destinations are rejected with Twilio 21216** ("Account not allowed to call +1…") because the account was created outside the US/Canada on/after 8 Oct 2025 and has no approved **Primary Customer Profile** in Trust Hub. Inbound calls and calls to non-+1 permitted countries work. Upload a Business Primary Customer Profile in Trust Hub if +1 outbound is required.

## Persistence and backups

- Everything mutable lives on `/var/data`: `pglite/` (database) and `uploads/` (evidence files).
- A Render disk is attached to a single instance; do not scale the service to multiple instances without moving to Postgres + object storage (see `docs/operations/data-and-backups.md`).
- To back up, stop writes and snapshot the disk in Render, or export via the console CSV/API. Demo data can be restored with Settings → *Reset demonstration data* (`POST /api/demo/reset`, admin only) or by deleting `pglite/` on a fresh disk, which re-migrates and re-seeds on boot.

## Rollback

1. `render deploys list srv-dckp4pt6e07s73cvpong -o json` → pick the last live deploy.
2. `render deploys create srv-dckp4pt6e07s73cvpong --commit <sha> --wait --confirm -o json` (or revert the commit on `master`).
3. Configuration changes that affect the schema need the old build to tolerate the new database state; migrations are additive and tracked in `__patchline_migrations`.

## Notes for the demo video capture

The Playwright recorder (`scripts/demo-video/record_flows.mjs`) drives this deployment over HTTPS at 1920×1080 (default `DEMO_BASE=https://patchline.aiazimara.com`). It expects the demo tenant to be seeded, signs in as `admin@patchline.demo`, and runs approve → mark started → mark completed → attach field evidence → reviewer notes → verify, then resets the demo through the API. Production data was reset after the capture; the demo walkthrough itself remains in the video.

## Local check on this machine

PGlite in the checked-out `data/pglite` failed to initialise after a machine-level stale cache; either delete the ignored `data/pglite` directory or run with a fresh `PGLITE_DIR` (the server migrates and seeds automatically on boot):

```bash
PGLITE_DIR=C:/PATCHLNE/data/pglite-dev npm run start:api
```
