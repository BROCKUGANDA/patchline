# PATCHLINE — Personas, Flows & UX Baseline (P01)

Retrospective UX baseline (T-009–T-016) documenting the shipped design. The implemented design system (“THE SIGNAL FABRIC”) lives in `apps/web/`; this note records intent, flows and accessibility rules so future changes stay consistent.

## Personas (T-009)
See PRD §2. Key voices: resident/caller (basic phone, low digital literacy), operator/dispatcher, field technician, reviewer, tenant admin.

## Core flows & IA (T-010)

**Caller flow (phone):** dial → greeting → describe fault → clarifying questions → summary read-back → SMS consent → reference number → hang up. Second caller with same fault → linked to same incident.

**Operator flow (console):** Overview/Loom alerts → Incidents → detail/timeline → Dispatch proposals → approve (concurrency-safe) → Assignments → evidence → verification.

**IA / sitemap:** Landing `/` → Console `/console` (Overview, Incidents, Incident detail, Dispatch, Calls/Call centre, Assets, Analytics, Integrations, Settings). Auth: login/register.

Error paths are designed, not incidental: unknown dialled number → polite “not configured” TwiML; invalid signature → 403; double approval → 409; verify without evidence → 409; unconfigured integrations → labelled DISABLED/FAILED states.

## Wireframes → Hi-fi (T-011/T-012)
The shipped Next.js console is the high-fidelity result of the wireframe stage: layout, states (loading/empty/error), and copy were iterated directly in code. Dark industrial surfaces; Signal Lime `#C7F36B` live actions; Electric Teal `#58D8CA` progressing; Amber attention; Incident Coral danger. Space Grotesk display, Inter UI, IBM Plex Mono identifiers.

## Design system (T-013)
- **Tokens:** colours above; never colour-only signalling — every badge carries text.
- **Type:** Space Grotesk / Inter / IBM Plex Mono.
- **Icons:** bespoke SVG family (water, power, light, road, building, report, team, route, verify, loom, brand).
- **Motion:** respects `prefers-reduced-motion`; haptics opt-in only where `navigator.vibrate` exists.
- **3D:** Repair Loom (R3F) with an identical accessible 2D SVG fallback when WebGL is unavailable.

## Accessibility (part of T-063, recorded here for P01)
Keyboard-operable controls, labelled inputs, text badges (not colour-only), reduced-motion support, 2D fallback for the 3D view. Formal WCAG audit is scheduled in P08 (T-079).

## Usability testing (T-014) — planned, not yet run
No moderated usability study has been executed (no 5-user-per-persona sessions on record). Scheduled post-hackathon with the demo script tasks. This baseline does **not** claim T-014 done; the tracker records it as Deferred with rationale.

## API contract draft (T-015)
The REST surface is defined by the route handlers + `packages/contracts` Zod DTOs. A formal OpenAPI spec is delivered in P07 (T-021/T-070/T-111) as `docs/api/openapi.yaml`.

## Sign-off (T-016)
Design baseline = shipped console. Formal UX sign-off is recorded at gate G2 in the tracker once reviewed; deviations (no on-screen callback button; simulator is the in-console voice path) are documented in the demo guide.
