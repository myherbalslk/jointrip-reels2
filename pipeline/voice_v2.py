"""v2 audio: Sinhala narration with word timings + sound effects + music, mixed to -14 LUFS.

story.json (version 2) -> remotion/public/run/mix.mp3 + timeline.json + remotion/out/props.json

Usage: python pipeline/voice_v2.py content/<date>/story.json [--engine edge|silent]
"""
from __future__ import annotations

import argparse
import asyncio
import pathlib
import random
import shutil
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import OUT, ROOT, RUN_PUBLIC, env, log, read_json, write_json  # noqa: E402

# One fast, steady narrator (the style of story channels) + character voices.
VOICE = {
    "narrator": ("si-LK-SameeraNeural", "+0Hz", "+12%"),
    "male": ("si-LK-SameeraNeural", "+12Hz", "+10%"),
    "old_male": ("si-LK-SameeraNeural", "-14Hz", "+0%"),
    "female": ("si-LK-ThiliniNeural", "+6Hz", "+10%"),
    "old_female": ("si-LK-ThiliniNeural", "-10Hz", "+2%"),
    "kid": ("si-LK-ThiliniNeural", "+28Hz", "+14%"),
}
GAP = 0.06
BEAT_PAD = 0.12
TAIL = 0.6
SR = 44100

SFX_RECIPES = {
    # name: ffmpeg lavfi source + filter (all synthesized, no downloads, no licences)
    "whoosh": "anoisesrc=d=0.45:c=pink:a=0.6,highpass=f=500,lowpass=f=4500,afade=t=in:d=0.18,afade=t=out:st=0.2:d=0.25,volume=0.7",
    "pop": "sine=f=820:d=0.09,afade=t=out:st=0.01:d=0.08,volume=0.8",
    "impact": "sine=f=55:d=0.5,afade=t=out:st=0.05:d=0.45,volume=2.2[a];anoisesrc=d=0.25:c=brown:a=0.9,lowpass=f=900,afade=t=out:d=0.25[b];[a][b]amix=inputs=2:normalize=0",
    "ding": "sine=f=1568:d=0.9,afade=t=out:st=0.02:d=0.88,volume=0.45",
    "boing": "sine=f=260:d=0.45,vibrato=f=14:d=0.9,afade=t=out:st=0.1:d=0.35,volume=0.9",
    "tick": "sine=f=2400:d=0.03,afade=t=out:d=0.03,volume=0.5",
    "riser": "anoisesrc=d=1.2:c=white:a=0.4,highpass=f=1200,afade=t=in:d=1.1,afade=t=out:st=1.1:d=0.1,volume=0.5",
    "thud": "sine=f=90:d=0.25,afade=t=out:d=0.25,volume=1.6",
}
FX_SFX = {"impact": "impact", "exclaim": "pop", "question": "boing", "idea": "ding", "sparkle": "ding", "anger": "pop", "money": "ding", "hearts": "pop", "speed_lines": "whoosh", "flash": "whoosh"}


def sh(*cmd):
    subprocess.check_call([str(c) for c in cmd])


def duration(p: pathlib.Path) -> float:
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(p)]).strip()
    try:
        return float(out)
    except ValueError:
        return 0.0


def make_sfx(cache: pathlib.Path) -> dict[str, pathlib.Path]:
    cache.mkdir(parents=True, exist_ok=True)
    out = {}
    for name, recipe in SFX_RECIPES.items():
        f = cache / f"{name}.wav"
        if not f.exists():
            if ";" in recipe:
                sh("ffmpeg", "-y", "-loglevel", "error", "-filter_complex", recipe, "-ar", SR, "-ac", "1", f)
            else:
                sh("ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", recipe, "-ar", SR, "-ac", "1", f)
        out[name] = f
    return out


async def edge_line(text: str, voice: tuple[str, str, str], mp3: pathlib.Path):
    import edge_tts

    words = []
    for attempt in range(4):
        try:
            comm = edge_tts.Communicate(text, voice[0], rate=voice[2], pitch=voice[1], boundary="WordBoundary")
            words = []
            with open(mp3, "wb") as f:
                async for ch in comm.stream():
                    if ch["type"] == "audio":
                        f.write(ch["data"])
                    elif ch["type"] in ("WordBoundary", "SentenceBoundary"):
                        words.append({"text": ch["text"], "start": ch["offset"] / 1e7, "end": (ch["offset"] + ch["duration"]) / 1e7, "kind": ch["type"]})
            if mp3.stat().st_size > 1000:
                wb = [w for w in words if w["kind"] == "WordBoundary"]
                return wb
        except Exception as e:
            log(f"[voice] edge attempt {attempt + 1}: {e}")
        await asyncio.sleep(2 + attempt * 3)
    raise RuntimeError("edge-tts failed")


def split_words(text: str, start: float, end: float):
    """Fallback timing: spread words over the clip by character length."""
    toks = [w for w in text.split() if w.strip()]
    total = sum(len(w) + 1 for w in toks) or 1
    t = start
    out = []
    for w in toks:
        d = (end - start) * (len(w) + 1) / total
        out.append({"text": w, "start": t, "end": t + d})
        t += d
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("--engine", default=env("TTS_ENGINE", "edge"), choices=["edge", "silent"])
    args = ap.parse_args()
    sp = pathlib.Path(args.story)
    story = read_json(sp)
    if RUN_PUBLIC.exists():
        shutil.rmtree(RUN_PUBLIC)
    work = RUN_PUBLIC / "clips"
    work.mkdir(parents=True)
    OUT.mkdir(parents=True, exist_ok=True)
    sfx_files = make_sfx(ROOT / ".cache" / "sfx")

    cast = story.get("cast", {})
    pieces: list[pathlib.Path] = []
    lines_t, beats_t, sfx_events = [], [], []
    t = 0.0
    n = 0

    def silence(sec: float) -> pathlib.Path:
        nonlocal n
        f = work / f"s{n:03d}.wav"
        n += 1
        sh("ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"anullsrc=r={SR}:cl=mono", "-t", f"{sec:.3f}", f)
        return f

    prev_loc = None
    for bi, beat in enumerate(story["beats"]):
        b_start = t
        if prev_loc is not None and beat["location"] != prev_loc:
            sfx_events.append({"name": "whoosh", "at": max(0, t - 0.15)})
        prev_loc = beat["location"]
        for li, line in enumerate(beat["lines"]):
            spk = line["speaker"]
            vkey = "narrator" if spk == "narrator" else cast.get(spk, {}).get("voice", "male")
            voice = VOICE.get(vkey, VOICE["male"])
            raw = work / f"l{n:03d}.mp3"
            wav = work / f"l{n:03d}.wav"
            n += 1
            words = None
            if args.engine == "edge":
                words = asyncio.run(edge_line(line["text"], voice, raw))
                sh("ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-ar", SR, "-ac", "1", wav)
            else:
                sh("ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"sine=f=170:sample_rate={SR}", "-af", "volume=0.04", "-t", f"{max(1.0, len(line['text']) * 0.062):.3f}", wav)
            d = duration(wav)
            if words:
                ws = [{"text": w["text"], "start": round(t + w["start"], 3), "end": round(t + w["end"], 3)} for w in words]
            else:
                ws = [{**w, "start": round(w["start"], 3), "end": round(w["end"], 3)} for w in split_words(line["text"], t + 0.08, t + d - 0.08)]
            lines_t.append({"beat": bi, "line": li, "speaker": spk, "text": line["text"], "start": round(t, 3), "end": round(t + d, 3), "words": ws})
            pieces.append(wav)
            t += d
            pieces.append(silence(GAP))
            t += GAP
        pieces.append(silence(BEAT_PAD))
        t += BEAT_PAD
        beats_t.append({"index": bi, "start": round(b_start, 3), "end": round(t, 3)})
        for fx in beat.get("fx", []) or []:
            if fx in FX_SFX:
                at = b_start + (0.45 * (t - b_start) if fx == "impact" and any(p.get("motion") == "crash" for p in beat.get("props", []) or []) else 0.1)
                sfx_events.append({"name": FX_SFX[fx], "at": at})
        for s in beat.get("sfx", []) or []:
            if s in sfx_files:
                sfx_events.append({"name": s, "at": b_start + 0.05})
    beats_t[0]["start"] = 0.0
    pieces.append(silence(TAIL))
    t += TAIL
    beats_t[-1]["end"] = round(t, 3)

    lst = work / "list.txt"
    lst.write_text("".join(f"file '{p.name}'\n" for p in pieces))
    voice_wav = work / "voice.wav"
    sh("ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-ar", SR, "-ac", "1", voice_wav)

    # ---- mix: voice + sfx (+ music ducked under voice)
    inputs = ["-i", str(voice_wav)]
    filters = []
    labels = ["[v]"]
    filters.append("[0:a]aformat=channel_layouts=mono,volume=1.0[v]")
    idx = 1
    for ev in sfx_events:
        inputs += ["-i", str(sfx_files[ev["name"]])]
        ms = int(ev["at"] * 1000)
        filters.append(f"[{idx}:a]adelay={ms}|{ms},volume=0.5[s{idx}]")
        labels.append(f"[s{idx}]")
        idx += 1
    music = None
    tracks = [p for p in (ROOT / "assets" / "music").glob("*") if p.suffix.lower() in {".mp3", ".m4a", ".wav", ".ogg"}]
    if tracks:
        music = random.choice(tracks)
        inputs += ["-stream_loop", "-1", "-i", str(music)]
        filters.append(f"[{idx}:a]aformat=channel_layouts=mono,volume=0.22,atrim=0:{t:.3f}[m0]")
        filters.append("[v]asplit=2[v][vsc]")
        filters.append("[m0][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=300[m]")
        labels.append("[m]")
        idx += 1
    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=7[out]")
    mix = RUN_PUBLIC / "mix.mp3"
    sh("ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters), "-map", "[out]", "-t", f"{t:.3f}", "-ar", SR, "-c:a", "libmp3lame", "-b:a", "192k", mix)
    shutil.rmtree(work)

    timeline = {"audio": "run/mix.mp3", "music": music.name if music else None, "sfx": sfx_events, "duration": round(t, 3), "beats": beats_t, "lines": lines_t}
    write_json(sp.parent / "timeline.json", timeline)
    write_json(OUT / "props.json", {"story": story, "timeline": timeline, "watermark": env("WATERMARK", "JoinTrip.lk")})
    log(f"[voice] {args.engine}: {t:.1f}s, {len(lines_t)} lines, {len(sfx_events)} sfx, music={bool(music)}")


if __name__ == "__main__":
    main()
