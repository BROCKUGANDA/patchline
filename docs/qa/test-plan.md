# Master Test Plan (P08, T-074–T-082) — updated for the Render deployment

## Strategy & environments
- **Unit** (`tests/unit/`, 7 files): lifecycle policy, correlation, voice/TwiML/security, relay capability tokens, tool-argument hardening, rate limiting, redaction, rule-based dialogue manager and streaming agent.
- **Integration** (`tests/integration/api.test.ts`): real Fastify app + in-memory PGlite via `app.inject` — auth, tenant isolation (incl. cross-tenant 404), simulated single- and multi-turn voice pipeline (filed report + reference + linked existing incident), evidence-before-verification (409), double-approval (409), webhook signature rejection (403), callback honesty (400/503, never fake success), public-config secret scan.
- **Web** (`npm run test:web`, 3 files / 9 tests): `api()` client error handling + beaconing, i18n dictionary parity, login form labels/demo quick-fill/password-reset flow.
- **Build gates:** `npm run typecheck` (API+shared+web), `npm run build:api`, `npm run build:web` (static export, 14 routes incl. icon), `render blueprints validate render.yaml`.
- **CI:** `.github/workflows/ci.yml` runs typecheck, tests, builds, `npm audit --audit-level=high`, villa-check and Docker builds on every PR/push to master; Render auto-deploys `master`.
- **Manual / live checks:** Playwright desktop (1920×1080) and mobile (390×844) walkthroughs against production, plus the scripted demo capture (`scripts/demo-video/record_flows.mjs`).

Entry criteria: clean typecheck. Exit criteria: 82/82 backend tests + 9/9 web tests green, builds green, audit clean at high+, villa-check green (129 tasks), Blueprint valid.

## Coverage (T-054/T-066/T-084)
Backend: 82 hermetic tests (unit + integration incl. host-aware Twilio signature URLs). Web: 9 component/unit tests (no % gate yet — honest gap). The remaining UI is verified through live browser walks (desktop + mobile) and the recorded production flows; no coverage percentage is claimed.

## Live verification (21–22 Dec 2026, https://patchline.aiazimara.com — later probe)
- Custom domain `patchline.aiazimara.com` verified by Render (DNS-only CNAME via Cloudflare); signed Twilio inbound webhook on the custom host → 200 Conversation Relay TwiML with `wss://patchline.aiazimara.com/voice/relay?...`; forged relay token rejected `1008`; live model filed `PL-DEMO-2600001`. Onrender alias still healthy. Earlier probe on the default host gave the same result.
- Production relay session with live subq model: two caller turns file `PL-DEMO-2600001` with tools `find_assets`, `find_similar_incidents`, `create_incident_draft`, `submit_report`; transcript visible in Call centre.
- Outbound hosted callback to verified `+256…` number: call created, rang, ended `NO_ANSWER` (~56 s). +1 destinations return Twilio `21216` (Primary Customer Profile requirement for accounts created outside US/Canada after 8 Oct 2025) — documented, not worked around.
- Browser flow against production: admin login → dispatch approve → mark started → mark completed → attach field evidence → reviewer notes → Verify resolved (`VERIFIED_RESOLVED`); verify without evidence returns 409; demo data reset afterwards.
- Visual verification: landing, login, command centre (3D Loom auto-mount + 2D fallback), call centre, incidents, incident detail (stepper), dispatch, analytics, integrations, settings at 1440×900 and mobile 390×844 (bottom nav with sign-out).

## Performance / load (T-077) — not run
No k6/load test yet; staging host is now available so this can be scheduled. Observed only: production landing/console load ~1–3 s (Render Frankfurt), a two-turn live relay conversation (subq `savant-latest` reasoning model + 4 tool calls) completed in ~21 s wall including deliberate 2.5 s setup wait.

## Security testing (T-078)
Unit/integration coverage of signature validation, capability tokens, RBAC, tenant isolation, prompt-injection-resistant tool handling; `npm audit --audit-level=high` clean (4 moderate findings, all in the dev-only drizzle-kit/esbuild chain; GitHub shows 1 moderate Dependabot alert). Automated SAST/DAST and independent pen test remain post-launch items.

## Compatibility (T-079)
Chromium desktop 1920×1080 / 1440×900 and mobile 390×844 verified. Other browsers/devices not lab-tested; 2D SVG Loom covers no-WebGL environments and an error boundary catches WebGL failures.

## UAT / defects (T-080–T-082)
Demo-guide script is the UAT seed. Defects found and fixed in this pass: broken Render start command (`bun start`), ephemeral DB (added disk + boot migrate/seed), same-origin API default for the exported web, WebGL Loom blank first paint (post-paint mount + boundary), relay frame race behind setup (serialised), outbound rows missing until TwiML fetch (created at dial), verification-without-evidence UX gap documented in the guide (attach evidence first).

## Release-candidate verdict (T-082)
**GO for the hackathon submission** with two honest caveats: (1) the demo MP4 still needs to be uploaded to YouTube as a Public video and its URL added to the submission; (2) a human-answered inbound PSTN call (Twilio STT/TTS audio) has not been observed by a human in this environment — dial +1 267 490 4795 to confirm the ear-to-ear experience. +1 outbound is blocked by Twilio's PCP rule until a Primary Customer Profile is approved.
