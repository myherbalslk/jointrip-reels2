"""v2 audio: Sinhala narration with word timings + sound effects + music, mixed to -14 LUFS.

story.json (version 2) -> remotion/public/run/mix.mp3 + timeline.json + remotion/out/props.json

Usage: python pipeline/voice_v2.py content/<date>/story.json [--engine edge|silent]
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import pathlib
import random
import shutil
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import OUT, ROOT, RUN_PUBLIC, env, log, read_json, write_json  # noqa: E402

# ---- Google Gemini TTS (chosen in the voice lab: narrator = Algenib on gemini-2.5-flash-preview-tts)
GEMINI_MODEL = env("GEMINI_TTS_MODEL", "gemini-2.5-flash-preview-tts")
GEMINI_FALLBACK_MODELS = [m for m in env("GEMINI_TTS_FALLBACK", "gemini-3.8-flash-tts,gemini-2.5-pro-preview-tts").split(",") if m]
NARRATOR_VOICE = env("NARRATOR_VOICE", "Algenib")
# voice category -> Gemini prebuilt voice (a cast member may also name a Gemini voice directly)
GEMINI_VOICE = {
    "narrator": NARRATOR_VOICE,
    "male": "Puck",
    "old_male": "Charon",
    "female": "Kore",
    "old_female": "Aoede",
    "kid": "Leda",
}
GEMINI_NAMES = {"Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede", "Callirrhoe", "Autonoe", "Enceladus",
                "Iapetus", "Umbriel", "Algieba", "Despina", "Erinome", "Algenib", "Rasalgethi", "Laomedeia", "Achernar",
                "Alnilam", "Schedar", "Gacrux", "Pulcherrima", "Achird", "Zubenelgenubi", "Vindemiatrix", "Sadachbia",
                "Sadaltager", "Sulafat"}
NARRATOR_STYLE = ("Read this Sinhala story aloud like an energetic, warm Sri Lankan YouTube storyteller. "
                  "Natural spoken Sinhala, clear pronunciation, fast but clear pace, slight excitement:")


def character_style(name: str, personality: str, mood: str) -> str:
    # ONE dubbing artist voices every character (same voice, different acting)
    return ("You are the same energetic Sri Lankan storyteller, now dubbing a character in your own voice. "
            f"Act as {name}" + (f" ({personality})" if personality else "") +
            f": change your tone, energy and attitude to fit the character – {mood} – but keep your own voice. "
            "Natural colloquial Sri Lankan Sinhala, real emotion, exactly these words:")


GEMINI_ERROR = ""


def gemini_line(text: str, voice: str, style: str, wav: pathlib.Path) -> bool:
    import requests

    key = env("GEMINI_API_KEY")
    if not key:
        return False
    body = {
        "contents": [{"parts": [{"text": f"{style}\n{text}"}]}],
        "generationConfig": {"responseModalities": ["AUDIO"],
                             "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}},
    }
    import time

    for model in [GEMINI_MODEL] + GEMINI_FALLBACK_MODELS:
        for attempt in range(4):
            try:
                r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                                  params={"key": key}, json=body, timeout=(20, 240))
            except requests.RequestException as e:
                log(f"[gemini] network error {type(e).__name__}, retry")
                time.sleep(8 + attempt * 10)
                continue
            if r.status_code in (429, 500, 502, 503, 504):
                log(f"[gemini] {model} {r.status_code}, retry")
                time.sleep(15 + attempt * 20)
                continue
            if not r.ok:
                log(f"[gemini] {model} {r.status_code}: {r.text[:200]}")
                if r.status_code in (401, 402, 403):  # billing / key problem: other models will fail too
                    global GEMINI_ERROR
                    GEMINI_ERROR = r.text[:400]
                    return False
                break
            try:
                data = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
            except (KeyError, IndexError):
                log(f"[gemini] no audio from {model}")
                break
            pcm = wav.with_suffix(".pcm")
            pcm.write_bytes(base64.b64decode(data))
            # trim leading/trailing silence so word timings line up
            sh("ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", pcm,
               "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
               "-ar", SR, "-ac", "1", wav)
            pcm.unlink()
            if duration(wav) < 0.3:  # trimming ate everything -> keep raw
                pcm.write_bytes(base64.b64decode(data))
                sh("ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", pcm, "-ar", SR, "-ac", "1", wav)
                pcm.unlink()
            return True
    return False


# Microsoft edge-tts voices (fallback if Gemini is unavailable)
VOICE = {
    "narrator": ("si-LK-SameeraNeural", "+0Hz", "+6%"),
    "male": ("si-LK-SameeraNeural", "+12Hz", "+10%"),
    "old_male": ("si-LK-SameeraNeural", "-14Hz", "+0%"),
    "female": ("si-LK-ThiliniNeural", "+6Hz", "+10%"),
    "old_female": ("si-LK-ThiliniNeural", "-10Hz", "+2%"),
    "kid": ("si-LK-ThiliniNeural", "+28Hz", "+14%"),
}
GAP = 0.14
BEAT_PAD = 0.22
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
    # meme-style
    "boom": "aevalsrc='sin(2*PI*(38+60*exp(-6*t))*t)*exp(-2.2*t)':d=1.4:s=44100,volume=2.4,alimiter=limit=0.9",
    "scratch": "anoisesrc=d=0.45:c=white:a=0.8,bandpass=f=1800:w=1400,vibrato=f=9:d=0.9,afade=t=out:st=0.25:d=0.2,volume=0.9",
    "slide_down": "aevalsrc='sin(2*PI*(1400-1100*t/0.8)*t)':d=0.8:s=44100,afade=t=out:st=0.6:d=0.2,volume=0.35",
    "slide_up": "aevalsrc='sin(2*PI*(300+900*t/0.6)*t)':d=0.6:s=44100,afade=t=out:st=0.45:d=0.15,volume=0.35",
    "drumroll": "anoisesrc=d=1.0:c=pink:a=0.6,tremolo=f=22:d=0.9,lowpass=f=3000,afade=t=in:d=0.8,volume=0.6",
    "sparkle": "aevalsrc='0.3*sin(2*PI*2093*t)*exp(-6*t)+0.3*sin(2*PI*2637*(t-0.08))*exp(-6*(t-0.08))*gt(t,0.08)+0.3*sin(2*PI*3136*(t-0.16))*exp(-6*(t-0.16))*gt(t,0.16)':d=0.9:s=44100",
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


# ---------------------------------------------------------------------------------------------
# ONE Gemini request for the whole script (fits the free tier: ~1 request per video), then the
# audio is cut back into lines at the pauses closest to where each line should end.
FULL_STYLE = (
    "You are one energetic, warm Sri Lankan YouTube storyteller narrating a funny Sinhala animated short. "
    "Read the WHOLE text below aloud in natural colloquial Sri Lankan Sinhala, fast but clear. "
    "Lines in quotes are characters: act them in your own voice with the emotion given in brackets, "
    "but NEVER read the bracket words aloud. Make a clear short pause (about half a second) between lines. Text:"
)


def gemini_request(prompt: str, voice: str) -> bytes | None:
    import time

    import requests

    global GEMINI_ERROR
    key = env("GEMINI_API_KEY")
    if not key:
        GEMINI_ERROR = "GEMINI_API_KEY secret is missing"
        return None
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["AUDIO"],
                                 "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}}
    for model in [GEMINI_MODEL] + GEMINI_FALLBACK_MODELS:
        for attempt in range(5):
            try:
                r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                                  params={"key": key}, json=body, timeout=(20, 420))
            except requests.RequestException as e:
                log(f"[gemini] network error {type(e).__name__}, retry")
                time.sleep(10 + attempt * 15)
                continue
            if r.status_code == 429:
                GEMINI_ERROR = "free-tier quota reached (429): " + r.text[:200]
                log(f"[gemini] {model} 429 quota, waiting")
                time.sleep(35 + attempt * 25)
                continue
            if r.status_code in (500, 502, 503, 504):
                time.sleep(15 + attempt * 15)
                continue
            if not r.ok:
                GEMINI_ERROR = f"{model} {r.status_code}: {r.text[:300]}"
                log("[gemini]", GEMINI_ERROR)
                if r.status_code in (401, 402, 403):
                    return None
                break
            try:
                return base64.b64decode(r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])
            except (KeyError, IndexError):
                GEMINI_ERROR = f"{model} returned no audio"
                break
    return None


def silences(wav: pathlib.Path) -> list[tuple[float, float]]:
    import re as _re

    out = subprocess.run(["ffmpeg", "-i", str(wav), "-af", "silencedetect=noise=-38dB:d=0.12", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    starts = [float(x) for x in _re.findall(r"silence_start: ([\d.]+)", out)]
    ends = [float(x) for x in _re.findall(r"silence_end: ([\d.]+)", out)]
    return list(zip(starts, ends))


def gemini_full_script(story: dict, cast: dict, work: pathlib.Path) -> list[pathlib.Path] | None:
    items = []
    for b in story["beats"]:
        for l in b["lines"]:
            if l["speaker"] == "narrator":
                items.append(l["text"])
            else:
                c = cast.get(l["speaker"], {})
                mood = l.get("mood") or "expressive"
                who = c.get("personality", "")
                items.append(f"[{mood}{', ' + who[:60] if who else ''}] \u201c{l['text']}\u201d")
    prompt = FULL_STYLE + "\n\n" + "\n\n".join(items)  # blank line = clear pause between lines (helps cutting)
    pcm = gemini_request(prompt, NARRATOR_VOICE)
    if not pcm:
        return None
    raw = work / "full.pcm"
    raw.write_bytes(pcm)
    full = work / "full.wav"
    sh("ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", raw, "-ar", SR, "-ac", "1", full)
    total = duration(full)
    texts = [l["text"] for b in story["beats"] for l in b["lines"]]
    sil = silences(full)
    # speech region (ignore leading / trailing silence)
    s0 = sil[0][1] if sil and sil[0][0] < 0.05 else 0.0
    s1 = sil[-1][0] if sil and sil[-1][1] >= total - 0.05 else total
    expected_chars = sum(len(t) for t in texts) or 1
    if total < expected_chars * 0.025:  # far too short -> model skipped text
        global GEMINI_ERROR
        GEMINI_ERROR = f"audio too short ({total:.1f}s) for {expected_chars} characters"
        return None
    mids = [((a + b) / 2, b - a) for a, b in sil if a > s0 + 0.2 and b < s1 - 0.2]
    K = len(texts) - 1
    avg = (s1 - s0) / max(1, len(texts))
    exps, acc = [], 0
    for t in texts[:-1]:
        acc += len(t)
        exps.append(s0 + (s1 - s0) * acc / expected_chars)
    # Global choice (dynamic programming): pick K pauses in order that best match the expected line ends,
    # rewarding longer pauses (pauses between lines are longer than pauses inside a sentence).
    M = len(mids)
    INF = float("inf")

    lens = [len(t) for t in texts]
    rate = expected_chars / max(0.5, s1 - s0)  # this narration's real speed (chars / second)

    def cost(i, j):
        m, w = mids[j]
        c = ((m - exps[i]) / avg) ** 2 * 1.2 - min(w, 0.8) * 5.0
        if w < 0.16:  # very short gaps are usually inside a word or sentence
            c += 2.0
        return c

    SKIP = 1.5  # no pause found for this line end -> cut at the expected time
    best = [[INF] * (M + 1) for _ in range(K + 1)]  # best[i][j]: first i cuts placed, last used candidate < j
    choice = [[None] * (M + 1) for _ in range(K + 1)]
    for j in range(M + 1):
        best[0][j] = 0.0
    for i in range(1, K + 1):
        for j in range(M + 1):
            # option 1: cut i uses no candidate
            v = best[i - 1][j] + SKIP
            c = ("skip", j)
            # option 2: cut i uses candidate jj < j
            for jj in range(j):
                if best[i - 1][jj] < INF:
                    val = best[i - 1][jj] + cost(i - 1, jj)
                    if val < v:
                        v, c = val, ("use", jj)
            best[i][j] = v
            choice[i][j] = c
    cuts, j = [None] * K, M
    for i in range(K, 0, -1):
        kind, jj = choice[i][j]
        cuts[i - 1] = mids[jj][0] if kind == "use" else None
        j = jj
    used = set(c for c in cuts if c is not None)
    last = s0
    for i in range(K):
        if cuts[i] is None or cuts[i] <= last + 0.25:
            cuts[i] = max(exps[i], last + 0.3)
        last = cuts[i]
    bounds = [s0] + cuts + [s1]
    for _ in range(3):  # fix cuts that give an impossible speaking speed for a line
        bad = [i for i in range(len(texts)) if not (0.45 * rate <= lens[i] / max(0.05, bounds[i + 1] - bounds[i]) <= 2.2 * rate)]
        if not bad:
            break
        for i in bad:
            # move the boundary between line i and its worse neighbour to the char-proportional point
            for k in (i, i + 1):
                if 0 < k < len(bounds) - 1:
                    a, b = bounds[k - 1], bounds[k + 1]
                    la, lb = lens[k - 1], lens[k] if k < len(lens) else 1
                    target = a + (b - a) * la / max(1, la + lb)
                    near = [m for m, w in mids if abs(m - target) < avg * 0.35 and a + 0.3 < m < b - 0.3]
                    bounds[k] = min(near, key=lambda m: abs(m - target)) if near else target
    cuts = bounds[1:-1]
    if env("DEBUG_CUTS"):
        log("[gemini] cuts " + " ".join(f"{c:.2f}" for c in cuts))
    clips = []
    for i in range(len(texts)):
        a, b = bounds[i], bounds[i + 1]
        out = work / f"g{i:03d}.wav"
        sh("ffmpeg", "-y", "-loglevel", "error", "-i", full, "-ss", f"{a:.3f}", "-to", f"{b:.3f}",
           "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
           "-ar", SR, "-ac", "1", out)
        if duration(out) < 0.2:
            sh("ffmpeg", "-y", "-loglevel", "error", "-i", full, "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-ar", SR, "-ac", "1", out)
        clips.append(out)
    log(f"[gemini] one request: {total:.1f}s audio, {len(texts)} lines, {len(used)}/{len(texts) - 1} cuts on real pauses")
    return clips


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story")
    ap.add_argument("--engine", default=env("TTS_ENGINE", "gemini" if env("GEMINI_API_KEY") else "edge"), choices=["gemini", "edge", "silent"])
    args = ap.parse_args()
    sp = pathlib.Path(args.story)
    story = read_json(sp)
    global NARRATOR_VOICE
    if story.get("voice") in GEMINI_NAMES:  # per-reel narrator voice override
        NARRATOR_VOICE = story["voice"]
    if RUN_PUBLIC.exists():
        shutil.rmtree(RUN_PUBLIC)
    work = RUN_PUBLIC / "clips"
    work.mkdir(parents=True)
    OUT.mkdir(parents=True, exist_ok=True)
    sfx_files = make_sfx(ROOT / ".cache" / "sfx")
    lib_dir = ROOT / ".cache" / "sounds"  # meme sounds downloaded by pipeline/sounds.py fetch
    if lib_dir.exists():
        for f in lib_dir.glob("*.wav"):
            sfx_files.setdefault(f.stem, f)
    LOUD = {f.stem for f in lib_dir.glob("*.wav")} if lib_dir.exists() else set()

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
    pre: list[pathlib.Path] | None = None
    if args.engine == "gemini" and env("GEMINI_MODE", "full") == "full":
        pre = gemini_full_script(story, cast, work)
        if pre is None and env("VOICE_FALLBACK", "fail") != "edge":
            from common import tg_message

            reason = GEMINI_ERROR or "no audio"
            hint = ""
            if "402" in reason or "prepayment" in reason:
                hint = "\n👉 This API key belongs to a project with billing and no credits. Create a FREE key in a NEW project (see SETUP: Gemini free key)."
            elif "429" in reason:
                hint = "\n👉 Free daily quota reached. It resets after midnight (US Pacific time). Approve again later."
            tg_message(f"❌ Video STOPPED – the Gemini Sinhala voice failed.\nReason: {reason[:300]}{hint}")
            raise SystemExit(f"Gemini voice failed: {reason[:300]}")
    k = 0
    prev_arc = None
    for bi, beat in enumerate(story["beats"]):
        b_start = t
        if prev_loc is not None and beat["location"] != prev_loc:
            sfx_events.append({"name": "whoosh", "at": max(0, t - 0.15)})
        prev_loc = beat["location"]
        arc = beat.get("arc", "rising")
        if arc != prev_arc:  # sound design follows the story arc
            if arc == "conflict":
                sfx_events.append({"name": "scratch" if (bi % 2) else "boom", "at": t})
            elif arc == "comeback":
                sfx_events.append({"name": "slide_up", "at": t})
            elif arc == "payoff":
                sfx_events.append({"name": "sparkle", "at": t + 0.05})
        prev_arc = arc
        for li, line in enumerate(beat["lines"]):
            spk = line["speaker"]
            vkey = "narrator" if spk == "narrator" else cast.get(spk, {}).get("voice", "male")
            if vkey in GEMINI_NAMES:  # cast member names a Gemini voice directly -> map to a Microsoft fallback
                vkey = "female" if vkey in {"Kore", "Aoede", "Leda", "Zephyr", "Despina", "Erinome", "Laomedeia", "Achernar", "Pulcherrima", "Vindemiatrix", "Sulafat", "Callirrhoe", "Autonoe", "Gacrux"} else "male"
            voice = VOICE["narrator"] if env("SINGLE_VOICE", "true") == "true" else VOICE.get(vkey, VOICE["male"])
            raw = work / f"l{n:03d}.mp3"
            wav = work / f"l{n:03d}.wav"
            n += 1
            words = None
            member = cast.get(spk, {})
            done = False
            if pre is not None:
                shutil.copy(pre[k], wav)
                done = True
            k += 1
            if args.engine == "gemini" and not done:
                gv = NARRATOR_VOICE  # single voice for everything (owner's choice), characters are acted
                if spk == "narrator":
                    style = NARRATOR_STYLE
                else:
                    style = character_style(member.get("name", spk), member.get("personality", ""), line.get("mood", "expressive"))
                done = gemini_line(line["text"], gv, style, wav)
                if not done and env("VOICE_FALLBACK", "fail") != "edge":
                    from common import tg_message

                    reason = GEMINI_ERROR or "Gemini TTS did not return audio after retries"
                    hint = ""
                    if "prepayment credits are depleted" in reason or "402" in reason:
                        hint = "\n👉 Your Google AI Studio credits are used up. Top up at https://aistudio.google.com/ (Billing) – about $0.01–0.03 per video."
                    tg_message("❌ Today's reel was STOPPED because the Gemini Sinhala voice failed (no bad Microsoft voice used).\n"
                               f"Reason: {reason[:300]}{hint}\nSet repository variable VOICE_FALLBACK=edge to allow the old voice instead.")
                    raise SystemExit(f"Gemini voice failed: {reason[:300]}")
                if not done:
                    log(f"[voice] gemini failed for line {n}, using Microsoft voice (VOICE_FALLBACK=edge)")
            if not done and args.engine in ("gemini", "edge"):
                words = asyncio.run(edge_line(line["text"], voice, raw))
                sh("ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-ar", SR, "-ac", "1", wav)
                done = True
            if not done:
                sh("ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"sine=f=170:sample_rate={SR}", "-af", "volume=0.04", "-t", f"{max(1.0, len(line['text']) * 0.062):.3f}", wav)
            d = duration(wav)
            if words:
                ws = [{"text": w["text"], "start": round(t + w["start"], 3), "end": round(t + w["end"], 3)} for w in words]
            else:
                ws = [{**w, "start": round(w["start"], 3), "end": round(w["end"], 3)} for w in split_words(line["text"], t + 0.08, t + d - 0.08)]
            entry = {"beat": bi, "line": li, "speaker": spk, "text": line["text"], "start": round(t, 3), "end": round(t + d, 3), "words": ws}
            if line.get("caption"):
                entry["caption"] = line["caption"]
            lines_t.append(entry)
            for snd in (line.get("sfx") if isinstance(line.get("sfx"), list) else [line.get("sfx")] if line.get("sfx") else []):
                if snd in sfx_files:  # meme sound right after this line (the punchline moment)
                    sfx_events.append({"name": snd, "at": t + d + 0.02})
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
            name, delay = (s.get("name"), float(s.get("delay", 0.05) or 0.05)) if isinstance(s, dict) else (s, 0.05)
            if name in sfx_files:
                sfx_events.append({"name": name, "at": b_start + delay})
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
        vol = 0.85 if ev["name"] in LOUD else 0.5  # meme sounds are meant to be heard
        filters.append(f"[{idx}:a]adelay={ms}|{ms},volume={vol}[s{idx}]")
        labels.append(f"[s{idx}]")
        idx += 1
    music = None
    mode = env("MUSIC", "generated")  # generated (arc-aware, unique per video) | library (assets/music) | none
    if story.get("music") in ("none", "library", "generated"):
        mode = story["music"]
    tracks = [p for p in (ROOT / "assets" / "music").glob("*") if p.suffix.lower() in {".mp3", ".m4a", ".wav", ".ogg"}]
    music_gain = 0.22
    if mode == "library" and tracks:
        music = random.choice(tracks)
    elif mode != "none":
        from music import build_music

        arcs = [{"arc": story["beats"][b["index"]].get("arc", "rising"), "start": b["start"], "end": b["end"]} for b in beats_t]
        music = build_music(arcs, story.get("date", "") + story.get("title_si", ""), work / "music.wav", t)
        music_gain = float(env("MUSIC_GAIN", "0.55"))
    if music:
        inputs += ["-stream_loop", "-1", "-i", str(music)]
        filters.append(f"[{idx}:a]aformat=channel_layouts=mono,volume={music_gain},atrim=0:{t:.3f}[m0]")
        filters.append("[v]asplit=2[v][vsc]")
        filters.append("[m0][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=300[m]")
        labels.append("[m]")
        idx += 1
    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=7[out]")
    mix = RUN_PUBLIC / "mix.mp3"
    sh("ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters), "-map", "[out]", "-t", f"{t:.3f}", "-ar", SR, "-c:a", "libmp3lame", "-b:a", "192k", mix)
    shutil.rmtree(work)

    timeline = {"audio": "run/mix.mp3", "music": (music.name if music else None), "sfx": sfx_events, "duration": round(t, 3), "beats": beats_t, "lines": lines_t}
    write_json(sp.parent / "timeline.json", timeline)
    write_json(OUT / "props.json", {"story": story, "timeline": timeline, "watermark": env("WATERMARK", "JoinTrip.lk")})
    log(f"[voice] engine={args.engine} narrator={NARRATOR_VOICE} model={GEMINI_MODEL}: {t:.1f}s, {len(lines_t)} lines, {len(sfx_events)} sfx, music={bool(music)}")


if __name__ == "__main__":
    main()
