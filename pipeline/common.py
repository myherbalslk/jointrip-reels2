"""Shared helpers: paths, json IO, env, Telegram."""
from __future__ import annotations

import datetime as dt
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
ANALYTICS = ROOT / "analytics"
REMOTION = ROOT / "remotion"
RUN_PUBLIC = REMOTION / "public" / "run"
OUT = REMOTION / "out"
POSTS_FILE = CONTENT / "posts.json"  # every published video + platform ids


def today() -> str:
    # Sri Lanka time (UTC+5:30)
    return (dt.datetime.utcnow() + dt.timedelta(hours=5, minutes=30)).date().isoformat()


def day_dir(date: str | None = None) -> pathlib.Path:
    d = CONTENT / (date or today())
    d.mkdir(parents=True, exist_ok=True)
    return d


def read_json(path: pathlib.Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def write_json(path: pathlib.Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def env(name: str, default: str | None = None, required: bool = False) -> str | None:
    v = os.environ.get(name, "").strip() or default
    if required and not v:
        raise SystemExit(f"Missing required secret/env: {name}")
    return v


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ----------------------------------------------------------------- telegram
def _tg(method: str, data: dict, files: dict | None = None):
    token = env("TELEGRAM_BOT_TOKEN")
    if not token:
        log("[telegram] no token, skipping")
        return None
    url = f"https://api.telegram.org/bot{token}/{method}"
    if files:
        import requests  # only needed for multipart

        r = requests.post(url, data=data, files=files, timeout=300)
        if not r.ok:
            log("[telegram]", r.status_code, r.text[:300])
        return r.json() if r.ok else None
    body = urllib.parse.urlencode(data).encode()
    try:
        with urllib.request.urlopen(url, body, timeout=60) as resp:
            return json.loads(resp.read())
    except Exception as e:  # never break the pipeline because of telegram
        log("[telegram] error", e)
        return None


def tg_message(text: str) -> None:
    chat = env("TELEGRAM_CHAT_ID")
    if not chat:
        return
    # Telegram limit 4096 chars
    for i in range(0, len(text), 3900):
        _tg("sendMessage", {"chat_id": chat, "text": text[i : i + 3900], "disable_web_page_preview": "true"})


def tg_video(path: pathlib.Path, caption: str = "") -> None:
    chat = env("TELEGRAM_CHAT_ID")
    if not chat or not path.exists():
        return
    if path.stat().st_size > 49 * 1024 * 1024:
        tg_message(f"Video too big for Telegram ({path.stat().st_size // 1e6} MB). Download it from the GitHub Actions artifact.")
        return
    with open(path, "rb") as f:
        _tg("sendVideo", {"chat_id": chat, "caption": caption[:1000], "supports_streaming": "true"}, files={"video": f})
