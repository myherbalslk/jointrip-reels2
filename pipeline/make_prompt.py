"""Build Claude's prompt. usage: make_prompt.py <date> [new|revise] [feedback_file]"""
import datetime as dt
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import ROOT, today  # noqa: E402

date = sys.argv[1] if len(sys.argv) > 1 else today()
mode = sys.argv[2] if len(sys.argv) > 2 else "new"
fb_file = sys.argv[3] if len(sys.argv) > 3 else ""
feedback = pathlib.Path(fb_file).read_text(encoding="utf-8").strip() if fb_file and pathlib.Path(fb_file).exists() else ""
out = f"content/{date}/story.json"
weekday = dt.date.fromisoformat(date).strftime("%A")

if mode == "revise":
    text = (ROOT / "prompts" / "revise_story.md").read_text(encoding="utf-8")
else:
    text = (ROOT / "prompts" / "daily_story.md").read_text(encoding="utf-8")
    if feedback:
        text += (
            "\n\n## The owner REJECTED the previous script for today\n"
            f"Owner's words: \"{feedback}\"\n"
            f"Read the rejected version in {out} (if it exists) to understand what NOT to do, then write a completely different story to the same file.\n"
            "Before writing, update `prompts/learned_feedback.md` with any general lesson from this rejection (see the rules in that file)."
        )
import json  # noqa: E402

eps = []
try:
    eps = json.loads((ROOT / "content" / "episodes.json").read_text(encoding="utf-8"))[-40:]
except Exception:
    pass
if eps and mode != "revise":
    text += "\n\n## Themes already used (FORBIDDEN as a main idea – pick something completely different)\n"
    for e in reversed(eps):
        th = ", ".join(e.get("themes") or []) or "(no themes recorded)"
        text += f"- {e.get('date')}: {th} — {e.get('topic') or e.get('summary', '')[:120]}\n"
try:
    rej = json.loads((ROOT / "content" / "rejected.json").read_text(encoding="utf-8"))[-30:]
except Exception:
    rej = []
if rej and mode != "revise":
    text += "\n## Ideas the owner REJECTED (never use these themes either)\n"
    for e in reversed(rej):
        text += f"- {', '.join(e.get('themes') or [])} — {e.get('topic', '')} (reason: {e.get('reason', '')[:100]})\n"
print(text.replace("{{DATE}}", date).replace("{{OUT}}", out).replace("{{WEEKDAY}}", weekday).replace("{{FEEDBACK}}", feedback))
