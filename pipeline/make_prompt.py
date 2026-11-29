"""Fill prompts/daily_story.md with today's values and print it."""
import datetime as dt
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import ROOT, today  # noqa: E402

date = sys.argv[1] if len(sys.argv) > 1 else today()
out = f"content/{date}/story.json"
weekday = dt.date.fromisoformat(date).strftime("%A")
text = (ROOT / "prompts" / "daily_story.md").read_text(encoding="utf-8")
print(text.replace("{{DATE}}", date).replace("{{OUT}}", out).replace("{{WEEKDAY}}", weekday))
