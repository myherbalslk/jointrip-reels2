"""Read messages you sent to your Telegram bot and turn them into instructions.

  any text      -> added to content/ideas.md (Claude uses the oldest idea next)
  /pause        -> stop daily posting (creates content/PAUSED)
  /resume       -> start again
  /dryrun on|off-> render + send to Telegram only, no uploads
  /status       -> reply with current state

Only messages from TELEGRAM_CHAT_ID are accepted.
"""
from __future__ import annotations

import json
import pathlib
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import CONTENT, env, log, tg_message, today  # noqa: E402

OFFSET = CONTENT / ".tg_offset"
IDEAS = CONTENT / "ideas.md"
PAUSED = CONTENT / "PAUSED"
DRYRUN = CONTENT / "DRYRUN"


def main() -> None:
    token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
    if not (token and chat):
        log("[inbox] telegram not configured")
        return
    offset = int(OFFSET.read_text()) if OFFSET.exists() else 0
    q = urllib.parse.urlencode({"offset": offset, "timeout": 0})
    with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/getUpdates?{q}", timeout=30) as r:
        updates = json.loads(r.read()).get("result", [])
    replies = []
    for u in updates:
        offset = max(offset, u["update_id"] + 1)
        msg = u.get("message") or {}
        if str(msg.get("chat", {}).get("id")) != str(chat):
            continue
        text = (msg.get("text") or "").strip()
        if not text:
            continue
        low = text.lower()
        if low.startswith("/pause"):
            PAUSED.write_text(today())
            replies.append("⏸️ Paused. Send /resume to continue.")
        elif low.startswith("/resume"):
            PAUSED.unlink(missing_ok=True)
            replies.append("▶️ Resumed daily posting.")
        elif low.startswith("/dryrun"):
            if "off" in low:
                DRYRUN.unlink(missing_ok=True)
                replies.append("🚀 Dry-run OFF – videos will be uploaded.")
            else:
                DRYRUN.write_text(today())
                replies.append("🧪 Dry-run ON – videos only sent here, not uploaded.")
        elif low.startswith("/status"):
            n = IDEAS.read_text().count("\n- ") if IDEAS.exists() else 0
            replies.append(f"Status: {'PAUSED' if PAUSED.exists() else 'running'}, dry-run: {'on' if DRYRUN.exists() else 'off'}, ideas waiting: {n}")
        elif low.startswith("/"):
            replies.append("Commands: /pause /resume /dryrun on|off /status — or just send a video idea.")
        elif len(text) < 12:
            replies.append("🤔 That's too short to be a video idea. Send a sentence describing the story idea.")
        else:
            with IDEAS.open("a", encoding="utf-8") as f:
                if f.tell() == 0:
                    f.write("# Ideas queue (from Telegram)\n")
                f.write(f"\n- [{today()}] {text}")
            replies.append(f"💡 Idea saved: {text[:80]}")
    OFFSET.write_text(str(offset))
    if replies:
        tg_message("\n".join(replies))


if __name__ == "__main__":
    main()
