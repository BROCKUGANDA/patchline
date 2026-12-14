# Usability Testing Protocol (T-014) & UAT Pack (T-080)

Run-ready kits. These require human participants — no results are claimed until sessions run.

## T-014 Moderated usability protocol (5+ users per persona)

**Personas (from PRD):** Resident/caller, Operator/dispatcher, Field technician, Reviewer, Tenant admin (minimum 5 each; recruit via pilot tenants).

### Caller-path tasks (phone or simulated voice)
1. Report a broken water point by speaking naturally (success: incident created, reference given).
2. Correct the agent mid-flow ("actually the other gate") (success: summary updates).
3. Decline SMS consent; then opt out with STOP if consented (success: suppression honoured).

### Operator-path tasks (console)
1. Triage a NEW incident to TRIAGING → approve a dispatch proposal (success: assignment visible).
2. Attach photo evidence (upload) (success: evidence listed).
3. Attempt verification without evidence (must be refused), then with evidence as reviewer (success).
4. Search "water" and interpret ranked results (success: correct top hit).

### Metrics & severity
- Task success, time-on-task, errors, SEQ (single-ease question 1–7) per task, SUS per persona.
- Severity: S1 breaks core flow, S2 friction with workaround, S3 cosmetic. Log to defects; fix S1 before launch (T-081 loop).

### Session script (30 min/persona)
Consent + recording note → warm-up → tasks with think-aloud → debrief ("hardest moment?", "trust in the summary?") → SUS.

## T-080 UAT pack (pilot tenants)
Scenarios U1–U6 map 1:1 to the tasks above plus: U5 MFA enrolment + backup-code login; U6 DSAR export + caller erasure (admin). Entry: staging URL + seeded pilot tenant + this pack. Exit: all S1/S2 defects fixed or waived by Product; sign-off recorded at gate G9 addendum.

## Browser/device matrix (T-079)
Automated: Playwright chromium + Pixel 7 (`npm run test:e2e`, green). Manual add-ons: Firefox/Safari/WebKit + iPhone viewport spot-checks on staging; record deviations in the defect log.
