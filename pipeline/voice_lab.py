"""Voice lab: generate Sinhala samples with Google Gemini TTS, then let a Gemini Pro model LISTEN to each
sample, transcribe it and judge pronunciation. Sends a ranked report + the best clips to Telegram.

Needs GEMINI_API_KEY. Optional: GEMINI_TTS_MODEL, GEMINI_JUDGE_MODEL to force models.
Usage: python pipeline/voice_lab.py
"""
from __future__ import annotations

import base64
import difflib
import json
import pathlib
import re
import subprocess
import sys
import time

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import env, log, tg_message  # noqa: E402
from sinhala_text import to_sinhala_script  # noqa: E402

API = "https://generativelanguage.googleapis.com/v1beta"
KEY = env("GEMINI_API_KEY", required=True)
OUT = pathlib.Path("voice_samples")
OUT.mkdir(exist_ok=True)

TEXT = (
    "එක මනුස්සයෙක් GPS එකට අභියෝග කරලා, මුළු van එකම පැය හතරක් කැලේ නැති කළා. "
    "සුනිල් අයියා අවුරුදු තිහක් van එළවපු කෙනෙක්. "
    "\"අයියා, GPS එක දාමුද?\" "
    "\"GPS? මේ පාරවල් ඔක්කොම මගේ ඔලුවේ තියෙන්නේ!\" "
    "ඒත් පැයකින් පාර ඉවර වුණා. ඉස්සරහ තිබ්බේ ගඟක් විතරයි. Phone signal එකත් නෑ!"
)

DIRECTOR = (
    "You are a native Sri Lankan voice actor narrating a funny Sinhala YouTube Short. "
    "Speak ONLY Sinhala exactly as written, with natural colloquial Sri Lankan pronunciation and rhythm "
    "(not Hindi or Tamil accent). Energetic, warm storyteller, fast but every word clear. "
    "Quoted lines are characters: act them with emotion. Read the following text:"
)

VOICES = [
    ("Charon", "male · informative"),
    ("Orus", "male · firm"),
    ("Fenrir", "male · excitable"),
    ("Puck", "male · upbeat"),
    ("Iapetus", "male · clear"),
    ("Algenib", "male · gravelly"),
    ("Achird", "male · friendly"),
    ("Sadachbia", "male · lively"),
    ("Kore", "female · firm"),
    ("Aoede", "female · breezy"),
]


def call(model: str, body: dict, timeout=(20, 300)) -> dict | None:
    for attempt in range(5):
        try:
            r = requests.post(f"{API}/models/{model}:generateContent", params={"key": KEY}, json=body, timeout=timeout)
        except requests.RequestException as e:  # timeouts / dropped connections -> retry
            wait = 10 + attempt * 15
            log(f"[{model}] network error ({type(e).__name__}), retry in {wait}s")
            time.sleep(wait)
            continue
        if r.status_code in (429, 500, 502, 503, 504):
            wait = 15 + attempt * 20
            log(f"[{model}] {r.status_code}, retry in {wait}s")
            time.sleep(wait)
            continue
        if not r.ok:
            log(f"[{model}] {r.status_code}: {r.text[:300]}")
            return None
        return r.json()
    return None


def list_models() -> list[dict]:
    out, token = [], None
    while True:
        params = {"key": KEY, "pageSize": 200}
        if token:
            params["pageToken"] = token
        r = requests.get(f"{API}/models", params=params, timeout=60).json()
        out += r.get("models", [])
        token = r.get("nextPageToken")
        if not token:
            return out


def version_key(name: str):
    nums = [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)", name)]
    return (nums[0] if nums else 0, "pro" in name, "preview" not in name)


def pick_models():
    models = list_models()
    names = [m["name"].split("/")[-1] for m in models if "generateContent" in m.get("supportedGenerationMethods", [])]
    tts = sorted([n for n in names if "tts" in n], key=version_key, reverse=True)
    judges = sorted(
        [n for n in names if "pro" in n and not any(x in n for x in ("tts", "image", "live", "embedding", "audio", "computer"))],
        key=version_key,
        reverse=True,
    )
    tts_model = env("GEMINI_TTS_MODEL") or (tts[0] if tts else "gemini-2.5-pro-preview-tts")
    judge = env("GEMINI_JUDGE_MODEL") or (judges[0] if judges else "gemini-2.5-pro")
    return tts_model, tts, judge


def tts(model: str, voice: str, text: str, out: pathlib.Path) -> bool:
    body = {
        "contents": [{"parts": [{"text": f"{DIRECTOR}\n\n{text}"}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
    }
    r = call(model, body)
    if not r:
        return False
    try:
        data = r["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
    except (KeyError, IndexError):
        log(f"[tts] no audio for {voice}: {json.dumps(r)[:300]}")
        return False
    pcm = out.with_suffix(".pcm")
    pcm.write_bytes(base64.b64decode(data))
    subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", str(pcm),
                           "-af", "loudnorm=I=-16:TP=-1.5", "-b:a", "160k", str(out)])
    pcm.unlink()
    return True


JUDGE_PROMPT = """You are a strict native Sinhala (Sri Lanka) speech reviewer.
1. Transcribe the audio EXACTLY as heard, in Sinhala script (write English loanwords in Sinhala script too). Do not correct mistakes.
2. Compare with the intended script below. List every word that is mispronounced, skipped, added, has wrong stress, or sounds foreign/robotic.
3. Rate: pronunciation accuracy 1-10, naturalness (sounds like a real Sri Lankan) 1-10, storytelling energy 1-10.
Intended script:
{script}
Answer ONLY as JSON: {{"transcript": "...", "issues": ["word – problem", ...], "pronunciation": n, "naturalness": n, "energy": n}}"""


def judge(model: str, mp3: pathlib.Path, script: str) -> dict:
    body = {
        "contents": [{"parts": [
            {"inlineData": {"mimeType": "audio/mp3", "data": base64.b64encode(mp3.read_bytes()).decode()}},
            {"text": JUDGE_PROMPT.format(script=script)},
        ]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
    }
    r = call(model, body)
    if not r:
        return {}
    try:
        txt = r["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(txt)
    except Exception:
        log("[judge] parse failed")
        return {}


def norm(s: str) -> str:
    return re.sub(r"[\s\.,!?\"'“”‘’\-–:;]", "", s)


def similarity(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()


def send_audio(path: pathlib.Path, caption: str):
    token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
    if not (token and chat):
        return
    try:
      with open(path, "rb") as f:
        requests.post(f"https://api.telegram.org/bot{token}/sendAudio",
                      data={"chat_id": chat, "caption": caption[:1000], "title": path.stem, "performer": "Voice lab"},
                      files={"audio": (path.name, f, "audio/mpeg")}, timeout=120)
    except requests.RequestException as e:
        log(f"[telegram] {path.name} not sent: {e}")


def main():
    tts_model, all_tts, judge_model = pick_models()
    log(f"TTS models available: {all_tts}\nusing TTS={tts_model} judge={judge_model}")
    variants = {"mix": TEXT, "si": to_sinhala_script(TEXT)}
    log("Sinhala-script version:\n" + variants["si"])

    results = []
    for voice, desc in VOICES:
        for vk, text in variants.items():
            mp3 = OUT / f"{voice}_{vk}.mp3"
            try:
                if not tts(tts_model, voice, text, mp3):
                    continue
                j = judge(judge_model, mp3, variants["si"])
            except Exception as e:  # never lose the whole run for one sample
                log(f"[lab] {voice}/{vk} skipped: {e}")
                continue
            acc = similarity(j.get("transcript", ""), variants["si"]) if j else 0
            score = acc * 10 * 0.4 + (j.get("pronunciation", 0) * 0.3 + j.get("naturalness", 0) * 0.2 + j.get("energy", 0) * 0.1)
            results.append({"voice": voice, "desc": desc, "variant": vk, "file": str(mp3), "accuracy": round(acc * 100, 1),
                            "pron": j.get("pronunciation"), "nat": j.get("naturalness"), "energy": j.get("energy"),
                            "issues": j.get("issues", [])[:6], "transcript": j.get("transcript", ""), "score": round(score, 2)})
            log(f"{voice}/{vk}: acc {acc:.2%} pron {j.get('pronunciation')} nat {j.get('naturalness')}")
            pathlib.Path("voice_samples/report.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
            time.sleep(3)

    results.sort(key=lambda r: r["score"], reverse=True)
    pathlib.Path("voice_samples/report.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")

    lines = [f"🎙️ Sinhala voice lab\nTTS model: {tts_model}\nJudge (listens + transcribes): {judge_model}",
             "variant mix = English words as-is, si = English words written in Sinhala script", "",
             "🏆 Ranking (accuracy = how exactly the words were spoken):"]
    for i, r in enumerate(results, 1):
        lines.append(f"{i}. {r['voice']} [{r['variant']}] ({r['desc']}) – accuracy {r['accuracy']}% · pron {r['pron']}/10 · natural {r['nat']}/10 · energy {r['energy']}/10")
    if results:
        lines += ["", "⚠️ Problems heard in the top sample:"] + ([f" • {x}" for x in results[0]["issues"]] or [" none"])
    else:
        lines.append("No samples could be generated – check the workflow log.")
    tg_message("\n".join(lines))
    for r in results[:6]:
        cap = (f"#{results.index(r) + 1} {r['voice']} [{r['variant']}] – {r['desc']}\n"
               f"accuracy {r['accuracy']}% · pron {r['pron']} · natural {r['nat']} · energy {r['energy']}\n"
               f"issues: {'; '.join(r['issues'][:4]) or 'none'}")
        send_audio(pathlib.Path(r["file"]), cap)
    log(f"done: {len(results)} samples judged")


if __name__ == "__main__":
    main()
