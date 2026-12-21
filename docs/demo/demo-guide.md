# Demonstration guide

## Live submission (Render)

- **Open the product:** **https://patchline.aiazimara.com/** (landing, login, console on one HTTPS origin; https://patchline-3i4e.onrender.com/ is the Render alias).
- **Call the agent:** **+1 267 490 4795** (Twilio Conversation Relay with the live subq model).
- **Demo logins:** `admin@patchline.demo`, `reviewer@patchline.demo`, `field@patchline.demo` — password `patchline-demo`.
- **Video:** [`patchline-demo.mp4`](patchline-demo.mp4) (2:46) with thumbnail [`patchline-thumbnail.jpg`](patchline-thumbnail.jpg) (1280×720) — narrated walkthrough with a real production relay session and the flows below.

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

The production number is **+1 267 490 4795**. Dial it from a normal phone (inbound is unaffected by Twilio's +1 outbound rule below).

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
incident engine; the UI and the result say *simulated*. On the live deployment
the same subq model runs, so a single-line call ("There is no water coming from
the pump at the North Gate community hall") finds the water point, links the
related report, drafts the incident and asks for confirmation; add a second line
("Yes, please file it") to complete the filing. With no model key configured the
deterministic rule-based fallback walks the whole cycle and is labelled as such
in **Integrations**.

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

The number must be E.164 and allowed by the Twilio account. The endpoint is rate
limited (3 / 10 min / IP), returns 503 when Twilio is not configured, and 502
with the real Twilio reason when a call is blocked — it never reports a fake
call. The dial row is created immediately, so `ringing`, `answered`, `no-answer`,
`busy` and `completed` status callbacks update the Call centre truthfully.

**Verified account behaviour (21 Dec 2026):** this Twilio account is Full
(not trial, ~$25 credit). Calling a verified Ugandan (`+256…`) number succeeds —
it rang and ended `NO_ANSWER` after ~56 s when unanswered. Calls to **+1
destinations** are blocked by Twilio error `21216`: accounts created outside the
US/Canada on/after 8 Oct 2025 need an approved **Business Primary Customer
Profile** in Trust Hub before dialling +1. Inbound calls to `+1 267 490 4795`
are unaffected.

## Operator path

1. **Dispatch centre**: the proposal shows the proposed team with an explainable
   match score. Approve it. The assignment is created and the demo adapter
   returns `DEMO-WO-…`, labelled **SIMULATED EXTERNAL**.
2. **Incident detail** (now *Assigned*): **Mark work started** → **Mark work
   completed** (*Awaiting verification*). In **Field evidence**, enter what the
   crew saw and press **Attach** (e.g. *"Pump pressure restored; caretaker
   confirmed water flowing."*). Only now can a reviewer add **Verification
   notes** and press **Verify resolved**. The status becomes *Verified Resolved*.
   Trying to verify without field evidence is refused with 409 ("No field
   evidence yet; verification requires completion evidence").
3. **Analytics** and **Integrations** show the resulting real figures and the
   true connection states. The console works on phones (bottom navigation with
   sign-out) and desktop.
4. **Settings → Reset demonstration data** (admin) restores the seeded demo
   world while leaving real (non-demo) records untouched. A fresh Render disk
   with `DEMO_MODE=true` migrates and seeds itself on first boot.

## Reset

Settings → *Reset demonstration data* (admin) restores demo records only; real
records (including actual call rows served by Twilio) are untouched.

## Recording the demo video

See [`scripts/demo-video/README.md`](../../scripts/demo-video/README.md). The
recorded walkthrough (`docs/demo/patchline-demo.mp4`) was produced against this
production deployment (canonical domain `patchline.aiazimara.com`; the
`patchline-3i4e.onrender.com` alias still works). The production demo state was
reset after capture. The only step left for submission is uploading the MP4 to
YouTube as a **Public** video with `patchline-thumbnail.jpg` and pasting that
link into the submission form and README.
