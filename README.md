# JoinTrip Reels 🚐

Fully automatic daily **Sinhala 3D animated reels** for JoinTrip.lk — written by Claude, voiced in Sinhala,
rendered in 3D, posted to YouTube Shorts / Facebook Reels / TikTok, with daily analytics in Telegram.
Each new video is planned from the analytics of previous videos.

👉 **Start here: [SETUP.md](SETUP.md)**

| Folder | What |
|---|---|
| `prompts/daily_story.md` | Claude's brief: brand, cast, rules, viral formula |
| `remotion/` | 3D renderer (Remotion + three.js): characters, Sri Lanka sets, Sinhala captions, phone app screens |
| `pipeline/` | voice (`tts.py`), upload (`publish.py`), analytics, Telegram |
| `content/<date>/` | each day's story.json, timeline, publish result |
| `content/posts.json` | every published video + ids |
| `analytics/` | `report.md` (latest numbers), `strategy.md` (Claude's learnings) |
| `.github/workflows/` | `daily-reel.yml` (6 PM SL), `daily-report.yml` (8:30 AM SL) |
