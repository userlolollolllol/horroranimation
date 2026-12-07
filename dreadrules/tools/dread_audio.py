"""DreadRules sound (v0.14): plan.json soundCues -> audio/mix.wav (no voice needed, scene-only rules horror).

    python tools/dread_audio.py work/plan.json audio/mix.wav

The cue sheet comes from the engine's sound director (bed gets quieter as fear rises, a 0.6 s cut to silence before every scare, a sting on it).
Each cue is mapped to a synthesized sound from horror_sounds.py by keyword; edit MAP to taste. Beds/textures are ducked to nothing before scares.
If you also have a voiceover, mix it with mix.py instead (voice first, then this file as music+sfx).
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import horror_sounds as H
from dsp import SR, write_wav, place, pan, lp

db = lambda x: 10 ** (x / 20)
# keyword (lowercase, searched in the cue text) -> (function, kwargs). First match wins.
MAP = [
    ("distorted static impact", lambda r, d: H.stinger(r, 0.9)),
    ("digital tear", lambda r, d: H.glitch(r, 0.25, 0.35)),
    ("heartbeat", lambda r, d: H.heartbeat(r, min(d, 6.0), 70, 100, 0.4)),
    ("whisper", lambda r, d: H.whisper(r, min(max(d, 1.2), 4.0), 0.16)),
    ("reversed", lambda r, d: H.reverse_swell(r, 1.6, 0.3)),
    ("bass drop", lambda r, d: H.sub_hit(r, 0.8, 44, 1.8)),
    ("screaming", lambda r, d: H.static(r, 1.2, 0.35)),
    ("static", lambda r, d: H.static(r, 0.6, 0.22)),
    ("knock", lambda r, d: H.door_slam(r, 0.25)),
    ("click", lambda r, d: H.thump(r, 0.25, 220, 0.12)),
    ("rattle", lambda r, d: H.scrape(r, 1.0, 0.2)),
    ("bell", lambda r, d: H.bell(r, 0.6, 1800, 2.2)),
    ("chime", lambda r, d: H.bell(r, 0.4, 2600, 1.6)),
    ("tone", lambda r, d: H.tinnitus(2.5, 0.12, 1000.0)),
    ("wheel", lambda r, d: H.scrape(r, 1.4, 0.15)),
    ("breath", lambda r, d: H.whisper(r, 2.0, 0.12)),
]
def sound_for(r, cue, d):
    t = cue.lower()
    for k, f in MAP:
        if k in t:
            y = f(r, d); return y
    return None

def main():
    plan = json.load(open(sys.argv[1])); out = sys.argv[2] if len(sys.argv) > 2 else "audio/mix.wav"
    r = np.random.default_rng(7); D = plan["durationSeconds"]; n = int(D * SR); bed = np.zeros((2, n)); tex = np.zeros((2, n)); sting = np.zeros((2, n))
    beats = plan["beats"]
    # low bed all the way: drone gets darker and quieter as fear rises, room hum per beat
    for b in beats:
        d = b["end"] - b["start"]; f = b.get("fear", 1)
        place(bed, pan(H.hum(r, d + 0.2, 120.0, 0.10 * db(-f * 0.8)), 0.0), b["start"])
        place(bed, H.drone(r, d + 0.3, 49.0 + 2 * f, 0.22 * db(-f * 0.5), 300.0), b["start"])
    duck = np.ones(n)
    for c in plan["soundCues"]:
        if c["layer"] == "silence":
            a, b2 = int(max(0, c["time"]) * SR), int((c["time"] + 0.7) * SR); duck[a:b2] = 0.0
    for c in plan["soundCues"]:
        if c["layer"] in ("bed",): continue
        d = 2.0; y = sound_for(r, c["cue"], d)
        if y is None: continue
        y = np.asarray(y) * db(c["gainDb"] + 8)
        place(sting if c["layer"] == "sting" else tex, y if y.ndim == 2 else pan(y, 0.0), c["time"])
    # rule reveals thump
    for bt in beats:
        if bt.get("rule"): place(sting, pan(H.rule_hit(r, 0.55), 0.0), bt["start"])
    k = np.ones(n); k = np.convolve(duck, np.ones(480) / 480, mode="same")
    mix = (bed * k * 3.0 + tex * k) + sting
    mix[:, -int(0.15 * SR):] *= np.linspace(1, 0, int(0.15 * SR))
    mix *= 0.89 / max(1e-9, np.abs(mix).max())
    write_wav(out, mix, 16); print("wrote", out, f"{D:.1f}s peak 0.89")
main()
