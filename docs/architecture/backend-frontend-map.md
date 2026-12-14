# Backend & Frontend Capability Map (P05/P06 evidence)

Maps E2E tasks to shipped code. “Done” means implemented + exercised by tests/build; gaps are stated, not hidden.

## Backend (P05)
| Task | Evidence | State |
|---|---|---|
| T-042 Scaffold/standards | npm-workspaces monorepo, strict TS, `server.ts` composition, Vitest | Done |
| T-043 Auth service | `routes/auth.ts`: register/login/logout/me; opaque hashed sessions, scrypt, expiry; tested | Done (MFA hook: **not implemented** — documented gap) |
| T-044 Users/RBAC | `auth.ts` ROLE_RANK VIEWER<FIELD<OPERATOR<REVIEWER<ADMIN; members/role PATCH; tenant audit | Done |
| T-045 Core modules | incidents/assets/teams/dispatch/calls/overview routes + services; lifecycle/correlation engines | Done |
| T-046 File upload/object storage | Evidence is text (`incident_evidence.content/url`); no upload endpoint | **Deferred** (out of v1 scope) |
| T-047 Notifications | `services/notifications.ts`: SMS consent, templates via bodies, provider abstraction, bounded retries, STOP/START | Done |
| T-048 Search | Asset `q` LIKE search (name/code/location); incident filters | Partial (DB LIKE; no full-text/engine) |
| T-049 Background jobs | In-process retry loops for notifications; no queue worker | Partial (Redis/BullMQ documented future) |
| T-050 Caching | None (DB-backed reads; SSE push) | Deferred (no Redis in v1 runtime) |
| T-051 Validation/errors | Zod schemas (`packages/contracts`), central error handler (`server.ts`), `{error,code}` envelope | Done |
| T-052 Rate limiting | `@fastify/rate-limit` 240/min + tenant `WindowRateLimiter` + callback 3/10min/IP; tested | Done |
| T-053 Audit/logs | Append-only `audit_events` + Fastify structured logs; `/api/audit` reviewer+ | Done |
| T-054 Unit tests | 37 unit + 12 integration tests; hermetic PGlite | Done (coverage % gate in CI — see P09) |
| T-055 Review/merge | Trunk-based `master`, reviewed PRs + CI gate | Done |

## Frontend (P06)
| Task | Evidence | State |
|---|---|---|
| T-056 Scaffold | Next.js 16 static export, App Router, API client in `apps/web/lib` | Done |
| T-057 Component library | Bespoke console components + SVG icon family; no Storybook | Partial (library shipped; Storybook/visual regression deferred) |
| T-058 Auth flows | login/register screens wired to auth API incl. error states; no password-reset/MFA UI | Partial |
| T-059 Main pages | Landing + console (overview, incidents/detail, dispatch, calls, assets, analytics, integrations, settings) | Done |
| T-060 API client | Typed `api()` helper consuming `/api/*` contracts; error handling aligned | Done |
| T-061 Forms/validation | Controlled forms mirroring backend Zod rules; accessible errors | Done |
| T-062 Responsive | Responsive console layout shipped | Done |
| T-063 Accessibility | Text badges, labels, reduced-motion, 2D Loom fallback | Partial (formal WCAG audit in P08) |
| T-064 i18n | Voice language configurable (`VOICE_LANGUAGE`); UI copy English-only | Partial |
| T-065 Error tracking/analytics | `/api/analytics` product analytics; no Sentry/PostHog | Partial |
| T-066 Frontend tests | Backend vitest only; no component test suite | **Backlog** (honest gap) |
| T-067 Review/UI acceptance | Build passes; demo-guide walkthrough | Done (formal sign-off at G7) |
