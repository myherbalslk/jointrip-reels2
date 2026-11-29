"""Sinhala voice-over: story.json -> voice.mp3 + timeline -> Remotion props.

Engines (in order):
  1. edge-tts  (Microsoft neural voices si-LK-ThiliniNeural / si-LK-SameeraNeural, free)
  2. piper     (offline open-source Sinhala voice, optional fallback)
  3. silent    (only for local testing: estimated timing, no voice)

Usage: python pipeline/tts.py content/<date>/story.json [--engine silent]
"""
from __future__ import annotations

import argparse
import asyncio
import pathlib
import random
import shutil
import subprocess
import sys
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import ROOT, RUN_PUBLIC, OUT, read_json, write_json, log, env  # noqa: E402

# Each character gets a voice + pitch/rate so 2 Sinhala voices sound like 6 people.
VOICES = {
    "narrator": ("si-LK-ThiliniNeural", "+0Hz", "+4%"),
    "nethmi": ("si-LK-ThiliniNeural", "+14Hz", "+10%"),
    "dilini": ("si-LK-ThiliniNeural", "-8Hz", "+0%"),
    "kasun": ("si-LK-SameeraNeural", "+4Hz", "+8%"),
    "saman": ("si-LK-SameeraNeural", "-14Hz", "-6%"),
    "ravi": ("si-LK-SameeraNeural", "+14Hz", "+12%"),
}
GAP = 0.18  # silence between lines (s)
SCENE_PAD = 0.25  # extra silence at scene end
LEAD_IN = 0.35
END_CARD = 2.8

PIPER_MODEL_URL = env(
    "PIPER_MODEL_URL", "https://huggingface.co/chaturadilan/dilu-tts/resolve/main/si_LK-dilu-medium.onnx"
)


def duration(path: pathlib.Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)]
    ).strip()
    try:
        return float(out)
    except ValueError:
        return 0.0


def silence(path: pathlib.Path, seconds: float) -> None:
    subprocess.check_call(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", f"{seconds:.3f}", "-c:a", "pcm_s16le", str(path)]
    )


def to_wav(src: pathlib.Path, dst: pathlib.Path) -> None:
    # normalise every clip to the same format so concat is clean; trim edge silence
    subprocess.check_call(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
            "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
            "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", str(dst),
        ]
    )


async def edge_one(text: str, speaker: str, out: pathlib.Path) -> None:
    import edge_tts

    voice, pitch, rate = VOICES.get(speaker, VOICES["narrator"])
    for attempt in range(4):
        try:
            await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(out))
            if out.exists() and out.stat().st_size > 1000:
                return
        except Exception as e:  # network hiccups
            log(f"[tts] edge attempt {attempt + 1} failed: {e}")
        await asyncio.sleep(2 + attempt * 3)
    raise RuntimeError("edge-tts failed")


def piper_one(text: str, speaker: str, out: pathlib.Path) -> None:
    model = ROOT / ".cache" / "piper" / "si.onnx"
    cfg = model.with_suffix(".onnx.json")
    model.parent.mkdir(parents=True, exist_ok=True)
    if not model.exists():
        log("[tts] downloading piper model")
        urllib.request.urlretrieve(PIPER_MODEL_URL, model)
        urllib.request.urlretrieve(PIPER_MODEL_URL + ".json", cfg)
    # speed variation per character (length_scale >1 = slower)
    scale = {"saman": "1.08", "nethmi": "0.92", "ravi": "0.9"}.get(speaker, "1.0")
    subprocess.run(
        [sys.executable, "-m", "piper", "--model", str(model), "--length_scale", scale, "--output_file", str(out)],
        input=text.encode("utf-8"), check=True,
    )


def silent_one(text: str, speaker: str, out: pathlib.Path) -> None:
    # test mode: a quiet hum with estimated speaking length (no voice)
    secs = max(1.0, len(text) * 0.075)
    subprocess.check_call(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=180:sample_rate=24000",
         "-af", "volume=0.05", "-t", f"{secs:.3f}", "-c:a", "pcm_s16le", str(out)]
    )


def synth(engine: str, text: str, speaker: str, base: pathlib.Path) -> pathlib.Path:
    raw = base.with_suffix(".mp3" if engine == "edge" else ".src.wav")
    if engine == "edge":
        asyncio.run(edge_one(text, speaker, raw))
    elif engine == "piper":
        piper_one(text, speaker, raw)
    else:
        silent_one(text, speaker, raw)
    return raw


def pick_music() -> str | None:
    music_dir = ROOT / "assets" / "music"
    tracks = [p for p in music_dir.glob("*") if p.suffix.lower() in {".mp3", ".m4a", ".wav", ".ogg"}]
    if not tracks:
        return None
    t = random.choice(tracks)
    shutil.copy(t, RUN_PUBLIC / ("music" + t.suffix.lower()))
    return "run/music" + t.suffix.lower()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("--engine", default=env("TTS_ENGINE", "edge"), choices=["edge", "piper", "silent"])
    args = ap.parse_args()

    story_path = pathlib.Path(args.story)
    story = read_json(story_path)
    if RUN_PUBLIC.exists():
        shutil.rmtree(RUN_PUBLIC)
    work = RUN_PUBLIC / "clips"
    work.mkdir(parents=True)
    OUT.mkdir(parents=True, exist_ok=True)

    engines = [args.engine] + [e for e in ("edge", "piper") if e != args.engine and args.engine != "silent"]
    used_engine = None

    pieces: list[pathlib.Path] = []
    lines_t = []
    scenes_t = []
    t = 0.0
    lead = work / "lead.wav"
    silence(lead, LEAD_IN)
    pieces.append(lead)
    t += LEAD_IN
    gap = work / "gap.wav"
    silence(gap, GAP)
    pad = work / "pad.wav"
    silence(pad, SCENE_PAD)

    n = 0
    for si, scene in enumerate(story["scenes"]):
        s_start = 0.0 if si == 0 else t
        for li, line in enumerate(scene["lines"]):
            base = work / f"{n:03d}"
            wav = work / f"{n:03d}.wav"
            n += 1
            last_err = None
            for eng in engines:
                try:
                    raw = synth(eng, line["text"], line["speaker"], base)
                    used_engine = used_engine or eng
                    if eng != used_engine:
                        log(f"[tts] line {n} used fallback engine {eng}")
                    break
                except Exception as e:
                    last_err = e
                    log(f"[tts] engine {eng} failed: {e}")
            else:
                raise SystemExit(f"All TTS engines failed: {last_err}")
            to_wav(raw, wav)
            d = duration(wav)
            if d < 0.3:  # trimming removed everything -> keep the untrimmed clip
                subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", str(wav)])
                d = duration(wav)
            lines_t.append({"scene": si, "line": li, "speaker": line["speaker"], "text": line["text"], "start": round(t, 3), "end": round(t + d, 3)})
            pieces += [wav, gap]
            t += d + GAP
        pieces.append(pad)
        t += SCENE_PAD
        scenes_t.append({"index": si, "start": round(s_start, 3), "end": round(t, 3)})

    end_card_start = t
    tail = work / "tail.wav"
    silence(tail, END_CARD)
    pieces.append(tail)
    t += END_CARD

    listfile = work / "list.txt"
    listfile.write_text("".join(f"file '{p.name}'\n" for p in pieces))
    voice = RUN_PUBLIC / "voice.mp3"
    subprocess.check_call(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(listfile),
         "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "160k", str(voice)]
    )
    shutil.rmtree(work)

    timeline = {
        "audio": "run/voice.mp3",
        "music": pick_music(),
        "duration": round(t, 3),
        "end_card_start": round(end_card_start, 3),
        "lines": lines_t,
        "scenes": scenes_t,
    }
    write_json(story_path.parent / "timeline.json", timeline)
    write_json(OUT / "props.json", {"story": story, "timeline": timeline})
    log(f"[tts] engine={used_engine} duration={t:.1f}s lines={len(lines_t)}")
    if t > 89:
        log("[tts] WARNING: video longer than 90s – Shorts/Reels may not treat it as short-form")


if __name__ == "__main__":
    main()
