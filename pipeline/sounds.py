"""Meme sound library (myinstants.com).

The repository stores only names + links (assets/sounds.json). Audio files are downloaded on GitHub when needed
into .cache/sounds/ (not committed), normalised and trimmed.

Usage:
  python pipeline/sounds.py fetch <story.json>        download every library sound the story uses
  python pipeline/sounds.py resolve-all               find the mp3 link for every entry (updates sounds.json)
  python pipeline/sounds.py preview [names...]        send sounds to Telegram to listen (default: all)
  python pipeline/sounds.py discover-lk               list Sri Lankan / Sinhala sounds on myinstants in Telegram
  python pipeline/sounds.py add <name> <link|search words>
"""
from __future__ import annotations

import html
import json
import pathlib
import re
import subprocess
import sys
import time
import urllib.parse

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import ROOT, env, log, tg_message  # noqa: E402

MANIFEST = ROOT / "assets" / "sounds.json"
CACHE = ROOT / ".cache" / "sounds"
SITE = "https://www.myinstants.com"
UA = {"User-Agent": "Mozilla/5.0 (reel-generator)"}
MAX_SECONDS = 6.0


def load() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}


def save(m: dict):
    MANIFEST.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def names() -> list[str]:
    return [k for k in load() if not k.startswith("_")]


def _get(url: str) -> str:
    r = requests.get(url, headers=UA, timeout=30)
    r.raise_for_status()
    return r.text


def parse_buttons(page: str) -> list[tuple[str, str]]:
    """[(title, absolute mp3 url)] from a myinstants listing / search page."""
    out = []
    for block in re.split(r'<div class="instant"', page)[1:]:
        m = re.search(r"play\('([^']+\.mp3)'", block)
        if not m:
            continue
        t = re.search(r'class="instant-link[^"]*"[^>]*>([^<]+)<', block) or re.search(r'title="Play ([^"]+?) sound"', block)
        title = html.unescape(t.group(1).strip()) if t else pathlib.Path(m.group(1)).stem
        out.append((title, urllib.parse.urljoin(SITE, m.group(1))))
    return out


def search(query: str) -> list[tuple[str, str]]:
    return parse_buttons(_get(f"{SITE}/en/search/?name={urllib.parse.quote_plus(query)}"))


def resolve(value: str) -> str | None:
    """value = direct mp3 url, a myinstants 'instant' page link, or search words -> mp3 url"""
    value = value.strip()
    if value.lower().endswith(".mp3"):
        return value
    if value.startswith("http"):
        m = re.search(r"play\('([^']+\.mp3)'", _get(value)) or re.search(r'href="([^"]+\.mp3)"', _get(value))
        return urllib.parse.urljoin(SITE, m.group(1)) if m else None
    res = search(value)
    if not res:
        return None
    # pick the result whose title best matches the search words (not blindly the first one)
    q = set(re.findall(r"[a-z0-9]+", value.lower()))

    def score(item):
        words = set(re.findall(r"[a-z0-9]+", item[0].lower() + " " + item[1].lower()))
        return len(q & words) / max(1, len(q))

    best = max(enumerate(res[:15]), key=lambda iv: (score(iv[1]), -iv[0]))[1]
    return best[1]


def resolve_all():
    m = load()
    for k, v in m.items():
        if k.startswith("_") or v.get("url"):
            continue
        try:
            v["url"] = resolve(v["query"])
            log(f"[sounds] {k}: {v['url']}")
        except Exception as e:
            log(f"[sounds] {k}: {e}")
        time.sleep(0.5)
    save(m)


def fetch_one(name: str) -> pathlib.Path | None:
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / f"{name}.wav"
    if out.exists():
        return out
    m = load()
    entry = m.get(name)
    if not entry:
        return None
    url = entry.get("url")
    try:
        if not url:
            url = resolve(entry.get("query", name))
            if url:
                entry["url"] = url
                save(m)
        if not url:
            log(f"[sounds] {name}: not found")
            return None
        raw = CACHE / f"{name}.src"
        raw.write_bytes(requests.get(url, headers=UA, timeout=60).content)
        # trim long clips, normalise loudness, mono 44.1k
        subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-t", str(MAX_SECONDS),
                               "-af", "loudnorm=I=-16:TP=-1.5,afade=t=out:st=%.2f:d=0.25" % (MAX_SECONDS - 0.25),
                               "-ar", "44100", "-ac", "1", str(out)])
        raw.unlink(missing_ok=True)
        return out
    except Exception as e:
        log(f"[sounds] {name} failed: {e}")
        return None


def used_in(story: dict) -> set[str]:
    lib = set(names())
    used = set()
    for b in story.get("beats", []):
        for s in b.get("sfx", []) or []:
            n = s.get("name") if isinstance(s, dict) else s
            if n in lib:
                used.add(n)
        for ln in b.get("lines", []):
            v = ln.get("sfx")
            for n in (v if isinstance(v, list) else [v] if v else []):
                if n in lib:
                    used.add(n)
    return used


def send_audio(path: pathlib.Path, title: str, caption: str):
    token, chat = env("TELEGRAM_BOT_TOKEN"), env("TELEGRAM_CHAT_ID")
    if not (token and chat):
        return
    mp3 = path.with_suffix(".mp3")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(path), "-b:a", "128k", str(mp3)])
    with open(mp3, "rb") as f:
        requests.post(f"https://api.telegram.org/bot{token}/sendAudio",
                      data={"chat_id": chat, "title": title, "performer": "meme sound", "caption": caption[:1000]},
                      files={"audio": (mp3.name, f, "audio/mpeg")}, timeout=120)


def preview(only: list[str]):
    todo = only or names()
    tg_message(f"🔊 Meme sound library – {len(todo)} sounds. Use the name in your reel JSON, e.g. \"sfx\": [\"{todo[0]}\"]")
    for n in todo:
        p = fetch_one(n)
        if p:
            send_audio(p, n, f"{n}  →  \"sfx\": [\"{n}\"]")
        else:
            tg_message(f"❌ {n}: not found on myinstants – change it with /addsound {n} <link or search words>")
        time.sleep(1)


def discover_lk():
    found: dict[str, str] = {}
    pages = [f"{SITE}/en/index/lk/"] + [f"{SITE}/en/search/?name={urllib.parse.quote_plus(q)}" for q in ("sinhala", "sri lanka", "lankan", "aiyo", "machan")]
    for url in pages:
        try:
            for title, mp3 in parse_buttons(_get(url)):
                found.setdefault(title, mp3)
        except Exception as e:
            log(f"[discover] {url}: {e}")
    items = list(found.items())[:40]
    if not items:
        tg_message("❌ Could not read Sri Lankan sounds from myinstants.")
        return
    tg_message("🇱🇰 Sri Lankan / Sinhala sounds on myinstants (top %d). Listen, then add the ones you like:\n"
               "/addsound <short_name> <the mp3 link below>" % len(items))
    CACHE.mkdir(parents=True, exist_ok=True)
    for i, (title, mp3) in enumerate(items, 1):
        p = CACHE / f"lk_{i}.src"
        try:
            p.write_bytes(requests.get(mp3, headers=UA, timeout=60).content)
            w = CACHE / f"lk_{i}.wav"
            subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", str(p), "-t", "8", "-ar", "44100", "-ac", "1", str(w)])
            send_audio(w, title[:60], f"{i}. {title}\nTo add (rename lk_{i} if you like):\n/addsound lk_{i} {mp3} | {title}")
        except Exception as e:
            log(f"[discover] {title}: {e}")
        time.sleep(1)


def add(name: str, value: str) -> str:
    desc = ""
    if " | " in value:
        value, desc = [x.strip() for x in value.split(" | ", 1)]
    name = re.sub(r"[^a-z0-9_]", "_", name.lower()).strip("_")[:30]
    if not name:
        return "❌ Give a short name, e.g. /addsound ammo_shock <link>"
    url = resolve(value)
    if not url:
        return f"❌ Nothing found for “{value}”."
    m = load()
    m[name] = {"query": value if not value.startswith("http") else "", "url": url, "tags": ["custom"], "desc": desc or value[:60]}
    save(m)
    (CACHE / f"{name}.wav").unlink(missing_ok=True)
    p = fetch_one(name)
    if p:
        send_audio(p, name, f"✅ Added “{name}”. Use it: \"sfx\": [\"{name}\"]")
    try:
        from build_prompt import build
        build()
    except Exception as e:
        log(f"[sounds] prompt rebuild failed: {e}")
    return f"✅ Sound “{name}” saved. It's now in the master prompt – send /prompt to copy the new version."


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "fetch":
        story = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding="utf-8"))
        for n in sorted(used_in(story)):
            log(f"[sounds] {n}: {'ok' if fetch_one(n) else 'MISSING'}")
    elif cmd == "resolve-all":
        resolve_all()
    elif cmd == "preview":
        preview(sys.argv[2:])
    elif cmd == "discover-lk":
        discover_lk()
    elif cmd == "add":
        print(add(sys.argv[2], " ".join(sys.argv[3:])))
    else:
        print(__doc__)
