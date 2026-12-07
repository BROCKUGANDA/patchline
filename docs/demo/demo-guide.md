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

Go to **Call centre → Simulate a call**, enter an utterance and run it. It goes
through the same voice session, agent tools and incident engine; the UI and the
result say *simulated*.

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
