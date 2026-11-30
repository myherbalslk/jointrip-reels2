# JoinTrip Reels – setup guide (about 1–2 hours, one time)

Everything runs free on **GitHub Actions**.

**Daily flow with your approval:**
```
8:31 AM  Claude (Opus) writes the Sinhala script → sent to Telegram with [✅ Approve] [🔄 New story]
any time  you reply with feedback → Claude rewrites it and saves your taste as rules (prompts/learned_feedback.md)
          you press ✅ → the video is generated and posted (~30 min)
```
Telegram is checked every 10 minutes (Approval watcher). Approved scripts are kept in `content/approved/` as examples.
Everything you ever said is logged in `content/feedback_log.json`.

Details of the video run:

```
5:15 PM SL ─► Telegram inbox (your ideas / commands)
           ─► analytics from YouTube + Facebook + TikTok
           ─► Claude (your Pro plan) writes a new conflict-arc story using what worked best
           ─► Sinhala narrator + character voices (free), sound effects, music, -14 LUFS mix
           ─► 3D render split over 4 parallel jobs (~8–15 min)
           ─► upload: YouTube Shorts + Facebook Reels + TikTok (≈ 6 PM)
           ─► video + links + caption sent to your Telegram
8:30 AM SL  ─► daily analytics report to Telegram
```

All keys go to: **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**.
Do the steps in this order. Each platform is optional: if its secrets are missing it is simply skipped.

---

## 1. Claude (writes the stories) – required
On your computer (needs Node.js 18+):
```bash
npm install -g @anthropic-ai/claude-code
```
```bash
claude setup-token
```
Log in with your Claude Pro account. Copy the token it prints → secret **`CLAUDE_CODE_OAUTH_TOKEN`**.
(1 story per day uses a small part of your Pro limit.)

## 2. Telegram (reports + video + control) – required
1. In Telegram open **@BotFather** → `/newbot` → pick a name → copy the token → secret **`TELEGRAM_BOT_TOKEN`**.
2. Send any message (e.g. "hi") to your new bot.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser → find `"chat":{"id":123456789` → secret **`TELEGRAM_CHAT_ID`**.

Bot commands you can send any time:
| Message | Effect |
|---|---|
| any text, e.g. `Kasun forgets his bag in Ella episode` | saved as an idea; used in the next video |
| `/pause` / `/resume` | stop / start daily posting |
| `/dryrun on` / `/dryrun off` | render + send to Telegram only (no uploads) – good for the first week |
| `/status` | current state |

(Commands are read when the workflow runs: 8:30 AM and 6 PM.)

## 2b. Google Gemini voice (Sinhala narrator) – FREE
The voice uses Gemini's **free tier** (no card needed). The whole script is spoken in ONE request per video, so the free
daily limit is enough. The key must come from a project **without billing** (a billing project with no credits fails with "402"):
1. https://aistudio.google.com/apikey → **Create API key** → choose **"Create API key in new project"**.
2. Do NOT add billing to that project.
3. Put the key in the secret **`GEMINI_API_KEY`** (replace the old one).
Don't run the Voice lab often on a free key – it uses ~40 requests.
Narrator = **Algenib** on `gemini-2.5-flash-preview-tts` (chosen in the voice lab). Change with repository variables
`NARRATOR_VOICE` / `GEMINI_TTS_MODEL`. If Gemini fails, the Microsoft voice is used automatically for that line.
Compare voices any time: Actions → **Voice lab** → Run workflow.

## 3. First test (before connecting social media)
GitHub → **Actions** tab → **Daily reel** → **Run workflow** → tick **dry_run** → Run.
After ~10 minutes the video arrives in Telegram. Tick **skip_claude** too if you only want to test rendering.

## 4. YouTube
1. https://console.cloud.google.com → create project "jointrip-reels".
2. **APIs & Services → Library** → enable **YouTube Data API v3** and **YouTube Analytics API**.
3. **OAuth consent screen** → External → fill app name + your email → add yourself as test user →
   then click **Publish app** ("In production"). *Important: in "Testing" mode the token expires after 7 days.*
4. **Credentials → Create credentials → OAuth client ID → Desktop app** → download JSON → save as `client_secret.json`.
5. On your computer:
   ```bash
   pip install google-auth-oauthlib
   ```
   ```bash
   python tools/get_youtube_token.py
   ```
   Log in with the channel's Google account. Copy the 3 values → secrets **`YT_CLIENT_ID`**, **`YT_CLIENT_SECRET`**, **`YT_REFRESH_TOKEN`**.

⚠️ **Google rule:** videos uploaded by a new, *unaudited* API project are forced to **private**.
Apply (free) for the audit: https://support.google.com/youtube/contact/yt_api_form ("YouTube API Services – Audit and Quota Extension").
Until approved, videos upload as private and you make them public in YouTube Studio with 1 click (the Telegram message has the link).

## 5. Facebook Page (Reels)
1. https://developers.facebook.com → **Create app** → type **Business**.
2. Add a privacy policy URL (e.g. `https://jointrip.lk/privacy`) and switch the app to **Live** (posts from apps in development mode are only visible to you).
3. **Tools → Graph API Explorer** → choose your app → add permissions:
   `pages_show_list, pages_read_engagement, pages_manage_posts, read_insights, publish_video, business_management`
   → **Generate Access Token** → choose the JoinTrip page.
4. On your computer:
   ```bash
   python tools/get_facebook_token.py <APP_ID> <APP_SECRET> <TOKEN_FROM_EXPLORER>
   ```
   Copy → secrets **`FB_PAGE_ID`**, **`FB_PAGE_TOKEN`** (this page token does not expire).

## 6. TikTok
TikTok is the strictest platform:
1. https://developers.tiktok.com → create app → add **Login Kit** + **Content Posting API** →
   scopes `user.info.basic, user.info.stats, video.upload, video.publish, video.list` → add redirect URI `https://jointrip.lk/`.
2. ```bash
   python tools/get_tiktok_token.py <CLIENT_KEY> <CLIENT_SECRET> https://jointrip.lk/
   ```
   → secrets **`TIKTOK_CLIENT_KEY`**, **`TIKTOK_CLIENT_SECRET`**, **`TIKTOK_REFRESH_TOKEN`**.
3. Default mode is **inbox**: the video lands in your TikTok app as a draft notification → open TikTok, add a trending sound, post (30 seconds of work, and trending sounds help reach).
   After TikTok approves your app (audit), set repository **variable** `TIKTOK_MODE=direct` and `TIKTOK_PRIVACY=PUBLIC_TO_EVERYONE` for full auto posting.
4. TikTok rotates refresh tokens. Create a GitHub fine-grained token with *Secrets: read/write* on this repo → secret **`GH_PAT`** so the workflow can save the new token automatically.

If you skip TikTok API: the video + caption come to Telegram every day → save → post in TikTok.

## 7. Optional
- **Background music**: put royalty-free mp3s (YouTube Studio → Audio Library) in `assets/music/`. One is picked at random at 10% volume.
- **Repository variables** (Settings → Variables): `YT_PRIVACY` (public/unlisted/private), `TTS_ENGINE` (edge/piper), `TIKTOK_MODE`.
- **Change posting time**: edit the `cron` line in `.github/workflows/daily-reel.yml` (times are UTC; SL = UTC+5:30).
- **Change the brand/story rules**: edit `prompts/daily_story.md` – that is Claude's whole brief.
- **Characters & memory**: `content/characters.json` (permanent cast – edit looks/voices/personalities here) and
  `content/episodes.json` (what happened in every episode). Both update automatically each day.
- **Preview animation locally**: `cd remotion && npm i && npm run studio`.

## Cost
| Item | Cost |
|---|---|
| GitHub Actions | free. Public repo = unlimited minutes. Private repo = 2,000 min/month free; this uses ~40–60 min/day (4 parallel render jobs), so a **public repo is recommended** (your keys stay secret in GitHub Secrets either way). |
| Claude | your existing Pro plan |
| Sinhala voices (edge-tts) + synthesized sound effects | free |
| 3D models (Kenney, KayKit) | CC0 – free for commercial use |
| Rendering (Remotion, open source) | free for individuals and companies up to 3 people – check remotion.dev/license if your team grows |
| YouTube / Facebook / TikTok / Telegram APIs | free |
