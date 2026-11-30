"""Long-term memory for the channel.

content/characters.json – every character ever used (look, voice, personality, catchphrase, appearances).
                          Existing characters are ALWAYS drawn the same way; new ones are saved for later.
content/episodes.json   – one short entry per published episode (summary, characters, cliffhanger),
                          so Claude can continue stories, call back to old jokes and avoid repeats.
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import CONTENT, read_json, write_json  # noqa: E402

CHARS = CONTENT / "characters.json"
EPISODES = CONTENT / "episodes.json"
KEEP_FIELDS = ("name", "name_si", "look", "voice", "personality", "catchphrase", "role", "relationships")


def load_characters() -> dict:
    return read_json(CHARS, {}) or {}


def merge_cast(story: dict, date: str) -> list[str]:
    """Make the story use the saved design of known characters; register new ones."""
    reg = load_characters()
    notes = []
    cast = story.get("cast") or {}
    for cid, c in list(cast.items()):
        c = c or {}
        if cid in reg:
            saved = reg[cid]
            for k in KEEP_FIELDS:
                if k in saved:
                    c[k] = saved[k]  # saved design wins -> characters never change
            notes.append(f"reused {cid}")
        else:
            if not c.get("look"):
                notes.append(f"{cid}: new character without look – default look used")
            reg[cid] = {k: c[k] for k in KEEP_FIELDS if k in c}
            reg[cid]["first_episode"] = date
            notes.append(f"NEW character saved: {cid}")
        reg[cid].setdefault("appearances", [])
        if date not in reg[cid]["appearances"]:
            reg[cid]["appearances"].append(date)
        cast[cid] = c
    story["cast"] = cast
    write_json(CHARS, reg)
    return notes


def add_episode(story: dict, folder: str, platforms: dict | None = None) -> None:
    eps = read_json(EPISODES, []) or []
    eps = [e for e in eps if e.get("folder") != folder]
    eps.append(
        {
            "date": story.get("date") or folder,
            "folder": folder,
            "title": story.get("title_si"),
            "format": story.get("format"),
            "series": story.get("series"),
            "episode": story.get("episode"),
            "topic": story.get("topic"),
            "hook": story["beats"][0]["lines"][0]["text"] if story.get("beats") else "",
            "characters": sorted((story.get("cast") or {}).keys()),
            "summary": story.get("summary", ""),
            "themes": [str(t).lower() for t in (story.get("themes") or [])],
            "cliffhanger": story.get("next_hint", ""),
            "published": sorted((platforms or {}).keys()),
        }
    )
    write_json(EPISODES, eps)
