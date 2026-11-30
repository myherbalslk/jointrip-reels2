"""Build prompts/MASTER_PROMPT.md from the template + the CURRENT saved characters and meme sound library.
Usage: python pipeline/build_prompt.py   (prints the output path)"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import ROOT  # noqa: E402

TEMPLATE = ROOT / "prompts" / "MASTER_PROMPT_TEMPLATE.md"
OUT = ROOT / "prompts" / "MASTER_PROMPT.md"


def characters_block() -> str:
    try:
        chars = json.loads((ROOT / "content" / "characters.json").read_text(encoding="utf-8"))
    except Exception:
        chars = {}
    if not chars:
        return "  (none yet – define new characters fully)"
    rows = []
    for cid, c in chars.items():
        look = c.get("look", {})
        bits = [look.get("bottom", ""), look.get("hat", ""), look.get("hair", ""), look.get("facial", "")]
        look_txt = ", ".join(b for b in bits if b and b != "none")
        rows.append(f"  - `{cid}` – {c.get('name_si') or c.get('name', cid)}: {c.get('personality', '')[:90]}"
                    + (f" (looks: {look_txt})" if look_txt else ""))
    return "\n".join(rows)


def sounds_block() -> str:
    try:
        lib = json.loads((ROOT / "assets" / "sounds.json").read_text(encoding="utf-8"))
    except Exception:
        lib = {}
    rows = []
    for name, v in lib.items():
        if name.startswith("_"):
            continue
        desc = v.get("desc") or ", ".join(t for t in v.get("tags", []) if t != "custom") or v.get("query", "")
        rows.append(f"  - `{name}` – {desc}")
    return "\n".join(rows) if rows else "  (none yet)"


def build() -> pathlib.Path:
    t = TEMPLATE.read_text(encoding="utf-8")
    now = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d %H:%M")
    body = t.replace("{{CHARACTERS}}", characters_block()).replace("{{SOUNDS}}", sounds_block())
    old = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
    strip = lambda x: "\n".join(l for l in x.splitlines() if not l.startswith("<!-- Generated"))
    if strip(old) != strip(body.replace("{{GENERATED}}", now)):  # only rewrite when sounds/characters changed
        OUT.write_text(body.replace("{{GENERATED}}", now), encoding="utf-8")
    return OUT


if __name__ == "__main__":
    print(build())
