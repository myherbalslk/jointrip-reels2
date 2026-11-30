"""Send the story script to Telegram for approval (with ✅ / 🔄 buttons).
Usage: python pipeline/script_message.py content/<date>/story.json <version> [note]"""
from __future__ import annotations

import json
import pathlib
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import env, log, read_json  # noqa: E402

ARC = {"hook": "🎣 HOOK", "rising": "📈 RISING ACTION", "conflict": "💥 CONFLICT", "comeback": "🔁 COMEBACK", "payoff": "🏆 PAYOFF"}


def format_script(story: dict, version: int, note: str = "") -> str:
    cast = story.get("cast", {})
    chars = sum(len(l["text"]) for b in story["beats"] for l in b["lines"])
    out = [f"📝 SCRIPT FOR APPROVAL – {story.get('date')} (version {version})", f"🎬 {story.get('title_si', '')}"]
    if story.get("series"):
        out.append(f"📺 {story['series']} · EP {story.get('episode', '')}")
    out.append(f"⏱️ ~{round(chars / 11)} s · {len(story['beats'])} scenes · hook: {story.get('hook_type', '')}")
    if note:
        out.append(f"🛠️ {note}")
    last_arc = None
    for b in story["beats"]:
        if b["arc"] != last_arc:
            out.append("")
            out.append(ARC.get(b["arc"], b["arc"].upper()))
            last_arc = b["arc"]
        for l in b["lines"]:
            if l["speaker"] == "narrator":
                out.append(f"🎙️ {l['text']}")
            else:
                c = cast.get(l["speaker"], {})
                name = c.get("name_si") or c.get("name") or l["speaker"]
                mood = f" ({l['mood']})" if l.get("mood") else ""
                out.append(f"🗣️ {name}{mood}: “{l['text']}”")
    out += ["", f"📋 {story.get('description', '')}", " ".join(story.get("hashtags", [])), "",
            "👉 Reply with feedback to change it (Sinhala or English) – I learn from every comment.",
            "   Or press ✅ Approve to make the video, 🔄 New story for a different one."]
    return "\n".join(out)


def send(text: str):
    token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
    if not (token and chat):
        print(text)
        return
    kb = json.dumps({"inline_keyboard": [[{"text": "✅ Approve", "callback_data": "approve"}, {"text": "🔄 New story", "callback_data": "new"}]]})
    chunks = [text[i : i + 3900] for i in range(0, len(text), 3900)]
    for i, ch in enumerate(chunks):
        params = {"chat_id": chat, "text": ch, "disable_web_page_preview": "true"}
        if i == len(chunks) - 1:
            params["reply_markup"] = kb
        try:
            urllib.request.urlopen(f"https://api.telegram.org/bot{token}/sendMessage", urllib.parse.urlencode(params).encode(), timeout=30)
        except Exception as e:
            log("[script_message]", e)


if __name__ == "__main__":
    story = read_json(pathlib.Path(sys.argv[1]))
    send(format_script(story, int(sys.argv[2]) if len(sys.argv) > 2 else 1, sys.argv[3] if len(sys.argv) > 3 else ""))
