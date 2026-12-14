# P01 — Product & UX Design

**Goal:** Turn requirements into a validated, testable design: flows, wireframes, high-fidelity UI and a reusable design system.

**Exit gate:** G2 — Design baseline approved (UX/UI sign-off)

**Tasks:** 8 (1 critical) · **Est. effort:** 28 person-days

## Checklist

- [x] **T-009 — Create user personas and journey maps** — Done — personas in docs/ux/personas-and-flows.md
  `UX Designer` · High · 3d · depends on T-008  
  Define 3-5 personas based on stakeholder research; map end-to-end journeys including emotional highs/lows and channel touchpoints.
- [x] **T-010 — Map core user flows and information architecture** — Done — flows + IA/sitemap
  `UX Designer` · High · 3d · depends on T-009  
  Diagram the happy paths and error paths for every core scenario; define navigation structure, sitemap and screen inventory.
- [x] **T-011 — Produce wireframes for all key screens** — Done — wireframe intent realised in shipped console
  `UX Designer` · High · 5d · depends on T-010  
  Low-fidelity wireframes for each screen in the inventory, covering desktop and mobile breakpoints, empty states and error states.
- [x] **T-012 — Build high-fidelity mockups for key screens** — Done — hi-fi Next.js console (THE SIGNAL FABRIC)
  `UI Designer` · High · 5d · depends on T-011  
  Pixel-accurate mockups applying brand identity; include light/dark variants if required and final copy for key screens.
- [x] **T-013 — Define the design system** — Done — design system tokens/type/icons/motion documented
  `UI Designer` · High · 4d · depends on T-012  
  Document tokens (colors, typography, spacing), component library specs, and accessibility rules so frontend builds UI consistently.
- [ ] **T-014 — Prototype and run usability testing** — Deferred — protocol ready (docs/qa/usability-and-uat-kit.md); needs 5+ participants per persona — human-gated, not yet run
  `UX Designer` · Medium · 4d · depends on T-012  
  Assemble a clickable prototype; test with 5+ representative users per persona; log findings and prioritize design fixes.
- [x] **T-015 — Draft the API contract from user flows** — Done — docs/api/openapi.yaml + packages/contracts
  `Solution Architect` · High · 3d · depends on T-010  
  Together with backend leads, translate user flows into first-draft API endpoints and payloads that become the OpenAPI skeleton.
- [x] **T-016 — UX/UI design sign-off** — Done — design baseline = shipped console (gate G2)
  `Product Manager` · Critical · 1d · depends on T-013, T-014  
  Walk stakeholders through flows, mockups and prototype feedback results; collect formal approval and freeze the design baseline.

## Gate review record

- Reviewer(s): Product Manager (baseline owner)
- Decision: [x] Conditional pass
- Conditions / notes: Design baseline = shipped console. Condition: moderated usability study (T-014) scheduled post-hackathon.
