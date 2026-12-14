# PATCHLINE User Guide (P13, T-112)

## Reporting a fault by phone
1. Dial the PATCHLINE reporting number for your organisation.
2. Say what is wrong in your own words (e.g. “There’s no water coming from the pump at the North Gate community hall”).
3. Answer one or two clarifying questions; correct the agent if it misunderstands (“actually it’s the one by the main gate”).
4. Listen to the summary, say **yes** if you want SMS updates, and note your reference number.
5. You’ll get SMS updates as the incident moves (you can reply **STOP** anytime).

If someone already reported the same fault, your report joins their incident — you’ll still get a reference and updates.

## Console (operators)
- **Overview:** live Loom map/graph, counts and activity stream.
- **Incidents:** filter by status/category/search; open one for timeline, reports, evidence and verification.
- **Dispatch:** review proposed teams (explainable match score), **Approve** or **Reject**. Approving twice is impossible — the second operator sees a conflict.
- **Call centre:** live transcripts (phone numbers redacted) and agent tool activity; **Simulate a call** runs the real pipeline without a phone (clearly labelled simulated).
- **Assets:** register/import (CSV)/export infrastructure assets.
- **Analytics:** volumes, categories and resolution trends.
- **Integrations:** truthful connection states + “Check” probes for model, SMS and work-order providers.
- **Settings:** phone numbers, members/roles, tenant settings, demo reset (admin).

## Verifying resolution
A technician attaches field evidence; a reviewer/admin then records verification notes and **Verify resolved**. Without evidence the system refuses — this is by design.

## Troubleshooting
- *“This number is not configured”* → the dialled number isn’t registered to a tenant (admin: Settings → Phone numbers).
- *No SMS* → check consent (say yes on the call), check Integrations for the provider state, reply START to opt back in.
- *Work order shows DEMO-WO-…* → the demo adapter is in use; it is labelled SIMULATED EXTERNAL.

## Training / support (T-115)
First-line support uses this guide + `docs/demo/demo-guide.md` (demo script) + `docs/operations/runbook.md` (failure handling). Escalation: tenant admin → maintainer via the audit/incident context.
