"""Validate + auto-repair the story.json Claude wrote, so a small mistake never
breaks the render. Usage: python pipeline/validate_story.py content/<date>/story.json"""
from __future__ import annotations

import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import read_json, write_json, log  # noqa: E402

CHARS = {"kasun", "nethmi", "saman", "dilini", "ravi", "narrator"}
SETS = {"road_van", "mountain_view", "beach", "train_bridge", "city_bus_stop", "campfire_night", "waterfall", "phone_app"}
ACTIONS = {"idle", "talk", "wave", "jump", "laugh", "shock", "dance", "walk", "selfie", "facepalm", "sleep", "run"}
CAMS = {"auto", "wide", "closeup", "orbit", "dolly_in", "low_angle"}
TODS = {"day", "sunset", "night"}
POS = {"left", "center", "right", "far_left", "far_right"}
SCREENS = {"book_seat", "driver_bids", "trip_list", "chat"}


def fix(story: dict) -> list[str]:
    problems: list[str] = []
    for key in ("title_si", "hook_text", "pillar"):
        if not story.get(key):
            problems.append(f"missing {key}")
            story[key] = story.get(key) or "JoinTrip"
    scenes = story.get("scenes") or []
    if not scenes:
        raise SystemExit("story has no scenes")
    if len(scenes) > 10:
        problems.append("too many scenes, trimmed to 10")
        scenes = scenes[:10]
    clean = []
    for i, sc in enumerate(scenes):
        if sc.get("set") not in SETS:
            problems.append(f"scene {i}: bad set {sc.get('set')} -> road_van")
            sc["set"] = "road_van"
        if sc.get("time_of_day") not in TODS:
            sc["time_of_day"] = "night" if sc["set"] == "campfire_night" else "day"
        if sc.get("camera") not in CAMS:
            sc["camera"] = "auto"
        actors = []
        seen = set()
        for a in sc.get("actors") or []:
            if a.get("id") not in CHARS or a.get("id") == "narrator" or a["id"] in seen:
                continue
            seen.add(a["id"])
            if a.get("action") not in ACTIONS:
                a["action"] = "idle"
            if a.get("pos") not in POS:
                a.pop("pos", None)
            actors.append(a)
        sc["actors"] = actors[:4]
        lines = []
        for ln in sc.get("lines") or []:
            text = (ln.get("text") or "").strip()
            if not text:
                continue
            sp = ln.get("speaker")
            if sp not in CHARS:
                sp = "narrator"
            if sp != "narrator" and sp not in seen:
                # speaker not on screen -> add them
                if len(sc["actors"]) < 4:
                    sc["actors"].append({"id": sp, "action": "talk"})
                    seen.add(sp)
                else:
                    sp = "narrator"
            lines.append({"speaker": sp, "text": text})
        if not lines:
            problems.append(f"scene {i}: no lines, dropped")
            continue
        sc["lines"] = lines
        if sc["set"] == "phone_app":
            ph = sc.get("phone") or {}
            if ph.get("screen") not in SCREENS:
                ph["screen"] = "driver_bids"
            sc["phone"] = ph
        clean.append(sc)
    story["scenes"] = clean
    return problems


def main(path: str) -> None:
    p = pathlib.Path(path)
    story = read_json(p)
    if story is None:
        raise SystemExit(f"{p} not found")
    problems = fix(story)
    write_json(p, story)
    for pr in problems:
        log("[validate]", pr)
    total_chars = sum(len(l["text"]) for s in story["scenes"] for l in s["lines"])
    log(f"[validate] ok: {len(story['scenes'])} scenes, {total_chars} chars of dialogue")


if __name__ == "__main__":
    main(sys.argv[1])
