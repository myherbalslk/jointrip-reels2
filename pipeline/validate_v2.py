"""Validate + auto-repair a version-2 story.json so small mistakes never break the render.
Usage: python pipeline/validate_v2.py content/<date>/story.json"""
from __future__ import annotations

import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import log, read_json, write_json  # noqa: E402
from memory import merge_cast  # noqa: E402

LOCS = {"country_road", "town_street", "village", "beach", "tea_hills", "mountain_top", "campfire", "living_room", "sea", "ship_deck"}
TIMES = {"day", "golden", "night", "overcast", "rain"}
ARCS = {"hook", "rising", "conflict", "comeback", "payoff"}
POSES = {"stand", "walk", "run", "point", "wave", "arms_up", "celebrate", "facepalm", "shrug", "think", "hands_hips", "sit", "fall", "phone", "carry", "scared", "work"}
EXPRS = {"neutral", "happy", "laugh", "angry", "furious", "shock", "sad", "smug", "worried", "sleepy", "cry", "determined", "confused"}
SHOTS = {"wide", "two_shot", "medium", "closeup", "extreme_closeup", "low", "high", "aerial", "over_shoulder", "pov_drive"}
MOVES = {"static", "push_in", "pull_out", "pan_left", "pan_right", "orbit", "crane_down", "rise", "whip", "dolly_zoom", "follow"}
FX = {"impact", "flash", "exclaim", "question", "anger", "sweat", "sparkle", "hearts", "zzz", "speed_lines", "rain", "dust", "money", "idea"}
PROPS = {"car", "car_sports", "suv", "taxi", "police_car", "van", "truck", "delivery", "ambulance", "firetruck", "garbage_truck", "tractor", "cone", "box", "tire", "bench", "dumpster", "trash", "rock", "ship", "rowboat"}
MOTIONS = {"none", "drive_left", "drive_right", "crash", "fall", "bounce", "spin"}
VOICES = {"male", "female", "old_male", "old_female", "kid",
          # Google Gemini voice names may be used directly
          "Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede", "Callirrhoe", "Autonoe", "Enceladus",
          "Iapetus", "Umbriel", "Algieba", "Despina", "Erinome", "Rasalgethi", "Laomedeia", "Achernar", "Alnilam",
          "Schedar", "Gacrux", "Pulcherrima", "Achird", "Zubenelgenubi", "Vindemiatrix", "Sadachbia", "Sadaltager", "Sulafat"}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
LOOK_ENUMS = {
    "bottom": {"pants", "shorts", "sarong", "skirt", "dress"},
    "hat": {"none", "cap", "sunhat", "police", "helmet", "headscarf", "straw", "beanie"},
    "hair": {"none", "short", "bun", "long", "curly", "pony", "bald"},
    "facial": {"none", "mustache", "beard", "stubble"},
    "pattern": {"none", "stripes", "checks", "dots", "floral"},
}


def clamp(v, lo, hi, default):
    try:
        return max(lo, min(hi, float(v)))
    except (TypeError, ValueError):
        return default


SENTENCE_END = (".", "!", "?", "…", "।", ":", ")", "”", '"', "'")


def merge_fragments(lines: list[dict]) -> list[dict]:
    """Join narrator lines that were cut in the middle of a sentence (no . ! ? at the end) with the next
    narrator line. The narrator reads a sentence without pausing, so a mid-sentence split can't be timed –
    captions would drift. Character lines are never merged."""
    out: list[dict] = []
    for ln in lines:
        prev = out[-1] if out else None
        if (prev and prev["speaker"] == "narrator" and ln["speaker"] == "narrator"
                and not prev["text"].rstrip().endswith(SENTENCE_END) and not prev.get("caption") and not prev.get("sfx")
                and len(prev["text"]) + len(ln["text"]) <= 160):
            prev["text"] = prev["text"].rstrip() + " " + ln["text"].lstrip()
            for k in ("caption", "sfx"):
                if ln.get(k):
                    prev[k] = ln[k]
            continue
        out.append(dict(ln))
    return out


def fix(story: dict) -> list[str]:
    probs: list[str] = []
    story["version"] = 2
    if story.get("captions") not in ("word", "line", "off"):
        story["captions"] = "word"
    for k in ("title_si", "description"):
        story.setdefault(k, "")
    # long-term memory: known characters keep their saved design, new ones are registered
    for note in merge_cast(story, story.get("date", "")):
        probs.append(note)
    cast = story.get("cast") or {}
    for cid, c in list(cast.items()):
        look = c.setdefault("look", {})
        for colour in ("shirt", "pants"):
            if not HEX.match(str(look.get(colour, ""))):
                look[colour] = "#3b82c4" if colour == "shirt" else "#2d3142"
        for k in ("hatColor", "hairColor", "pattern2", "tie", "backpack"):
            if k in look and not HEX.match(str(look[k])):
                look.pop(k)
        for k, allowed in LOOK_ENUMS.items():
            if k in look and look[k] not in allowed:
                look.pop(k)
        for k, lo, hi in (("height", 0.75, 1.2), ("build", 0.8, 1.3)):
            if k in look:
                look[k] = clamp(look[k], lo, hi, 1)
        if c.get("voice") not in VOICES:
            c["voice"] = "male"
        c.setdefault("name", cid)
    story["cast"] = cast

    beats = []
    for i, b in enumerate(story.get("beats") or []):
        if b.get("location") not in LOCS:
            probs.append(f"beat {i}: location {b.get('location')} -> country_road")
            b["location"] = "country_road"
        if b.get("time") not in TIMES:
            b["time"] = "night" if b["location"] == "campfire" else "day"
        if b.get("arc") not in ARCS:  # optional for hand-written scripts: first = hook, last = payoff
            n_beats = len(story.get("beats") or [])
            b["arc"] = "hook" if i == 0 else "payoff" if i == n_beats - 1 else "rising"
        actors, seen = [], set()
        for a in b.get("actors") or []:
            if a.get("id") not in cast or a["id"] in seen:
                continue
            seen.add(a["id"])
            a["x"] = clamp(a.get("x", 0), -3.5, 3.5, 0)
            if "z" in a:
                a["z"] = clamp(a["z"], -3, 2.5, 0)
            if "to_x" in a:
                a["to_x"] = clamp(a["to_x"], -6, 6, a["x"])
            if a.get("pose") not in POSES:
                a["pose"] = "stand"
            if a.get("expr") not in EXPRS:
                a["expr"] = "neutral"
            if a.get("face") not in ("left", "right", "camera"):
                a["face"] = "camera"
            actors.append(a)
        lines = []
        for ln in b.get("lines") or []:
            text = (ln.get("text") or "").strip()
            if not text:
                continue
            sp = ln.get("speaker", "narrator")
            if sp != "narrator" and sp not in cast:
                sp = "narrator"
            if sp != "narrator" and sp not in seen and len(actors) < 4:
                actors.append({"id": sp, "x": 0, "pose": "stand", "expr": "neutral", "face": "camera"})
                seen.add(sp)
            item = {"speaker": sp, "text": text}
            if ln.get("mood"):
                item["mood"] = str(ln["mood"])[:60]
            if ln.get("caption"):
                item["caption"] = str(ln["caption"])[:140]
            if ln.get("sfx"):
                item["sfx"] = ln["sfx"]
            lines.append(item)
        if not lines:
            probs.append(f"beat {i}: no lines – dropped")
            continue
        b["actors"] = actors[:4]
        b["lines"] = merge_fragments(lines)
        props = []
        for p in b.get("props") or []:
            if p.get("model") not in PROPS:
                continue
            p["x"] = clamp(p.get("x", 0), -10, 10, 0)
            if p.get("motion") not in MOTIONS:
                p["motion"] = "none"
            props.append(p)
        b["props"] = props[:3]
        cam = b.get("camera") or {}
        if cam.get("shot") not in SHOTS:
            cam["shot"] = "medium" if actors else "wide"
        if cam["shot"] == "over_shoulder" and len(actors) < 2:
            cam["shot"] = "closeup"
        if cam.get("move") not in MOVES:
            cam["move"] = "push_in"
        if cam.get("target") not in seen:
            cam.pop("target", None)
        b["camera"] = cam
        b["fx"] = [f for f in (b.get("fx") or []) if f in FX][:3]
        if b.get("text_overlay"):
            b["text_overlay"] = str(b["text_overlay"])[:80]
        if b.get("fx_target") not in seen:
            b.pop("fx_target", None)
        beats.append(b)
    if not beats:
        raise SystemExit("story has no usable beats")
    if len(beats) > 18:
        probs.append("more than 18 beats – trimmed")
        beats = beats[:18]
    story["beats"] = beats
    return probs


def main(path: str):
    p = pathlib.Path(path)
    story = read_json(p)
    if not story:
        raise SystemExit(f"{p} missing")
    probs = fix(story)
    write_json(p, story)
    for x in probs:
        log("[validate]", x)
    chars = sum(len(l["text"]) for b in story["beats"] for l in b["lines"])
    log(f"[validate] ok: {len(story['beats'])} beats, {len(story['cast'])} characters, {chars} chars")


if __name__ == "__main__":
    main(sys.argv[1])
