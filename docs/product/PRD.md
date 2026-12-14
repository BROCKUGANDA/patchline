# PATCHLINE — Product Requirements Document (PRD)

**Status:** Baseline v1.0 — reconstructed from the implemented system for the E2E-Platform-ToDo program (P00, T-001–T-008).  
**Owner:** Product Manager  
**Source of truth in code:** `README.md`, `apps/`, `packages/`, `tests/`.

## 1. Purpose and problem

Community infrastructure faults (broken water points, dark streets, blocked drains) are often reported late, repeatedly, or not at all, and operators lack a single verified chain from first report → triage → dispatch → verified resolution. Software-only reporting excludes people without smartphones, data, or literacy.

PATCHLINE solves this with **voice-first reporting**: anyone can phone one number and describe a fault in plain language. A conversational agent captures it, a deterministic engine deduplicates and correlates reports into incidents, a human operator approves dispatch, field evidence is attached, and an incident is closed only after an authorised reviewer verifies it.

> One call. One connected response.

## 2. Target users (personas)

| Persona | Description | Primary needs |
|---|---|---|
| **Resident / caller** | Member of the public, may have only a basic phone | Report a fault by voice in plain language; get a reference; receive SMS status |
| **Operator / dispatcher** | Council or utility duty staff | Triage incidents, approve dispatch proposals, track assignments |
| **Field technician** | Crew member in the field | See assigned work orders, attach evidence of completed work |
| **Reviewer** | Senior operator / supervisor | Verify resolution against evidence; audit trail |
| **Tenant admin** | Organisation administrator | Manage team, numbers, assets, members and settings |

## 3. Goals and success metrics

| Goal | Metric | v1 target |
|---|---|---|
| Voice report captured without an app | Reports created via voice / simulated voice | Primary path; 100% of demo scenarios |
| Duplicates recognised, not double-dispatched | Linked reports vs new incidents | Correlation engine links same asset+category+proximity+time |
| No AI self-approval | Agent attempts to set APPROVED/VERIFIED/etc. | 0 allowed (enforced + tested) |
| Verified resolution | Resolved incidents with evidence + reviewer | 100% (server-enforced) |
| Honest integrations | Simulated/failed states labelled, never faked | 100% labelled (SMS, work orders, model fallback) |
| Tenant safety | Cross-tenant reads | 0 leaks (404 + tested) |

## 4. Scope

### In scope (v1 / MVP — implemented)
- Twilio inbound voice webhook with signature validation; Conversation Relay WebSocket (setup/prompt/interrupt/dtmf/error) with HMAC capability-token authorisation
- Voice agent with a controlled tool registry (no approval tool), streaming tokens, interruption handling, silence watchdog
- Deterministic correlation engine (asset, category, proximity, location, time) and role-gated incident lifecycle with immutable audit
- Dispatch proposal → human approval → work order (demo adapter or external REST adapter); concurrency-safe approval
- SMS consent/opt-out (STOP/START), idempotent notifications, status callbacks, bounded retries
- Multi-tenant isolation, RBAC (VIEWER < FIELD < OPERATOR < REVIEWER < ADMIN), hashed opaque sessions, scrypt passwords
- Web console: landing, overview/Loom, incidents, dispatch, calls, assets, analytics, integrations, settings; SSE live updates
- Simulated voice path through the identical pipeline, clearly labelled
- Hosted outbound callback trigger (API; rate-limited, honest 503/502 when not configured)

### Out of scope (v1)
- Audio recording/storage (disabled by design)
- Native mobile apps; MapLibre geo views (dependency present, Loom is primary)
- Redis/BullMQ clustering (in-process rate limiting/retries; interfaces isolated for later)
- Multi-region / Kubernetes deployment (compose + single-node Node process is the v1 topology)
- File/object-storage uploads, payments, SSO — not required by the hackathon brief
- GDPR self-service data export/deletion portal (retention + redaction implemented; formal DSAR flow is a post-launch item)

### Won't-hit in v1 (explicit)
- The AI agent setting APPROVED, REJECTED, VERIFIED_RESOLVED, CLOSED, REOPENED or ASSIGNED — prohibited by policy and tests.

## 5. Functional requirements (user stories, abridged)

1. As a **caller**, I phone the reporting number and describe a fault; the agent asks ≤2 clarifying questions, reads back a summary, and gives me a reference.
2. As a **caller**, if I report the same fault someone else already reported, my report is linked to the existing incident (not lost, not duplicated).
3. As a **caller**, I can opt in to SMS updates and opt out anytime with STOP.
4. As an **operator**, I see new incidents live, approve or reject dispatch proposals, and cannot double-approve (second approver gets 409).
5. As a **technician**, I attach field evidence to an assignment.
6. As a **reviewer**, I verify resolution only when evidence exists; without it the system refuses (409).
7. As an **admin**, I register phone numbers, assets and team members; data is isolated to my tenant.
8. As an **operator**, every transition is audit-logged (actor, from/to, reason).

Lifecycle: `NEW → TRIAGING → AWAITING_REVIEW → APPROVED → ASSIGNED → IN_PROGRESS → AWAITING_VERIFICATION → VERIFIED_RESOLVED → CLOSED`, plus `REOPENED`, `REJECTED`, `DUPLICATE_LINKED`.

## 6. Non-functional requirements (today's enforced targets)

| Area | Target |
|---|---|
| Security | Twilio signatures on webhooks; HMAC relay capability; httpOnly SameSite=Lax hashed sessions; scrypt; RBAC; tenant-scoped queries; append-only audit; secrets server-side only |
| Availability | Single long-lived Node process + PostgreSQL/PGlite; `/healthz`; labelled fallbacks so partial outage ≠ data loss |
| Performance | Stateless API; indexed tenant-scoped hot paths; SSE push (no polling); 1 MiB body limit |
| Rate limiting | Global 240/min/IP-equivalent + tenant-keyed voice limiter; callback 3/10 min/IP |
| Privacy | Phone numbers masked/redacted in transcripts; no audio stored |
| Testability | 49 automated tests (unit + integration) green; typecheck clean |

## 7. Competitive / reference notes (T-005)

Voice-first civic reporting overlaps with 311-style hotlines and utility fault lines. PATCHLINE's differentiator is the **closed verified loop by phone**: correlation of duplicate voice reports, human-gated dispatch, evidence-gated verification, and a 3D/2D "Repair Loom" operational view — with honest labelled fallbacks instead of simulated success.

## 8. Feasibility (T-006)

| Risk | Mitigation in place |
|---|---|
| Live Twilio relay protocol drift | Built to documented message shapes; capability-token auth tolerates missing WS signature header; **one real call must be field-tested before judging** (known limitation) |
| Model provider outage/quota | subq → OpenAI → rule-based fallback, labelled in Integrations |
| Trial-account geo/verified limits | Honest 503/502; dial-in fallback documented |
| Scale beyond one instance | Documented limits (in-process limiters/retries); Redis interfaces isolated |

## 9. MoSCoW / release plan (T-007)

- **Must:** voice report → correlation → incident lifecycle → human dispatch approval → evidence → verified resolution; tenant isolation; audit.
- **Should:** SMS status loop, hosted callback, asset/CSV import-export, analytics.
- **Could:** file evidence uploads, i18n voices, MapLibre views.
- **Won't (v1):** AI auto-approval, audio recording, native apps.

Release 1.0 = hackathon submission build (this repo). Post-launch: live Twilio field test, DSAR/export flows, Redis-backed limiters, CI-enforced coverage gates.

## 10. Sign-off (T-008)

Baseline approved by documenting the implemented system faithfully (implementation precedes paperwork in this program). Formal stakeholder signature is recorded in the E2E tracker gate G1 once the external reviewers sign; no requirement here contradicts the shipped code.
