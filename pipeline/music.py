"""Arc-aware background music, synthesized from scratch (no samples, no copyright issues).

Every beat of the story gets a music section matching its arc:
  hook      – punchy stinger + bouncy groove
  rising    – playful plucked melody (cartoon / meme vibe)
  conflict  – minor key, low pulsing bass, ticking hats (tension)
  comeback  – bright major, claps, rising energy
  payoff    – full groove, melody up an octave, final stinger

A new melody is generated for every video (seeded by date) so no two videos sound the same.
Usage (from voice_v2): build_music(beats=[{"arc":..., "start":..., "end":...}], seed="2026-12-01", out=path)
"""
from __future__ import annotations

import hashlib
import pathlib
import wave

import numpy as np

SR = 44100


def _seed(s: str) -> int:
    return int(hashlib.md5(s.encode()).hexdigest()[:8], 16)


def midi(n: float) -> float:
    return 440.0 * 2 ** ((n - 69) / 12)


def env_exp(n: int, decay: float) -> np.ndarray:
    t = np.arange(n) / SR
    return np.exp(-t * decay)


def pluck(freq: float, dur: float, rng: np.random.Generator, bright: float = 0.5) -> np.ndarray:
    """Karplus–Strong plucked string (ukulele / pizzicato feel)."""
    n = int(dur * SR)
    period = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, period)
    out = np.empty(n)
    k = 0.5 + bright * 0.004
    for i in range(n):
        out[i] = buf[i % period]
        buf[i % period] = k * (buf[i % period] + buf[(i + 1) % period]) * 0.996
    return out * 0.6


def marimba(freq: float, dur: float) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * freq * 4 * t) * env_exp(n, 30)
    return s * env_exp(n, 7) * 0.5


def bass(freq: float, dur: float, tense: bool = False) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * t) * 0.8 + 0.25 * np.sign(np.sin(2 * np.pi * freq * t)) * (0.3 if tense else 0.15)
    a = np.minimum(1, t / 0.01)
    return s * a * env_exp(n, 5 if not tense else 9) * 0.55


def kick(dur=0.35) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 120 * np.exp(-t * 18) + 45
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * env_exp(n, 9) * 0.9


def snare(rng, dur=0.2) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    tone = np.sin(2 * np.pi * 190 * t)
    return (noise * 0.6 + tone * 0.4) * env_exp(n, 22) * 0.45


def hat(rng, dur=0.05, open_=False) -> np.ndarray:
    n = int((0.18 if open_ else dur) * SR)
    noise = rng.uniform(-1, 1, n)
    noise = np.diff(np.concatenate([[0], noise]))  # crude high-pass
    return noise * env_exp(n, 18 if open_ else 70) * 0.22


def clap(rng) -> np.ndarray:
    parts = []
    for d in (0.0, 0.012, 0.024):
        n = int(0.15 * SR)
        x = rng.uniform(-1, 1, n) * env_exp(n, 30)
        parts.append(np.concatenate([np.zeros(int(d * SR)), x]))
    m = max(len(p) for p in parts)
    return sum(np.pad(p, (0, m - len(p))) for p in parts) * 0.25


def add(buf: np.ndarray, x: np.ndarray, at: float, gain: float = 1.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i] * gain


MAJOR = [0, 2, 4, 5, 7, 9, 11]
MINOR = [0, 2, 3, 5, 7, 8, 10]
PROG_MAJOR = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]]  # I V vi IV
PROG_MINOR = [[0, 3, 7], [8, 12, 15], [5, 8, 12], [7, 11, 14]]  # i VI iv V


def section(arc: str, dur: float, bpm: float, root: int, rng: np.random.Generator, motif: list[int]) -> np.ndarray:
    buf = np.zeros(int(dur * SR) + SR)
    beat = 60 / bpm
    step = beat / 2  # 8th notes
    tense = arc == "conflict"
    prog = PROG_MINOR if tense else PROG_MAJOR
    scale = MINOR if tense else MAJOR
    r = root - (3 if tense else 0)
    bar = beat * 4
    n_steps = int(dur / step) + 1
    for i in range(n_steps):
        t = i * step
        if t >= dur:
            break
        b = int(t // bar) % 4
        chord = prog[b]
        pos = i % 8
        # drums
        if arc in ("hook", "comeback", "payoff", "rising"):
            if pos in (0, 4) or (arc == "payoff" and pos == 6):
                add(buf, kick(), t, 0.9 if arc != "rising" else 0.6)
            if pos in (2, 6):
                add(buf, snare(rng) if arc != "comeback" else clap(rng), t, 0.8 if arc != "rising" else 0.5)
            add(buf, hat(rng, open_=(pos == 7 and arc == "payoff")), t, 0.8)
        else:  # conflict: ticking clock + heartbeat kick
            add(buf, hat(rng), t, 1.0)
            if pos in (0, 1):
                add(buf, kick(0.25), t, 0.7)
        # bass on beats
        if pos % 2 == 0:
            note = r - 12 + chord[0] + (12 if (pos == 4 and not tense) else 0)
            add(buf, bass(midi(note), step * 1.8, tense), t, 0.9)
        # melody
        m = motif[i % len(motif)]
        if m is not None:
            octave = 12 if arc == "payoff" else 0
            deg = (m + b * 2) % 7
            note = r + 12 + scale[deg] + octave
            if tense:
                add(buf, marimba(midi(note), step * 1.5), t, 0.35)
            else:
                add(buf, pluck(midi(note), step * 2.2, rng, bright=0.8 if arc == "payoff" else 0.5), t, 0.55)
        # chord stab
        if pos == 0 and arc in ("comeback", "payoff", "hook"):
            for c in chord:
                add(buf, marimba(midi(r + c), beat * 1.5), t, 0.18)
    return buf[: int(dur * SR)]


def stinger(rng, up=True) -> np.ndarray:
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k, semi in enumerate([0, 4, 7, 12] if up else [12, 7, 3, 0]):
        x = marimba(midi(72 + semi), 0.6)
        add(out, x, k * 0.06, 0.4)
    add(out, kick(), 0, 0.8)
    return out


def build_music(beats: list[dict], seed: str, out: pathlib.Path, total: float) -> pathlib.Path:
    rng = np.random.default_rng(_seed(seed))
    bpm = float(rng.choice([104, 110, 116, 122]))
    root = int(rng.choice([57, 58, 60, 62, 63]))  # A..Eb
    # a 16-step motif with rests -> different tune every video
    motif = [int(rng.integers(0, 7)) if rng.random() > 0.35 else None for _ in range(16)]
    buf = np.zeros(int((total + 1) * SR))
    fade = int(0.12 * SR)
    for b in beats:
        dur = max(0.4, b["end"] - b["start"])
        seg = section(b["arc"], dur + 0.12, bpm, root, rng, motif)
        seg[:fade] *= np.linspace(0, 1, fade)
        seg[-fade:] *= np.linspace(1, 0, fade)
        add(buf, seg, b["start"], 1.0)
        if b["arc"] == "hook" and b["start"] < 0.5:
            add(buf, stinger(rng), 0.0, 1.0)
    # final stinger on the payoff end
    add(buf, stinger(rng), max(0, total - 1.0), 1.0)
    buf = buf[: int(total * SR)]
    peak = np.max(np.abs(buf)) or 1
    buf = np.tanh(buf / peak * 1.4) * 0.8  # soft limit
    pcm = (buf * 32767).astype(np.int16)
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return out


if __name__ == "__main__":
    demo = [{"arc": a, "start": i * 4.0, "end": (i + 1) * 4.0} for i, a in enumerate(["hook", "rising", "rising", "conflict", "comeback", "conflict", "comeback", "payoff"])]
    build_music(demo, "demo", pathlib.Path("music_demo.wav"), 32.0)
    print("wrote music_demo.wav")
