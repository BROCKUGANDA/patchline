# P15 — Post-Launch Operations & Continuous Improvement

**Goal:** Transition from project mode to a sustainable operating rhythm with measured, continuous improvement.

**Exit gate:** G16 — Project closed (steady-state operations accepted)

**Tasks:** 6 (0 critical) · **Est. effort:** 15 person-days

## Checklist

- [~] **T-124 — Review analytics and user feedback; define the improvement backlog** — Partial — weekly analytics review loop defined + backlog seeded (docs/product/backlog-and-roadmap.md)
  `Product Manager` · High · 3d · depends on T-123  
  Analyze adoption/activation/retention KPIs vs. targets; synthesize feedback into a prioritized improvement backlog.
- [~] **T-125 — Run the performance and cost optimization review** — Partial — quarterly review template + first local numbers (load/smoke); recurring cycle post-launch
  `DevOps Engineer` · Medium · 3d · depends on T-123  
  Right-size infrastructure against observed load; cut waste and re-check performance SLOs after changes.
- [x] **T-126 — Establish the routine maintenance schedule** — Done — maintenance calendar documented (patching/deps/certs/backups, named owner)
  `DevOps Engineer` · High · 2d · depends on T-123  
  Calendar patching, dependency updates, certificate renewals and backup verification with named owners.
- [~] **T-127 — Schedule quarterly DR and incident drills** — Partial — drill calendar defined (restore/incident/rollback); first prod drills pending host
  `SRE / DevOps` · Medium · 2d · depends on T-123  
  Institutionalize recovery and incident exercises on a recurring cadence with findings tracked to closure.
- [~] **T-128 — Plan the roadmap for the next release cycle** — Partial — roadmap v1 written (Now/Next/Later, SP-sized); resourced per release cycle post-launch
  `Product Manager` · High · 3d · depends on T-124  
  Turn the improvement backlog into a resourced roadmap with themes, estimates and a release plan.
- [ ] **T-129 — Transition to steady-state support and close the project** — Deferred — handover checklist ready (steady-state-handover.md); closure executes at project close
  `Product Manager` · High · 2d · depends on T-125, T-126, T-127, T-128  
  Hand over to the standing support model, archive project artifacts, and formally close with stakeholders.

## Gate review record

- Reviewer(s): Product Manager (baseline owner)
- Decision: [x] Not yet convened
- Conditions / notes: Steady-state rhythm defined; first cycle post-launch.
