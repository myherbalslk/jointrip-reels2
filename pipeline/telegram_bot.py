"""Telegram bot for hand-written reel scripts (checked every few minutes by .github/workflows/bot.yml).

You send:                          Bot does:
  /start                      -> menu keyboard (Master prompt, How to send a script, Sounds, Characters, Status, Help)
  a .json file / pasted JSON  -> checks it, saves content/<id>/story.json and STARTS RENDERING automatically
  (video arrives with)        -> ✅ Approve → Post to Facebook · 🌍 Post everywhere · 🔁 Render again · 🗑 Discard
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
AUTO: list[dict] = []  # renders started automatically when a valid script arrives


def tg(method: str, **params):
    files = params.pop("files", None)
    try:
        r = requests.post(f"{API}/{method}", data=params, files=files, timeout=120)
        return r.json()
    except Exception as e:
        log(f"[bot] {method} failed: {e}")
        return {}


MENU = {
    "📋 Master prompt": "/prompt",
    "📝 How to send a script": "/howto",
    "🔊 Sounds": "/sounds",
    "👥 Characters": "/characters",
    "📊 Status": "/status",
    "❓ Help": "/help",
}
MAIN_KEYBOARD = json.dumps({
    "keyboard": [["📋 Master prompt", "📝 How to send a script"], ["🔊 Sounds", "👥 Characters"], ["📊 Status", "❓ Help"]],
    "resize_keyboard": True,
    "is_persistent": True,
})


def say(text: str, buttons: list[list[tuple[str, str]]] | None = None, menu: bool = False):
    params = {"chat_id": CHAT, "text": text[:4000], "disable_web_page_preview": "true"}
    if buttons:
        params["reply_markup"] = json.dumps({"inline_keyboard": [[{"text": t, "callback_data": d} for t, d in row] for row in buttons]})
    elif menu:
        params["reply_markup"] = MAIN_KEYBOARD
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
    set_state(rid, status="rendering")
    AUTO.append({"action": "generate", "id": rid})
    msg += "\n\n🎬 Rendering started automatically (about 6–10 min). The video will arrive here for your approval."
    say(msg, menu=True)


ALIASES = {"/prompts": "/prompt", "/masterprompt": "/prompt", "/sound": "/sounds", "/character": "/characters",
           "/templates": "/template", "/menu": "/start", "/statuses": "/status"}


def cmd(text: str):
    low = text.lower().split()[0].split("@")[0]
    low = ALIASES.get(low, low)
    if low in ("/start", "/help", "/menu"):
        tg("setMyCommands", commands=json.dumps([
            {"command": "start", "description": "Show the menu"},
            {"command": "prompt", "description": "Get the master prompt for ChatGPT / Claude"},
            {"command": "sounds", "description": "Meme sound library"},
            {"command": "characters", "description": "Saved characters"},
            {"command": "status", "description": "Recent reels"},
            {"command": "template", "description": "Example JSON files"},
        ]))
        say("🎬 Reel studio\n\n"
            "1️⃣ Tap 📋 Master prompt → paste it into ChatGPT (or Claude) and write your story.\n"
            "2️⃣ Approve the script there and ask for the JSON.\n"
            "3️⃣ Send the JSON here (paste it, or send a .json file).\n"
            "4️⃣ I check it and start rendering automatically (~6–10 min).\n"
            "5️⃣ The video comes here → tap ✅ Approve to post on Facebook.\n\n"
            "Use the buttons below any time 👇", menu=True)
    elif low == "/howto":
        say("📝 Sending a script\n\n• In ChatGPT: after you approve the script, say “json දෙන්න”.\n"
            "• Copy ChatGPT's whole answer and paste it here – I find the JSON inside it.\n"
            "• Long answer (over ~4000 characters)? Save it as reel.json and send the file.\n"
            "• If something is wrong I tell you exactly what – paste my message back to ChatGPT to fix it.\n\n"
            "Need examples? /template", menu=True)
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
        say("✍️ Next: paste the prompt into ChatGPT (or Claude), write your story, approve it there and ask for the JSON "
            "(“json දෙන්න”). Then send the JSON here – rendering starts automatically.", menu=True)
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
        say("🔊 Meme sounds (" + str(len(lib)) + "):\n" + ", ".join(lib) + f"\n\nBuilt-in effects: {built}\n\n"
            "Add your own: /addsound name <myinstants link or search words> | <what it is>",
            [[("▶️ Listen to all", "snd:test"), ("🇱🇰 Find Sinhala sounds", "snd:lk")]])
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
        say("Unknown command. Use the buttons below 👇 or /help", menu=True)


def main(updates_override: list | None = None, poll_timeout: int = 0) -> list[dict] | None:
    actions: list[dict] = []
    if not (TOKEN and CHAT):
        log("[bot] telegram not configured")
        write_json(ACTIONS, actions)
        return
    offset = int(OFFSET.read_text()) if OFFSET.exists() else 0
    if updates_override is not None:  # instant mode: one update pushed by the Cloudflare relay (webhook)
        updates = updates_override
    else:
        resp = tg("getUpdates", offset=offset, timeout=poll_timeout)
        if resp.get("error_code") == 409:  # a webhook is active -> instant mode handles everything
            log("[bot] webhook active – polling skipped")
            write_json(ACTIONS, [])
            return None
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
            if kind == "snd":
                if rid == "test":
                    ACTIONS_EXTRA.append({"action": "sounds", "args": ["-f", "action=preview", "-f", "name="]})
                    say("🔊 Sending all sounds to you in a few minutes…")
                elif rid == "lk":
                    ACTIONS_EXTRA.append({"action": "sounds", "args": ["-f", "action=discover-lk"]})
                    say("🇱🇰 Looking for Sri Lankan / Sinhala sounds… you'll get them here to listen.")
                continue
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
                say(f"✅ Approved! Posting {rid} to {'Facebook' if platforms == 'facebook' else 'all connected platforms'}… (1–3 min)")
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
        if text in MENU:
            cmd(MENU[text])
        elif text.startswith("/"):
            cmd(text)
        elif "{" in text and "}" in text and ('"beats"' in text or '"cast"' in text or "“beats”" in text):
            handle_script(text)
        else:
            say("I'm waiting for a reel script (JSON). Tap 📋 Master prompt to write one in ChatGPT, or ❓ Help.", menu=True)
    if updates_override is None:
        OFFSET.write_text(str(offset))
    actions += AUTO + ACTIONS_EXTRA
    AUTO.clear()
    ACTIONS_EXTRA.clear()
    write_json(ACTIONS, actions)
    log(f"[bot] {len(updates)} updates, actions: {actions}")
    _LAST_COUNT["n"] = len(updates)
    return actions if updates else []


def run_actions(actions: list[dict]):
    """Start the render / upload / sound workflows (needs GH_TOKEN in the environment)."""
    import subprocess

    for a in actions:
        if a["action"] == "generate":
            c = ["gh", "workflow", "run", "daily-reel.yml", "-f", "mode=approved", "-f", f"date={a['id']}"]
        elif a["action"] == "upload":
            c = ["gh", "workflow", "run", "publish-reel.yml", "-f", f"id={a['id']}", "-f", f"platforms={a['platforms']}", "-f", f"run_id={a['run_id']}"]
        elif a["action"] == "sounds":
            c = ["gh", "workflow", "run", "sounds.yml"] + a["args"]
        else:
            continue
        log(" ".join(c))
        subprocess.run(c, check=False)


def commit_push(msg: str = "bot: telegram updates"):
    import subprocess

    sh = lambda *c: subprocess.run(list(c), check=False, capture_output=True, text=True)
    try:
        from build_prompt import build
        build()
    except Exception as e:
        log(f"[bot] prompt build: {e}")
    sh("git", "add", "content", "prompts/MASTER_PROMPT.md")
    if sh("git", "diff", "--cached", "--quiet").returncode != 0:
        sh("git", "commit", "-qm", msg)
        for _ in range(5):
            sh("git", "pull", "-q", "--rebase")
            if sh("git", "push", "-q").returncode == 0:
                break


def listen(max_seconds: int, idle_seconds: int):
    """Conversation mode: once a message arrives, keep answering instantly (long polling) until the chat has been
    quiet for idle_seconds or max_seconds have passed. Exits at once if there is nothing to do."""
    import time

    start = time.time()
    last_activity = None
    while time.time() - start < max_seconds:
        acts = main(poll_timeout=0 if last_activity is None else 50)
        if acts is None:  # webhook active – the relay handles messages
            return
        if _had_updates():
            last_activity = time.time()
            run_actions(acts)
            write_json(ACTIONS, [])  # already started here – the workflow's later step must not start them again
            commit_push()
        if last_activity is None:  # nothing waiting at start -> done
            return
        if time.time() - last_activity > idle_seconds:
            log("[bot] chat quiet – stopping listener")
            return


_LAST_COUNT = {"n": 0}


def _had_updates() -> bool:
    n = _LAST_COUNT["n"]
    _LAST_COUNT["n"] = 0
    return n > 0


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--listen":
        listen(int(sys.argv[2]) if len(sys.argv) > 2 else 1800, int(sys.argv[3]) if len(sys.argv) > 3 else 600)
    elif len(sys.argv) > 2 and sys.argv[1] == "--update-file":
        upd = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding="utf-8") or "null")
        main([upd] if upd else [])
    else:
        main()
