# ADR-0005 — Static-export web + long-lived API process

- **Status:** Accepted (as built)
- **Context:** Twilio needs a stable HTTPS webhook endpoint and a long-lived WSS relay; the console is operator UI, not public traffic.

## Decision
Next.js static export (`apps/web/out`, optionally served by the API via `@fastify/static`) talks REST+SSE to a long-lived Fastify process (`npm run start:api`). Voice is deployable independently of the UI.

## Consequences
Simple hosting (any static host + one Node process). No SSR/API-route coupling. Scaling requires the documented Redis/limiter work.
