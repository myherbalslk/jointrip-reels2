"""Check a hand-written reel script (JSON) and explain problems in plain words.

parse(text)            -> (story | None, error_message)
check(story)           -> (errors: list[str], warnings: list[str])   errors block generation, warnings are auto-fixed
summary(story)         -> short human summary for Telegram
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from memory import load_characters  # noqa: E402
from validate_v2 import (EXPRS, FX, LOCS, MOTIONS, MOVES, POSES, PROPS, SHOTS, TIMES)  # noqa: E402

def _library() -> set[str]:
    try:
        from sounds import names
        return set(names())
    except Exception:
        return set()


SFX = {"boom", "scratch", "slide_down", "slide_up", "drumroll", "sparkle", "boing", "pop", "ding", "whoosh", "impact", "riser", "tick", "thud"}


def parse(text: str):
    t = text.strip()
    # accept a whole chat answer: take the ```json block, or the outermost { … }
    m = re.search(r"```(?:json)?\s*(\{.*\})\s*```", t, re.S)
    if m:
        t = m.group(1)
    elif not t.startswith("{") and "{" in t and "}" in t:
        t = t[t.index("{"): t.rindex("}") + 1]
    t = t.replace("“", '"').replace("”", '"').replace("„", '"').replace("‘", "'").replace("’", "'")
    try:
        data = json.loads(t)
    except json.JSONDecodeError as e:
        lines = t.splitlines()
        near = lines[e.lineno - 1][max(0, e.colno - 30): e.colno + 10] if 0 < e.lineno <= len(lines) else ""
        return None, f"JSON format error at line {e.lineno}, column {e.colno}: {e.msg}.\nNear: …{near}…\nTip: check commas and quotes (https://jsonlint.com)."
    if not isinstance(data, dict):
        return None, "The script must be one JSON object { … }."
    return data, ""


def check(story: dict) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warns: list[str] = []
    saved = load_characters()
    if not str(story.get("title_si", "")).strip():
        errors.append("`title_si` is missing (the video title).")
    cast = story.get("cast")
    if not isinstance(cast, dict) or not cast:
        errors.append("`cast` is missing – add at least one character (or reuse a saved one like \"kasun\": {}).")
        cast = {}
    for cid, c in cast.items():
        if not re.fullmatch(r"[a-z][a-z0-9_]{0,24}", cid):
            errors.append(f"character id '{cid}' must be lowercase English letters/numbers (e.g. \"nuwan\").")
        if not c and cid not in saved:
            errors.append(f"character '{cid}' is not saved yet – give it a full definition with \"look\" (send /characters to see saved ones).")
        if c and cid not in saved and not isinstance(c.get("look"), dict):
            errors.append(f"new character '{cid}' needs a \"look\" (shirt, pants, hair …).")
        if c and cid in saved and c.get("look"):
            warns.append(f"'{cid}' is a saved character – the saved look is used (your look was ignored).")
    beats = story.get("beats")
    if not isinstance(beats, list) or not beats:
        errors.append("`beats` (the scenes) is missing or empty.")
        beats = []
    if len(beats) > 16:
        errors.append(f"{len(beats)} scenes – the maximum is 16.")
    chars = 0
    for i, b in enumerate(beats, 1):
        where = f"scene {i}"
        if not isinstance(b, dict):
            errors.append(f"{where} is not an object {{ … }}.")
            continue
        if b.get("location") not in LOCS:
            errors.append(f"{where}: location '{b.get('location')}' – use one of: {', '.join(sorted(LOCS))}.")
        if b.get("time") and b["time"] not in TIMES:
            warns.append(f"{where}: time '{b['time']}' unknown → day.")
        lines = b.get("lines") or []
        if not lines:
            errors.append(f"{where}: no `lines` – every scene needs at least one spoken line.")
        actor_ids = {a.get("id") for a in (b.get("actors") or []) if isinstance(a, dict)}
        for j, ln in enumerate(lines, 1):
            sp = ln.get("speaker", "narrator")
            if not str(ln.get("text", "")).strip():
                errors.append(f"{where}, line {j}: `text` is empty.")
            chars += len(str(ln.get("text", "")))
            if sp != "narrator" and sp not in cast:
                errors.append(f"{where}, line {j}: speaker '{sp}' is not in `cast`.")
            elif sp != "narrator" and sp not in actor_ids:
                warns.append(f"{where}: '{sp}' speaks but is not in `actors` – added to the scene automatically.")
        for a in b.get("actors") or []:
            if a.get("id") not in cast:
                errors.append(f"{where}: actor '{a.get('id')}' is not in `cast`.")
            if a.get("pose") and a["pose"] not in POSES:
                warns.append(f"{where}: pose '{a['pose']}' unknown → stand.")
            if a.get("expr") and a["expr"] not in EXPRS:
                warns.append(f"{where}: expr '{a['expr']}' unknown → neutral.")
        if len(b.get("actors") or []) > 4:
            warns.append(f"{where}: more than 4 actors – only the first 4 are shown.")
        for pr in b.get("props") or []:
            if pr.get("model") not in PROPS:
                warns.append(f"{where}: prop '{pr.get('model')}' unknown → removed.")
            if pr.get("motion") and pr["motion"] not in MOTIONS:
                warns.append(f"{where}: motion '{pr['motion']}' unknown → none.")
        cam = b.get("camera") or {}
        if cam.get("shot") and cam["shot"] not in SHOTS:
            warns.append(f"{where}: camera shot '{cam['shot']}' unknown → medium.")
        if cam.get("move") and cam["move"] not in MOVES:
            warns.append(f"{where}: camera move '{cam['move']}' unknown → push_in.")
        for f in b.get("fx") or []:
            if f not in FX:
                warns.append(f"{where}: fx '{f}' unknown → removed.")
        known = SFX | _library()
        for s in b.get("sfx") or []:
            n = s.get("name") if isinstance(s, dict) else s
            if n not in known:
                warns.append(f"{where}: sound '{n}' unknown → ignored (send /sounds for the list, /addsound to add).")
        for ln in lines:
            v = ln.get("sfx")
            for n in (v if isinstance(v, list) else [v] if v else []):
                if n not in known:
                    warns.append(f"{where}: sound '{n}' unknown → ignored (send /sounds for the list).")
    if beats and chars < 120:
        warns.append(f"Only {chars} characters of speech (~{chars // 11} s). Reels work best at 450–650 characters (45–60 s).")
    if chars > 1100:
        warns.append(f"{chars} characters of speech (~{chars // 11} s) – long for a reel; 450–650 is ideal.")
    if story.get("captions") and story["captions"] not in ("word", "line", "off"):
        warns.append("`captions` must be word, line or off → word.")
    return errors, warns


def summary(story: dict) -> str:
    beats = story.get("beats", [])
    chars = sum(len(l.get("text", "")) for b in beats for l in b.get("lines", []))
    locs = []
    for b in beats:
        if b.get("location") not in locs:
            locs.append(b.get("location"))
    cast = story.get("cast", {})
    names = [c.get("name_si") or c.get("name") or k for k, c in cast.items()]
    return (f"🎬 {story.get('title_si', '')}\n"
            f"⏱️ ~{round(chars / 11)} s · {len(beats)} scenes · captions: {story.get('captions', 'word')} · music: {story.get('music', 'generated')}\n"
            f"👥 {', '.join(names)}\n🌍 {', '.join(map(str, locs))}")


