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
print(text.replace("{{DATE}}", date).replace("{{OUT}}", out).replace("{{WEEKDAY}}", weekday).replace("{{FEEDBACK}}", feedback))
