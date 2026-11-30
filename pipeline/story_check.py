"""Quality gate for Claude's story before rendering.

Checks:
  1. Arc structure is exactly one of:
       hook → rising → conflict → comeback → payoff
       hook → rising → conflict → comeback → conflict → comeback → payoff
     (each stage may span several beats; "rising" may also appear between a comeback and the 2nd conflict)
  2. Uniqueness: topic / hook / title / summary must not be close to any earlier episode or post.
  3. Length: 450–750 Sinhala characters of speech, 9–16 beats.

Prints a feedback text (for Claude to fix) and exits 1 if the story fails.
Usage: python pipeline/story_check.py content/<date>/story.json
"""
from __future__ import annotations

import difflib
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import POSTS_FILE, read_json  # noqa: E402
from memory import EPISODES  # noqa: E402

ALLOWED = [
    ["hook", "rising", "conflict", "comeback", "payoff"],
    ["hook", "rising", "conflict", "comeback", "conflict", "comeback", "payoff"],
    ["hook", "rising", "conflict", "comeback", "rising", "conflict", "comeback", "payoff"],
]


def norm(s: str) -> str:
    return re.sub(r"[\W_]+", " ", (s or "").lower()).strip()


def sim(a: str, b: str) -> float:
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b).ratio()


def word_overlap(a: str, b: str) -> float:
    wa = {w for w in norm(a).split() if len(w) > 3}
    wb = {w for w in norm(b).split() if len(w) > 3}
    if not wa or not wb:
        return 0.0
    return len(wa & wb) / min(len(wa), len(wb))


REJECTED = pathlib.Path(__file__).resolve().parent.parent / "content" / "rejected.json"


def theme_terms(past: list[dict]) -> dict[str, str]:
    """term -> where it was used"""
    out = {}
    for e in past:
        for t in e.get("themes") or []:
            t = str(t).lower().strip()
            if len(t) >= 3:
                out[t] = f"{e.get('date', '?')} “{e.get('title') or e.get('topic', '')}”"
    return out


def theme_clash(story: dict, terms: dict[str, str]) -> list[str]:
    new_themes = [str(t).lower() for t in (story.get("themes") or [])]
    english = " ".join([story.get("topic", ""), story.get("summary", ""), " ".join(new_themes)]).lower()
    latin_in_script = " ".join(
        w.lower() for b in story.get("beats", []) for l in b.get("lines", []) for w in re.findall(r"[A-Za-z]{3,}", l.get("text", ""))
    )
    latin_in_script += " " + " ".join(re.findall(r"[A-Za-z]{3,}", story.get("title_si", ""))).lower()
    hits = []
    for term, where in terms.items():
        pat = r"\b" + re.escape(term) + r"\b"
        if any(term == t or term in t or t in term for t in new_themes if len(t) >= 3) or re.search(pat, english) or (
            " " not in term and re.search(pat, latin_in_script)
        ):
            hits.append(f"'{term}' (used {where})")
    return hits


def check(story: dict, folder: str) -> list[str]:
    problems: list[str] = []
    if story.get("series") or story.get("next_hint"):
        problems.append("STAND-ALONE: every reel must be independent – set series to null, remove next_hint, and remove any reference to earlier episodes.")
    if not story.get("themes"):
        problems.append("THEMES: add a 'themes' list (3-6 English keywords of the core ideas).")
    beats = story.get("beats") or []
    seq = []
    for b in beats:
        a = b.get("arc")
        if not seq or seq[-1] != a:
            seq.append(a)
    if seq not in ALLOWED:
        problems.append(
            "ARC: the beat arcs collapse to " + " → ".join(map(str, seq)) +
            ". It must be exactly 'hook → rising → conflict → comeback → payoff' or "
            "'hook → rising → conflict → comeback → conflict → comeback → payoff'. Fix the `arc` of each beat (and the story if needed)."
        )
    chars = sum(len(l.get("text", "")) for b in beats for l in b.get("lines", []))
    if not 430 <= chars <= 780:
        problems.append(f"LENGTH: spoken text is {chars} characters; target 450–700 (≈45–60 s).")
    if not 9 <= len(beats) <= 16:
        problems.append(f"BEATS: {len(beats)} beats; use 10–15.")

    hook = beats[0]["lines"][0]["text"] if beats and beats[0].get("lines") else ""
    past = [e for e in (read_json(EPISODES, []) or []) if e.get("folder") != folder]
    past += [{"title": p.get("title"), "topic": p.get("topic"), "hook": p.get("hook_text"), "summary": "", "date": p.get("date")}
             for p in (read_json(POSTS_FILE, []) or []) if p.get("folder") != folder]
    rejected = read_json(REJECTED, []) or []
    clash = theme_clash(story, theme_terms(past + rejected))
    if clash:
        problems.append(
            "THEME REUSED: this story is built on ideas that were already used or rejected: " + ", ".join(clash[:6]) +
            ". Choose a completely different premise – not a variation of these themes."
        )
    for e in past:
        same_series = story.get("series") and story.get("series") == e.get("series")
        scores = {
            "topic": max(sim(story.get("topic", ""), e.get("topic", "")), word_overlap(story.get("topic", ""), e.get("topic", ""))),
            "hook": sim(hook, e.get("hook", "")),
            "title": sim(story.get("title_si", ""), e.get("title", "")),
            "summary": word_overlap(story.get("summary", ""), e.get("summary", "")),
        }
        limit = {"topic": 0.72, "hook": 0.6, "title": 0.7, "summary": 0.6 if not same_series else 0.8}
        bad = [k for k, v in scores.items() if v >= limit[k]]
        if bad:
            problems.append(
                f"DUPLICATE: too similar to the episode of {e.get('date')} (“{e.get('title')}”) in {', '.join(bad)}. "
                "Write a genuinely NEW story: different situation, different conflict, different twist and hook. "
                "A series continuation is fine only if the events are new."
            )
    return problems


def main(path: str) -> int:
    p = pathlib.Path(path)
    story = read_json(p)
    if not story:
        print("story.json missing or invalid JSON")
        return 1
    problems = check(story, p.parent.name)
    if problems:
        print("Fix these problems in the story and rewrite the file:\n- " + "\n- ".join(problems))
        return 1
    print("story check OK")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
