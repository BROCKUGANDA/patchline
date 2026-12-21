"""Generate per-scene narration with Gemini TTS.

Usage: GEMINI_API_KEY=... python scripts/demo-video/tts.py [outDir]
Reads scripts/demo-video/narration.json and writes <outDir>/<id>.wav (24 kHz mono).
The returned inline audio is raw PCM (audio/L16; rate=24000); ffmpeg wraps it in WAV.
"""
from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# gemini-2.5-pro-preview-tts has zero free-tier quota; the flash TTS models work
# with the same key and return audio inline.
MODEL = os.environ.get("GEMINI_TTS_MODEL", "gemini-3.8-flash-tts")
VOICE = os.environ.get("GEMINI_TTS_VOICE", "Kore")
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".tmp" / "video" / "audio"

def synth(text: str, api_key: str) -> bytes:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"
    body = {
        "contents": [{"parts": [{"text": text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": VOICE}}},
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"x-goog-api-key": api_key, "content-type": "application/json"},
        method="POST",
    )
    # Free-tier flash TTS allows 3 requests/minute; back off on 429 and retry.
    for attempt in range(1, 8):
        try:
            with urllib.request.urlopen(req, timeout=180) as res:
                payload = json.loads(res.read().decode())
            break
        except urllib.error.HTTPError as err:
            if err.code == 429 and attempt < 7:
                wait = 22 * attempt
                print(f"  429 rate limited, waiting {wait}s (attempt {attempt}/7)")
                time.sleep(wait)
                continue
            raise SystemExit(f"Gemini TTS failed {err.code}: {err.read().decode()[:500]}")
    parts = payload["candidates"][0]["content"]["parts"]
    inline = next(p["inlineData"] for p in parts if "inlineData" in p)
    return inline.get("mimeType", ""), base64.b64decode(inline["data"])

def duration(path: Path) -> float:
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(path),
    ])
    return float(out.decode().strip())

def main() -> None:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise SystemExit("GEMINI_API_KEY not set")
    scenes = json.loads((ROOT / "scripts" / "demo-video" / "narration.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0.0
    for scene in scenes:
        wav = OUT / f"{scene['id']}.wav"
        if wav.exists() and not os.environ.get("TTS_FORCE"):
            secs = duration(wav)
            total += secs
            print(f"{scene['id']:<10} {secs:6.2f}s  (cached)")
            continue
        mime, data = synth(scene["text"], api_key)
        with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as tmp:
            tmp.write(data)
            tmp_path = Path(tmp.name)
        wav = OUT / f"{scene['id']}.wav"
        if "wav" in mime.lower():
            subprocess.check_call([
                "ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_path), "-c:a", "pcm_s16le", str(wav),
            ])
        else:
            # raw PCM: audio/L16;codec=pcm;rate=24000
            subprocess.check_call([
                "ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1",
                "-i", str(tmp_path), "-c:a", "pcm_s16le", str(wav),
            ])
        tmp_path.unlink(missing_ok=True)
        secs = duration(wav)
        total += secs
        print(f"{scene['id']:<10} {secs:6.2f}s  {wav}")
        if scene is not scenes[-1]:
            time.sleep(21)
    print(f"TOTAL     {total:6.2f}s  model={MODEL} voice={VOICE}")

if __name__ == "__main__":
    main()
