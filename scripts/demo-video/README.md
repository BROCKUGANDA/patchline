# PATCHLINE demo video pipeline

Output: [`docs/demo/patchline-demo.mp4`](../../docs/demo/patchline-demo.mp4) — **2:46**, 1920×1080, 30 fps, H.264 High + AAC stereo, ~22 MiB. Thumbnail: [`docs/demo/patchline-thumbnail.jpg`](../../docs/demo/patchline-thumbnail.jpg) (+ `.png`), 1280×720. Narration is continuous over real product screens; the video is under the hackathon's 3-minute limit.

## What made the video

| Tool | Role | Source |
|---|---|---|
| **Gemini TTS** (`gemini-3.8-flash-tts`, voice `Kore`, 24 kHz) | Scene-by-scene narration (9 scenes, 155 s of speech) | [`tts.py`](tts.py), script in [`narration.json`](narration.json) |
| **Playwright** (Chromium, 1920×1080 video capture, visible cursor halo) | Real flows on https://patchline.aiazimara.com: landing + callback form, login → command centre, real live transcript → simulated call, incidents → detail, dispatch approval → evidence → verification, analytics → integrations | [`record_flows.mjs`](record_flows.mjs) |
| **HyperFrames** (`hyperframes@0.10.59`, GSAP timelines rendered HTML→MP4) | Branded intro, the animated **real Conversation Relay session** replay (from production call `CA_live_mxxry1v99255572f`), and the outro | [`cards/`](cards/) — `npx hyperframes render` output `.tmp/video/cards.mp4` |
| **FFmpeg** | Per-scene trim/speed, fades, frame-size normalisation, WAV narration alignment, H.264 CRF 16 encode, AAC mux, faststart | [`assemble.py`](assemble.py) |
| **Playwright + HTML** | 1280×720 YouTube thumbnail (`thumbnail.html`, Outfit/Inter/IBM Plex Mono from Google Fonts, rendered at 2× then downsampled) | [`thumbnail.html`](thumbnail.html), [`make_thumbnail.mjs`](make_thumbnail.mjs) |

## Reproduce

Prerequisites: `ffmpeg`/`ffprobe`, `node` ≥ 22 with Playwright Chromium (`npx playwright install chromium`), `GEMINI_API_KEY` in the environment (the app's `SUBQ_API_KEY` is what powers the live agent; Gemini is only used for narration).

```bash
# 1. Narration (resumable, rate-limit-aware: flash TTS allows ~3 requests/min)
python scripts/demo-video/tts.py .tmp/video/audio

# 2. HyperFrames cards (intro, real-call replay, outro) — 54.6 s with 54.6 s total
cd scripts/demo-video/cards && npx --yes hyperframes@0.10.59 render --quality looks -o ../../../.tmp/video/cards.mp4

# 3. Production flow recordings (1920×1080 WebM per scene)
cd ../../..
node scripts/demo-video/record_flows.mjs .tmp/video/screen

# 4. Assemble: trims dead page-load time, aligns narration, encodes final MP4
python scripts/demo-video/assemble.py --out docs/demo/patchline-demo.mp4

# 5. Thumbnail (1280x720 JPG + PNG)
node scripts/demo-video/make_thumbnail.mjs docs/demo
```

`record_flows.mjs` accepts `DEMO_BASE` (default `https://patchline.aiazimara.com`) and an optional list of scene ids (`calls dispatch incident …`). The dispatch scene leaves production data verified; use `POST /api/demo/reset` (admin cookie) before re-recording or judging. `assemble.py` accepts `DEMO_SCENE_JSON` overrides per scene (`trim`, `speed`, `dur`) if a live LLM reply is slower on the day.

## Story / shot list

| # | Scene | Time | Narration |
|---|---|------|-----------|
| 1 | HyperFrames **intro** | 0:00–0:12 | Every broken connection leaves a signal… PATCHLINE turns that call into action. |
| 2 | HyperFrames **real relay session** (production capture) | 0:12–0:38 | Real Conversation Relay session; problem → asset match → linked report → draft → explicit confirmation → filed `PL-DEMO-2600001`, no duplicate |
| 3 | Landing + callback form (**Playwright**) | 0:38–0:57 | Voice-first reporting line; dial +1 267 490 4795 or request a callback |
| 4 | Login → Command centre (**Playwright**) | 0:57–1:16 | Sign in; live operational picture; 3D Repair Loom; real-time stream |
| 5 | Call centre (**Playwright**) | 1:16–1:35 | Full transcript + tool calls; real live call; simulated call drafting before filing |
| 6 | Incidents → detail (**Playwright**) | 1:35–1:53 | Reports preserved; deterministic correlation; audit trail; human-only approval/verification |
| 7 | Dispatch → approve → mark started/completed → field evidence → **Verify resolved** (**Playwright**) | 1:53–2:11 | Human approves work order; evidence required before verification; role-gated audit |
| 8 | Analytics + Integrations (**Playwright**) | 2:11–2:30 | Measured-only rates; sparse data labelled insufficient; Twilio voice / subq live / PGlite sandbox / demo work-order adapter |
| 9 | HyperFrames **outro** | 2:30–2:46 | Call +1 267 490 4795 or callback; AI drafts, people approve, evidence verifies; Hackathon Track 1 |

The real-call replay is faithful to the stored call detail `CA_live_mxxry1v99255572f` (tools: `find_assets`, `find_similar_incidents`, `create_incident_draft`, `submit_report`).

## Publishing checklist

1. Upload `docs/demo/patchline-demo.mp4` to YouTube as **Public** (title e.g. "PATCHLINE — one call, one connected repair | Twilio Voice AI Hackathon Track 1") with thumbnail `docs/demo/patchline-thumbnail.jpg`, and add the repo and https://patchline.aiazimara.com/ to the description.
2. Paste the YouTube URL into the hackathon submission and the README "Live submission" table.
3. Optional: enable YouTube auto-captions; narration is in English with clear product terms.
