"""Assemble the PATCHLINE demo video.

Inputs (all produced by the sibling scripts):
  cards.mp4      HyperFrames intro / real-call replay / outro cards (54.6 s)
  screen/*.webm  Playwright recordings of the deployed product flows
  audio/*.wav    Gemini TTS narration per scene

Output: 1920x1080 H.264 + AAC MP4 under 3 minutes, narration aligned per scene.
Usage: python scripts/demo-video/assemble.py [--out docs/demo/patchline-demo.mp4]
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / ".tmp" / "video"
CARDS = WORK / "cards.mp4"
SCREEN = WORK / "screen"
AUDIO = WORK / "audio"
BUILD = WORK / "build"

# Card segments inside cards.mp4 (see .tmp/video/hf-cards/index.html):
#   intro 0.0-11.9, call replay 11.9-38.3, outro 38.3-54.6
CARD_RANGES = {"intro": (0.0, 11.9), "call": (11.9, 26.4), "outro": (38.3, 16.3)}

# Story order: title -> real call proof inside the first 15 s -> concept -> console flows -> outro.
# trim = seconds skipped at the head of a screen recording (page load / dead air).
SCENES = [
    {"id": "intro", "kind": "card", "lead": 0.35},
    {"id": "call", "kind": "card", "lead": 0.45},
    {"id": "concept", "kind": "screen", "lead": 0.35, "trim": 5.8},
    {"id": "console", "kind": "screen", "lead": 0.40, "trim": 8.0},
    {"id": "calls", "kind": "screen", "lead": 0.35, "trim": 5.2, "dur": 19.5},
    {"id": "incident", "kind": "screen", "lead": 0.35, "trim": 7.4, "dur": 17.5},
    {"id": "dispatch", "kind": "screen", "lead": 0.35, "trim": 4.0, "speed": 1.25, "dur": 18.4},
    {"id": "analytics", "kind": "screen", "lead": 0.35, "trim": 4.5},
    {"id": "outro", "kind": "card", "lead": 0.30},
]


def run(cmd: list[str]) -> None:
    subprocess.check_call(cmd, stdout=subprocess.DEVNULL)


def probe_duration(path: Path) -> float:
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path),
    ])
    return float(out.decode().strip())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "docs" / "demo" / "patchline-demo.mp4"))
    parser.add_argument("--cards", default=str(CARDS))
    args = parser.parse_args()
    out = Path(args.out)
    cards = Path(args.cards)
    if not cards.exists():
        raise SystemExit(f"missing cards render: {cards}")

    if BUILD.exists():
        shutil.rmtree(BUILD)
    BUILD.mkdir(parents=True)

    # Optional per-scene overrides so a slow live LLM/recording still fits:
    # DEMO_SCENE_JSON='{"calls":{"dur":21.5},"dispatch":{"trim":0.5,"dur":20}}'
    overrides = json.loads(os.environ.get("DEMO_SCENE_JSON", "{}"))

    timeline = []
    vlist = []
    alist = []
    for idx, scene in enumerate(SCENES):
        sid = scene["id"]
        lead = scene["lead"]
        wav = AUDIO / f"{sid}.wav"
        if not wav.exists():
            raise SystemExit(f"missing narration: {wav}")
        audio_dur = probe_duration(wav)
        trim, speed = 0.0, 1.0
        if scene["kind"] == "card":
            start, dur = CARD_RANGES[sid]
            # Card clips are authored to the narration; keep the authored length.
            tail = dur - lead - audio_dur
            if tail < 0:
                lead = max(0.1, dur - audio_dur - 0.1)
        else:
            rec = SCREEN / f"{sid}.webm"
            if not rec.exists():
                raise SystemExit(f"missing screen recording: {rec}")
            rec_dur = probe_duration(rec)
            ov = overrides.get(sid, {})
            trim = float(ov.get("trim", scene.get("trim", 0.0)))
            speed = float(ov.get("speed", scene.get("speed", 1.0)))
            if "dur" in ov:
                dur = round(float(ov["dur"]), 3)
            elif "dur" in scene:
                dur = round(float(scene["dur"]), 3)
            else:
                dur = round(audio_dur + lead + float(ov.get("tail", 0.65)), 3)
            raw_len = round(dur * speed, 3)
            if trim + raw_len > rec_dur + 0.05:
                print(f"note: {sid} window {trim:.2f}+{raw_len:.2f} exceeds recording {rec_dur:.2f}s (last frame held)", file=sys.stderr)
            raw_len = min(raw_len, max(0.1, rec_dur - trim))
        timeline.append({"id": sid, "kind": scene["kind"], "start": round(sum(t["dur"] for t in timeline), 3), "dur": dur, "audio": audio_dur, "lead": lead, "trim": trim, "speed": speed})

        seg_v = BUILD / f"{idx:02d}-{sid}.mp4"
        common_v = [
            "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-maxrate", "6M", "-bufsize", "12M",
            "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.1",
            "-r", "30", "-video_track_timescale", "30000", "-movflags", "+faststart",
        ]
        if scene["kind"] == "card":
            vf = (
                f"fps=30,scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p,"
                f"fade=t=in:st=0:d=0.16,fade=t=out:st={max(0.0, dur - 0.2):.3f}:d=0.2"
            )
            run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(cards),
                 "-vf", vf, "-t", f"{dur:.3f}", *common_v, str(seg_v)])
        else:
            vf = (
                f"setpts=(PTS-STARTPTS)/{speed:.4f},fps=30,"
                "scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p,"
                "tpad=stop_mode=clone:stop_duration=180,"
                f"trim=duration={dur:.3f},setpts=PTS-STARTPTS,"
                f"fade=t=in:st=0:d=0.22,fade=t=out:st={max(0.0, dur - 0.28):.3f}:d=0.28"
            )
            run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{trim:.3f}", "-t", f"{raw_len + 0.15:.3f}",
                 "-i", str(rec), "-vf", vf, "-t", f"{dur:.3f}", *common_v, str(seg_v)])

        seg_a = BUILD / f"{idx:02d}-{sid}.wav"
        delay_ms = int(round(lead * 1000))
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-af",
             f"aresample=48000,adelay={delay_ms}|{delay_ms},apad", "-t", f"{dur:.3f}",
             "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", str(seg_a)])
        vlist.append(f"file '{seg_v.as_posix()}'")
        alist.append(f"file '{seg_a.as_posix()}'")

    (BUILD / "video.txt").write_text("\n".join(vlist) + "\n", encoding="utf-8")
    (BUILD / "audio.txt").write_text("\n".join(alist) + "\n", encoding="utf-8")

    silent_video = BUILD / "video-master.mp4"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(BUILD / "video.txt"),
         "-c", "copy", str(silent_video)])
    master_audio = BUILD / "audio-master.m4a"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(BUILD / "audio.txt"),
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", str(master_audio)])

    out.parent.mkdir(parents=True, exist_ok=True)
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(silent_video), "-i", str(master_audio),
         "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "copy",
         "-movflags", "+faststart", "-shortest", str(out)])

    total = sum(t["dur"] for t in timeline)
    print(f"{'scene':<10} {'start':>7} {'dur':>7} {'audio':>7} {'kind':<7}")
    for t in timeline:
        print(f"{t['id']:<10} {t['start']:>7.2f} {t['dur']:>7.2f} {t['audio']:>7.2f} {t['kind']:<7}")
    print(f"TOTAL {total:.2f}s -> {out} ({out.stat().st_size / 1_048_576:.1f} MiB)")
    if total >= 180:
        print("WARNING: video is 3 minutes or longer", file=sys.stderr)


if __name__ == "__main__":
    main()
