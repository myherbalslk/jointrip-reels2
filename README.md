# JoinTrip Reels 🚐

Fully automatic daily **Sinhala animated story shorts**: flat 2D cartoon characters in a lit 3D world
(CC0 Kenney + KayKit models, ink outlines, soft shadows, depth of field, bloom, colour grade), one-word captions,
a fast Sinhala narrator, synthesized sound effects. Stories follow the conflict arc
(hook → rising action → conflict → comeback → payoff). Written by Claude, posted to YouTube Shorts /
Facebook Reels / TikTok, daily analytics in Telegram, and each new video is planned from previous analytics.

👉 **Start here: [SETUP.md](SETUP.md)** · Script format: **[docs/REEL_JSON_GUIDE.md](docs/REEL_JSON_GUIDE.md)**

| Folder | What |
|---|---|
| `prompts/daily_story.md` | Claude's brief: brand, cast, rules, viral formula |
| `remotion/src/v2/` | renderer: `toon.ts` (2D characters), `locations.tsx` (8 sets), `camera.ts`, `Post.tsx` (ink/DOF/bloom/grade), `ReelV2.tsx` |
| `remotion/public/models/` | CC0 3D models (Kenney, KayKit) |
| `pipeline/` | `validate_v2.py`, `voice_v2.py` (voice + word timings + SFX + music mix), `publish.py`, `analytics.py`, Telegram |
| `content/<date>/` | each day's story.json, timeline, publish result |
| `content/posts.json` | every published video + ids |
| `analytics/` | `report.md` (latest numbers), `strategy.md` (Claude's learnings) |
| `.github/workflows/` | `daily-reel.yml` (6 PM SL), `daily-report.yml` (8:30 AM SL) |
