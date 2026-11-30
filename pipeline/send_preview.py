"""After rendering: send the reel to Telegram with Upload / Discard buttons and remember the run id.
Usage: python pipeline/send_preview.py content/<id> <github_run_id> <run_url>"""
import json
import pathlib
import sys

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import env, read_json, write_json  # noqa: E402

d = pathlib.Path(sys.argv[1])
run_id, run_url = sys.argv[2], sys.argv[3]
rid = d.name
story = read_json(d / "story.json", {}) or {}
s = read_json(d / "state.json", {}) or {}
s.update(status="rendered", run_id=run_id)
write_json(d / "state.json", s)

token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
kb = json.dumps({"inline_keyboard": [
    [{"text": "✅ Approve → Post to Facebook", "callback_data": f"up:{rid}"}],
    [{"text": "🌍 Post everywhere", "callback_data": f"all:{rid}"}, {"text": "🔁 Render again", "callback_data": f"regen:{rid}"}],
    [{"text": "🗑 Discard", "callback_data": f"del:{rid}"}],
]})
caption = f"🎬 {story.get('title_si', '')}\nid {rid}\n👀 Watch it, then tap ✅ to post on Facebook.\n\n{story.get('description', '')}\n{' '.join(story.get('hashtags', []))}"[:1000]
video = d / "reel.mp4"
if token and chat:
    sent = False
    if video.exists() and video.stat().st_size < 49 * 1024 * 1024:
        with open(video, "rb") as f:
            r = requests.post(f"https://api.telegram.org/bot{token}/sendVideo",
                              data={"chat_id": chat, "caption": caption, "supports_streaming": "true", "reply_markup": kb},
                              files={"video": f}, timeout=300)
        sent = r.ok
    if not sent:
        requests.post(f"https://api.telegram.org/bot{token}/sendMessage",
                      data={"chat_id": chat, "text": caption + f"\n\n(Video too large for Telegram – download: {run_url})", "reply_markup": kb}, timeout=60)
