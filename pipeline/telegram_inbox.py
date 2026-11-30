"""Read what you sent to the Telegram bot and decide what to do.

While a script is waiting for approval (content/PENDING exists):
  ✅ button / "approve" / "ok" / "හරි" / "👍"   -> approve -> video is generated
  🔄 button / "new" / "/new"                 -> throw away, write a completely new story
  any other text                             -> feedback: Claude rewrites the script and LEARNS from it
When nothing is pending:
  text (12+ characters)  -> saved as a story idea (content/ideas.md)
Always:
  /pause /resume /dryrun on|off /status

The decision is written to content/.inbox_action.json for the workflow:
  {"action": "approve" | "revise" | "new" | "none", "date": "...", "feedback": "..."}
Only messages from TELEGRAM_CHAT_ID are accepted.
"""
from __future__ import annotations

import json
import pathlib
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import CONTENT, env, log, read_json, tg_message, today, write_json  # noqa: E402

OFFSET = CONTENT / ".tg_offset"
IDEAS = CONTENT / "ideas.md"
PAUSED = CONTENT / "PAUSED"
DRYRUN = CONTENT / "DRYRUN"
PENDING = CONTENT / "PENDING"  # json: {"date": ..., "version": n}
ACTION = CONTENT / ".inbox_action.json"

APPROVE_WORDS = {"approve", "approved", "ok", "okay", "yes", "හරි", "ඔව්", "👍", "✅", "go", "done", "/approve"}
NEW_WORDS = {"new", "/new", "reject", "/reject", "🔄", "අලුත් එකක්"}


def api(token: str, method: str, params: dict):
    data = urllib.parse.urlencode(params).encode()
    try:
        with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/{method}", data, timeout=30) as r:
            return json.loads(r.read())
    except Exception as e:
        log(f"[inbox] {method} failed: {e}")
        return {}


def main() -> None:
    token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
    action = {"action": "none"}
    if not (token and chat):
        log("[inbox] telegram not configured")
        write_json(ACTION, action)
        return
    pending = read_json(PENDING, None)
    offset = int(OFFSET.read_text()) if OFFSET.exists() else 0
    updates = api(token, "getUpdates", {"offset": offset, "timeout": 0}).get("result", [])
    replies: list[str] = []
    feedback: list[str] = []
    for u in updates:
        offset = max(offset, u["update_id"] + 1)
        # inline button presses
        cq = u.get("callback_query")
        if cq:
            if str(cq.get("message", {}).get("chat", {}).get("id")) != str(chat):
                continue
            api(token, "answerCallbackQuery", {"callback_query_id": cq["id"], "text": "Got it 👍"})
            data = cq.get("data", "")
            if pending and data.startswith("approve"):
                action = {"action": "approve", "date": pending["date"]}
            elif pending and data.startswith("new"):
                action = {"action": "new", "date": pending["date"], "feedback": "Owner pressed 'New story' – write a completely different story."}
            continue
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
            replies.append("▶️ Resumed.")
        elif low.startswith("/dryrun"):
            if "off" in low:
                DRYRUN.unlink(missing_ok=True)
                replies.append("🚀 Dry-run OFF – approved videos will be uploaded.")
            else:
                DRYRUN.write_text(today())
                replies.append("🧪 Dry-run ON – videos only sent here, not uploaded.")
        elif low.startswith("/status"):
            n = IDEAS.read_text().count("\n- ") if IDEAS.exists() else 0
            replies.append(
                f"Status: {'PAUSED' if PAUSED.exists() else 'running'} · dry-run: {'on' if DRYRUN.exists() else 'off'} · "
                f"ideas waiting: {n} · script waiting for approval: {pending['date'] + ' v' + str(pending.get('version', 1)) if pending else 'none'}"
            )
        elif pending and low in APPROVE_WORDS:
            action = {"action": "approve", "date": pending["date"]}
        elif pending and low in NEW_WORDS:
            action = {"action": "new", "date": pending["date"], "feedback": "Owner asked for a completely different story."}
        elif pending and not low.startswith("/"):
            feedback.append(text)
        elif low.startswith("/"):
            replies.append("Commands: /pause /resume /dryrun on|off /status. When a script is waiting: reply with feedback, or press ✅ / 🔄.")
        elif len(text) < 12:
            replies.append("🤔 Too short for a story idea – send a full sentence.")
        else:
            with IDEAS.open("a", encoding="utf-8") as f:
                if f.tell() == 0:
                    f.write("# Ideas queue (from Telegram)\n")
                f.write(f"\n- [{today()}] {text}")
            replies.append(f"💡 Idea saved: {text[:80]}")

    if feedback and action["action"] == "none" and pending:
        action = {"action": "revise", "date": pending["date"], "feedback": "\n".join(feedback)}
        replies.append("✍️ Feedback received – rewriting the script and learning from it. New version in a few minutes.")
    elif feedback and action["action"] == "new":
        action["feedback"] += " Also: " + " ".join(feedback)
    if action["action"] == "approve":
        replies.append("✅ Approved! Generating the video now (about 25–35 min).")
    elif action["action"] == "new":
        replies.append("🔄 Writing a completely new story…")

    OFFSET.write_text(str(offset))
    write_json(ACTION, action)
    if replies:
        tg_message("\n".join(replies))
    log(f"[inbox] action={action['action']}")


if __name__ == "__main__":
    main()
