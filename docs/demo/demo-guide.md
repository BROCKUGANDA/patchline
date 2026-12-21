# Demonstration guide

## Setup

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev:api     # API http://localhost:3001 (serves the web build if present)
npm run dev:web     # or the console dev server on :3100
```

Login: `admin@patchline.demo` / `patchline-demo` (also `reviewer@patchline.demo`, `field@patchline.demo`).

## The two-call water-point story

The seed creates a fictional asset **North Gate Community Hall Water Point** and
an incident with **two supporting reports** from independent callers. The second
report was linked by the correlation engine (same asset, same category,
matching location, within the window), not by word overlap, and both reports
remain visible on the incident.

### With a configured Twilio number

1. Dial the number. The agent greets and asks what you want to report.
2. Say: *"There's no water coming from the pump at the North Gate community hall."*
3. Answer its one or two clarifying questions; correct it deliberately once
   (*"actually it's the one by the main gate"*) and watch it update.
4. Agree to the summary, say yes to an SMS, and read the reference back.
5. Hang up. The console Overview updates live (Loom node, activity stream).
6. Call again with the same problem. The second report is attached to the same
   incident instead of creating a duplicate.

### Without Twilio (simulated, clearly labelled)

Go to **Call centre → Simulate a call**, enter one utterance per line and run it.
Each line is one caller turn through the same voice session, agent tools and
incident engine; the UI and the result say *simulated*. The default two-line
script ("no water at the North Gate community hall" → "Yes, please file it")
walks the whole cycle in the rule-based fallback and ends with a filed incident
reference. A configured `SUBQ_API_KEY` or `OPENAI_API_KEY` replaces the fallback
with a live LLM through the same pipeline.

### Hosted callback — PATCHLINE calls the judge (optional)

With Twilio fully configured and `API_BASE_URL` reachable over public HTTPS/WSS
(see the [Twilio setup steps](../../README.md#twilio-setup)), the system can place
the outbound call instead of asking the judge to dial in. The landing page shows a
**"Prefer we call you?"** form whenever outbound calling is configured. The same
trigger is available from a terminal:

```bash
curl -X POST "$API_BASE_URL/api/public/callback-request" \
  -H "Content-Type: application/json" \
  -d '{"phone":"+15551234567"}'
```

The number must be E.164; on a trial Twilio account it has to be a verified
destination. The endpoint is rate limited (3 / 10 min / IP), returns 503 when
Twilio is not configured, and 502 with a dial-in fallback message when Twilio
geo-permissions block the country — it never reports a fake call. When the judge
answers, the same Conversation Relay session, agent and incident engine run, and
the call streams into the Call centre live.

## Operator path

1. **Dispatch centre**: the proposal shows the proposed team with an explainable
   match score. Approve it. The demo adapter returns `DEMO-WO-…` and the UI
   labels it **SIMULATED EXTERNAL**.
2. **Incident detail**: attach field evidence, then as a reviewer add
   verification notes and **Verify resolved**. The status becomes
   *Verified Resolved*. Marking done without evidence is refused (409).
3. **Analytics** and **Integrations** show the resulting real figures and the
   true connection states.

## Reset

Settings → *Reset demonstration data* (admin) restores demo records only; real
records are untouched.
