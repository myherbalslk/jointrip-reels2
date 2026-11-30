"""Telegram bot for hand-written reel scripts (checked every few minutes by .github/workflows/bot.yml).

You send:                          Bot does:
  a .json file / pasted JSON  -> checks it, saves content/<id>/story.json, replies [🎬 Generate reel] [🗑 Cancel]
  🎬 Generate reel            -> action "generate"  (workflow starts the render)
  📘 Upload to Facebook       -> action "upload" (facebook)
  🌍 Upload everywhere        -> action "upload" (all connected platforms)
  🗑 Cancel / Discard         -> marks the reel discarded
  /template  /help  /characters  /status

Actions for the workflow are written to content/.bot_actions.json:
  [{"action": "generate", "id": "..."}, {"action": "upload", "id": "...", "platforms": "facebook", "run_id": "..."}]
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import CONTENT, ROOT, env, log, read_json, write_json  # noqa: E402
from memory import load_characters  # noqa: E402
import reel_schema  # noqa: E402
from validate_v2 import fix  # noqa: E402

TOKEN = env("TELEGRAM_BOT_TOKEN")
CHAT = env("TELEGRAM_CHAT_ID")
API = f"https://api.telegram.org/bot{TOKEN}"
OFFSET = CONTENT / ".tg_offset"
ACTIONS = CONTENT / ".bot_actions.json"
ACTIONS_EXTRA: list[dict] = []


def tg(method: str, **params):
    files = params.pop("files", None)
    try:
        r = requests.post(f"{API}/{method}", data=params, files=files, timeout=120)
        return r.json()
    except Exception as e:
        log(f"[bot] {method} failed: {e}")
        return {}


def say(text: str, buttons: list[list[tuple[str, str]]] | None = None):
    params = {"chat_id": CHAT, "text": text[:4000], "disable_web_page_preview": "true"}
    if buttons:
        params["reply_markup"] = json.dumps({"inline_keyboard": [[{"text": t, "callback_data": d} for t, d in row] for row in buttons]})
    tg("sendMessage", **params)


def new_id() -> str:
    now = dt.datetime.utcnow() + dt.timedelta(hours=5, minutes=30)
    base = now.strftime("%Y-%m-%d-%H%M")
    rid, n = base, 2
    while (CONTENT / rid).exists():
        rid, n = f"{base}-{n}", n + 1
    return rid


def state(rid: str) -> dict:
    return read_json(CONTENT / rid / "state.json", {}) or {}


def set_state(rid: str, **kw):
    s = state(rid)
    s.update(kw)
    write_json(CONTENT / rid / "state.json", s)


def handle_script(text: str):
    story, err = reel_schema.parse(text)
    if err:
        say("❌ Could not read the script.\n" + err)
        return
    errors, warns = reel_schema.check(story)
    if errors:
        say("❌ Please fix these and send again:\n• " + "\n• ".join(errors[:15]) + ("\n\n⚠️ Also:\n• " + "\n• ".join(warns[:8]) if warns else ""))
        return
    rid = new_id()
    story["version"] = 2
    story["id"] = rid
    story["date"] = rid[:10]
    story["format"] = story.get("format") or "manual"
    (CONTENT / rid).mkdir(parents=True, exist_ok=True)
    fix(story)  # normalise values + saves new characters permanently
    write_json(CONTENT / rid / "story.json", story)
    set_state(rid, status="ready", received=rid)
    msg = f"✅ Script OK – id {rid}\n\n{reel_schema.summary(story)}"
    if warns:
        msg += "\n\n⚠️ Auto-fixed:\n• " + "\n• ".join(warns[:10])
    msg += "\n\nPress 🎬 to make the video (~25–35 min)."
    say(msg, [[("🎬 Generate reel", f"gen:{rid}"), ("🗑 Cancel", f"del:{rid}")]])


def cmd(text: str):
    low = text.lower().split()[0]
    if low in ("/start", "/help"):
        say("🎬 Reel bot\n\n1. Write your script as JSON (send /template for examples).\n"
            "2. Send it here as a .json file (or paste it).\n3. Press 🎬 Generate reel.\n"
            "4. Watch the video here, then 📘 Upload to Facebook or 🌍 Upload everywhere.\n\n"
            "Commands: /prompt /template /characters /sounds /status /help\nFull guide: docs/REEL_JSON_GUIDE.md in your GitHub repo.")
    elif low == "/template":
        for f in ("templates/reel_template.json", "templates/reel_minimal.json", "docs/REEL_JSON_GUIDE.md"):
            p = ROOT / f
            with open(p, "rb") as fh:
                tg("sendDocument", chat_id=CHAT, caption=p.name, files={"document": (p.name, fh)})
    elif low == "/prompt":
        from build_prompt import build

        path = build()
        with open(path, "rb") as fh:
            tg("sendDocument", chat_id=CHAT, files={"document": ("MASTER_PROMPT.md", fh)},
               caption="📋 Latest master prompt (with all current sounds + characters). Open → Select all → Copy → paste into "
                       "ChatGPT / Claude as the first message (or as Project / Custom GPT instructions).")
        if "text" in text.lower():
            body = path.read_text(encoding="utf-8")
            for i in range(0, len(body), 3800):
                say(body[i: i + 3800])
    elif low == "/sounds":
        try:
            from sounds import names
            lib = names()
        except Exception:
            lib = []
        built = "boom scratch slide_down slide_up drumroll sparkle boing pop ding whoosh impact riser tick"
        say("🔊 Meme sounds (use in JSON: \"sfx\": [\"vine_boom\"] in a scene, or \"sfx\": \"bruh\" on a line – plays right after it):\n"
            + ", ".join(lib) + f"\n\nBuilt-in effects: {built}\n\n/soundtest – listen to all · /lksounds – find Sinhala/Sri Lankan sounds · "
            "/addsound name <myinstants link or search words>")
    elif low == "/soundtest":
        ACTIONS_EXTRA.append({"action": "sounds", "args": ["-f", "action=preview", "-f", "name=" + " ".join(text.split()[1:])]})
        say("🔊 Sending the sounds to you in a few minutes…")
    elif low == "/lksounds":
        ACTIONS_EXTRA.append({"action": "sounds", "args": ["-f", "action=discover-lk"]})
        say("🇱🇰 Looking for Sri Lankan / Sinhala sounds on myinstants… you'll get them here to listen.")
    elif low == "/addsound":
        parts = text.split(maxsplit=2)
        if len(parts) < 3:
            say("Use: /addsound <short_name> <myinstants link or search words> | <what it is / when to use it>\n"
                "Example: /addsound ammo_shock https://www.myinstants.com/en/instant/.... | mother screaming in shock")
        else:
            ACTIONS_EXTRA.append({"action": "sounds", "args": ["-f", "action=add", "-f", f"name={parts[1]}", "-f", f"value={parts[2]}"]})
            say(f"➕ Adding sound “{parts[1]}”… you'll hear it here when it's ready.")
    elif low == "/characters":
        chars = load_characters()
        if not chars:
            say("No saved characters yet. Define one in a script's cast – it is saved automatically.")
            return
        lines = ["👥 Saved characters (use them with \"id\": {} in cast):"]
        for k, c in chars.items():
            lines.append(f"• {k} – {c.get('name_si') or c.get('name', '')}: {c.get('personality', '')[:70]}")
        say("\n".join(lines))
    elif low == "/status":
        rows = []
        for d in sorted([p for p in CONTENT.iterdir() if p.is_dir() and (p / "state.json").exists()], reverse=True)[:10]:
            s = read_json(d / "state.json", {})
            st = read_json(d / "story.json", {}) or {}
            rows.append(f"• {d.name}: {s.get('status')} – {st.get('title_si', '')[:40]}")
        say("📋 Recent reels:\n" + ("\n".join(rows) if rows else "none yet"))
    else:
        say("Unknown command. Try /help")


def main(updates_override: list | None = None):
    actions: list[dict] = []
    if not (TOKEN and CHAT):
        log("[bot] telegram not configured")
        write_json(ACTIONS, actions)
        return
    offset = int(OFFSET.read_text()) if OFFSET.exists() else 0
    if updates_override is not None:  # instant mode: one update pushed by the Cloudflare relay (webhook)
        updates = updates_override
    else:
        resp = tg("getUpdates", offset=offset, timeout=0)
        if resp.get("error_code") == 409:  # a webhook is active -> instant mode handles everything
            log("[bot] webhook active – polling skipped")
            write_json(ACTIONS, [])
            return
        updates = resp.get("result", [])
    for u in updates:
        offset = max(offset, u["update_id"] + 1)
        cq = u.get("callback_query")
        if cq:
            if str(cq.get("message", {}).get("chat", {}).get("id")) != str(CHAT):
                continue
            tg("answerCallbackQuery", callback_query_id=cq["id"], text="OK 👍")
            data = cq.get("data", "")
            kind, _, rid = data.partition(":")
            if not rid or not (CONTENT / rid).exists():
                say("⚠️ That reel no longer exists.")
                continue
            s = state(rid)
            if kind == "gen":
                if s.get("status") in ("rendering",):
                    say(f"⏳ {rid} is already being generated.")
                    continue
                set_state(rid, status="rendering")
                actions.append({"action": "generate", "id": rid})
                say(f"🎬 Generating reel {rid}… you'll get the video here in ~25–35 min.")
            elif kind in ("up", "all"):
                if not s.get("run_id"):
                    say(f"⚠️ {rid} has no rendered video yet.")
                    continue
                if s.get("status") in ("uploading", "published"):
                    say(f"ℹ️ {rid} is already {s['status']}.")
                    continue
                platforms = "facebook" if kind == "up" else "all"
                set_state(rid, status="uploading")
                actions.append({"action": "upload", "id": rid, "platforms": platforms, "run_id": s["run_id"]})
                say(f"⬆️ Uploading {rid} to {'Facebook' if platforms == 'facebook' else 'all connected platforms'}…")
            elif kind == "del":
                set_state(rid, status="discarded")
                say(f"🗑 {rid} discarded.")
            elif kind == "regen":
                set_state(rid, status="rendering")
                actions.append({"action": "generate", "id": rid})
                say(f"🔁 Generating {rid} again…")
            continue
        msg = u.get("message") or {}
        if str(msg.get("chat", {}).get("id")) != str(CHAT):
            continue
        doc = msg.get("document")
        if doc:
            if not doc.get("file_name", "").lower().endswith((".json", ".txt")):
                say("Please send the script as a .json file.")
                continue
            info = tg("getFile", file_id=doc["file_id"]).get("result", {})
            try:
                raw = requests.get(f"https://api.telegram.org/file/bot{TOKEN}/{info['file_path']}", timeout=60).content
                handle_script(raw.decode("utf-8-sig"))
            except Exception as e:
                say(f"❌ Could not download the file: {e}")
            continue
        text = (msg.get("text") or "").strip()
        if not text:
            continue
        if text.startswith("/"):
            cmd(text)
        elif "{" in text and "}" in text and ('"beats"' in text or '"cast"' in text or "“beats”" in text):
            handle_script(text)
        else:
            say("Send me a reel script as JSON (a .json file is best). /template gives you an example, /help explains everything.")
    if updates_override is None:
        OFFSET.write_text(str(offset))
    actions += ACTIONS_EXTRA
    write_json(ACTIONS, actions)
    log(f"[bot] {len(updates)} updates, actions: {actions}")


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--update-file":
        upd = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding="utf-8") or "null")
        main([upd] if upd else [])
    else:
        main()
