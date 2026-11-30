"""Generate Sinhala voice samples from several engines and send them to Telegram to compare.

Engines:
  - Microsoft neural (edge-tts): Sameera (male) / Thilini (female), natural + our old pitch-shifted settings
  - Google Gemini TTS (needs GEMINI_API_KEY from https://aistudio.google.com/apikey – free tier)

Usage: python pipeline/voice_samples.py
"""
from __future__ import annotations

import asyncio
import base64
import os
import pathlib
import subprocess
import sys
import time

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import env, log, tg_message  # noqa: E402

TEXT = (
    "එක මනුස්සයෙක් GPS එකට අභියෝග කරලා, මුළු van එකම පැය හතරක් කැලේ නැති කළා. "
    "සුනිල් අයියා අවුරුදු තිහක් van එළවපු කෙනෙක්. "
    "ඒත් පැයකින් පාර ඉවර වුණා. ඉස්සරහ තිබ්බේ ගඟක් විතරයි!"
)
STYLE = "Read this Sinhala story aloud like an energetic, warm Sri Lankan YouTube storyteller. Natural spoken Sinhala, clear pronunciation, fast but clear pace, slight excitement:"

OUT = pathlib.Path("voice_samples")
OUT.mkdir(exist_ok=True)


def to_mp3(src: pathlib.Path, dst: pathlib.Path, raw_pcm: bool = False):
    args = ["ffmpeg", "-y", "-loglevel", "error"]
    if raw_pcm:
        args += ["-f", "s16le", "-ar", "24000", "-ac", "1"]
    args += ["-i", str(src), "-af", "loudnorm=I=-16:TP=-1.5", "-b:a", "160k", str(dst)]
    subprocess.check_call(args)


async def edge(voice: str, rate: str, pitch: str, out: pathlib.Path):
    import edge_tts

    await edge_tts.Communicate(TEXT, voice, rate=rate, pitch=pitch).save(str(out))


def gemini(voice: str, model: str, out: pathlib.Path) -> bool:
    key = env("GEMINI_API_KEY")
    if not key:
        return False
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    body = {
        "contents": [{"parts": [{"text": f"{STYLE}\n{TEXT}"}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
    }
    for attempt in range(3):
        r = requests.post(url, params={"key": key}, json=body, timeout=180)
        if r.status_code == 429:
            log(f"[gemini] rate limited, waiting ({voice})")
            time.sleep(25 + attempt * 20)
            continue
        if not r.ok:
            log(f"[gemini] {model}/{voice} failed {r.status_code}: {r.text[:300]}")
            return False
        try:
            data = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
        except (KeyError, IndexError):
            log(f"[gemini] no audio: {r.text[:300]}")
            return False
        pcm = out.with_suffix(".pcm")
        pcm.write_bytes(base64.b64decode(data))
        to_mp3(pcm, out, raw_pcm=True)
        return True
    return False


def send_audio(path: pathlib.Path, caption: str):
    token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
    if not (token and chat):
        log("no telegram; sample saved at", path)
        return
    with open(path, "rb") as f:
        r = requests.post(
            f"https://api.telegram.org/bot{token}/sendAudio",
            data={"chat_id": chat, "caption": caption, "title": caption[:60], "performer": "Voice test"},
            files={"audio": (path.name, f, "audio/mpeg")},
            timeout=120,
        )
    if not r.ok:
        log("[telegram]", r.text[:200])


def main():
    samples: list[tuple[pathlib.Path, str]] = []

    edge_set = [
        ("A", "si-LK-SameeraNeural", "+0%", "+0Hz", "Microsoft Sameera (male) – natural"),
        ("B", "si-LK-SameeraNeural", "+10%", "+0Hz", "Microsoft Sameera (male) – natural, 10% faster"),
        ("C", "si-LK-SameeraNeural", "+12%", "+0Hz", "Microsoft Sameera – OLD setting used in your reel (for comparison)"),
        ("D", "si-LK-ThiliniNeural", "+5%", "+0Hz", "Microsoft Thilini (female) – natural"),
    ]
    for tag, v, rate, pitch, label in edge_set:
        raw = OUT / f"{tag}.raw.mp3"
        try:
            asyncio.run(edge(v, rate, pitch, raw))
            mp3 = OUT / f"{tag}.mp3"
            to_mp3(raw, mp3)
            samples.append((mp3, f"{tag}: {label}"))
        except Exception as e:
            log(f"[edge] {tag} failed: {e}")

    models = [m.strip() for m in env("GEMINI_TTS_MODELS", "gemini-2.5-flash-preview-tts,gemini-2.5-pro-preview-tts").split(",")]
    gem_set = [
        ("G1", "Charon", "male, informative, deep"),
        ("G2", "Puck", "male, upbeat"),
        ("G3", "Fenrir", "male, excitable"),
        ("G4", "Orus", "male, firm"),
        ("G5", "Algenib", "male, gravelly"),
        ("G6", "Iapetus", "male, clear"),
        ("G7", "Sadachbia", "male, lively"),
        ("G8", "Achird", "male, friendly"),
        ("G9", "Kore", "female, firm"),
        ("G10", "Aoede", "female, breezy"),
    ]
    if env("GEMINI_API_KEY"):
        model = models[0]
        for tag, voice, desc in gem_set:
            mp3 = OUT / f"{tag}.mp3"
            ok = gemini(voice, model, mp3)
            if not ok and len(models) > 1:
                model = models[1]
                ok = gemini(voice, model, mp3)
            if ok:
                samples.append((mp3, f"{tag}: Google Gemini '{voice}' ({desc}) – {model}"))
            time.sleep(7)  # stay under free-tier per-minute limits
    else:
        log("GEMINI_API_KEY not set – skipping Gemini samples")

    tg_message(
        "🎙️ Sinhala voice test – same text in every sample.\n"
        "Listen and reply in chat with the best one (e.g. 'G3') – the code letter is in each caption.\n"
        + ("" if env("GEMINI_API_KEY") else "⚠️ Gemini samples skipped: add the GEMINI_API_KEY secret and run again.")
    )
    for path, cap in samples:
        send_audio(path, cap)
    log(f"sent {len(samples)} samples")


if __name__ == "__main__":
    main()
