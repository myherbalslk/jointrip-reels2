"""Send today's video + links to Telegram (so you can also post to TikTok by hand)."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import read_json, tg_message, tg_video  # noqa: E402

d = pathlib.Path(sys.argv[1])
story = read_json(d / "story.json", {})
pub = read_json(d / "publish.json", {}) or {}
res, err = pub.get("results", {}), pub.get("errors", {})

lines = [f"🎬 {story.get('title_si', '')}", f"Format: {story.get('format')} · Hook: {story.get('hook_type')} · {len(story.get('beats', []))} beats", ""]
if pub.get("dry_run"):
    lines.append("🧪 Dry-run: nothing uploaded.")
for name in ("youtube", "facebook", "tiktok"):
    if name in res:
        r = res[name]
        extra = r.get("url") or (f"sent to TikTok app inbox – open TikTok and post the draft" if r.get("mode") == "inbox" else f"publish id {r.get('publish_id')}")
        lines.append(f"✅ {name}: {extra}")
    elif name in err:
        lines.append(f"❌ {name}: {err[name][:200]}")
    else:
        lines.append(f"➖ {name}: not connected")
lines += ["", "📋 Caption to copy:", story.get("description", ""), " ".join(story.get("hashtags", []))]
caption = "\n".join(lines)
tg_video(d / "reel.mp4", story.get("title_si", ""))
tg_message(caption)
