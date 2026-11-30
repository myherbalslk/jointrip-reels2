# JoinTrip Reels 🚐

**Sinhala animated story reels from your own scripts.** You write a reel script as JSON (with the master prompt in
claude.ai or by hand), send it to your Telegram bot, and the system renders it: flat 2D cartoon characters in a lit 3D world,
Sinhala narration (Google Gemini, free), captions, music and sound effects. You watch it in Telegram and press Upload to
post it to Facebook (or all platforms).

👉 **Start here: [SETUP.md](SETUP.md)** · Script format: **[docs/REEL_JSON_GUIDE.md](docs/REEL_JSON_GUIDE.md)**

| Folder | What |
|---|---|
| `prompts/MASTER_PROMPT.md` | paste into claude.ai to write a script + reel JSON |
| `docs/REEL_JSON_GUIDE.md`, `templates/` | the reel JSON format and examples |
| `remotion/src/v2/` | renderer: `toon.ts` (2D characters), `locations.tsx` (8 sets), `camera.ts`, `Post.tsx` (ink/DOF/bloom/grade), `ReelV2.tsx` |
| `remotion/public/models/` | CC0 3D models (Kenney, KayKit) |
| `pipeline/` | `validate_v2.py`, `voice_v2.py` (voice + word timings + SFX + music mix), `publish.py`, `analytics.py`, Telegram |
| `content/<date>/` | each day's story.json, timeline, publish result |
| `content/posts.json` | every published video + ids |
| `analytics/` | `report.md` (latest numbers) |
| `.github/workflows/` | `daily-reel.yml` (6 PM SL), `daily-report.yml` (8:30 AM SL) |
