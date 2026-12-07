"""Horror sound library (pure synthesis, no samples). Every function returns a mono numpy array at 48 kHz unless noted.
Use inside audio/audio.py:   import horror_sounds as H    ...    place(sfx, pan(H.bell(R), -0.3), F(694))

Rules of thumb (see SKILL.md > Sound): silence is an instrument; one low bed under everything; hits only on story beats;
duck the music a beat BEFORE a scare (cut to near-silence 8-14 frames), then hit; never layer more than 3 SFX at once.
"""
import numpy as np
from dsp import SR, TAU, ns, tt, rng, lp, hp, bp, reson, fades, smooth_noise, modal, phase, pan, place

env_exp = lambda n, k: np.exp(-np.arange(n) / SR * k)


def _noise(r, d):
    return r.standard_normal(ns(d))


# ------------------------------------------------------------------ beds (loop under whole scenes)
def drone(r, d, f=55.0, amp=0.3, dark=380.0, beat=0.31, swell=0.12):
    """low detuned saw drone with a slow beating and breathing swell. stereo (2, n)"""
    n = ns(d); t = np.arange(n) / SR; out = np.zeros((2, n))
    for i, (dc, p) in enumerate([(-beat, -0.5), (0.0, 0.0), (beat, 0.5), (f * 0.5 * 0 + beat * 2, 0.8)]):
        ff = f * (2 ** (0 / 12)) + dc
        y = np.zeros(n); ph = phase(np.full(n, ff))
        for k in range(1, 18):
            y += (1 / k) / (1 + (k * ff / dark) ** 2) * np.sin(k * ph + r.uniform(0, TAU))
        th = (p + 1) * np.pi / 4; out[0] += y * np.cos(th); out[1] += y * np.sin(th)
    breathe = 0.75 + 0.25 * np.sin(TAU * swell * t + r.uniform(0, TAU))
    return fades(out * breathe * amp / 3, min(2.5, d / 3), min(3.0, d / 3))


def room_tone(r, d, amp=0.05):
    """the sound of a quiet room at night: very low filtered air + faint high hiss"""
    x = lp(_noise(r, d), 180) * (0.6 + 0.4 * smooth_noise(ns(d), r, 0.4)) + 0.15 * bp(_noise(r, d), 4000, 9000)
    return fades(amp * x, 1.0, 1.0)


def hum(r, d, f=120.0, amp=0.12, buzz=0.5, dropouts=()):
    """fluorescent / mains hum with harmonics and a nasty buzz. dropouts = [(t0, t1)] seconds where the light stutters off"""
    t = tt(d); y = sum(np.sin(TAU * f * k * t + k) / k ** 0.8 for k in (1, 2, 3, 4, 5, 7))
    y = y + buzz * hp(_noise(r, d), 2500) * (0.3 + 0.7 * np.abs(np.sin(TAU * f * t / 2)))
    g = np.ones_like(t)
    for a, b in dropouts:
        i, j = ns(a), min(len(t), ns(b)); g[i:j] = 0.0
    g = lp(g, 400, 1)
    return fades(amp * y * g / 4, 0.3, 0.3)


def wind(r, d, amp=0.15):
    x = lp(_noise(r, d), 700) * (0.4 + 0.6 * smooth_noise(ns(d), r, 0.5)); return fades(amp * x, 1.0, 1.0)


def rain(r, d, amp=0.15):
    x = bp(_noise(r, d), 1500, 8000) * (0.75 + 0.25 * smooth_noise(ns(d), r, 5)); return fades(amp * x, 1.0, 1.0)


# ------------------------------------------------------------------ the body: heartbeat, breath
def thump(r, amp=0.6, f=58.0, d=0.32):
    t = tt(d); fr = 38 + (f - 38) * np.exp(-t * 22)
    return amp * np.sin(phase(fr)) * env_exp(len(t), 13) * (1 - np.exp(-t / 0.004)) + 0.12 * amp * lp(_noise(r, d), 260) * env_exp(len(t), 40)


def heartbeat(r, d, bpm0=58.0, bpm1=58.0, amp=0.5):
    """lub-dub that can speed up: bpm0 -> bpm1 over d seconds"""
    out = np.zeros(ns(d) + ns(0.6)); t = 0.0
    while t < d:
        bpm = bpm0 + (bpm1 - bpm0) * t / max(d, 1e-3); per = 60.0 / bpm
        a = thump(r, amp, 62); b = thump(r, amp * 0.7, 52)
        i = ns(t); out[i:i + len(a)] += a[:len(out) - i]; j = ns(t + per * 0.28); out[j:j + len(b)] += b[:len(out) - j]
        t += per
    return out[:ns(d)]


# ------------------------------------------------------------------ objects in the room
def bell(r, amp=0.6, f=2350.0, d=2.2):
    """a brass desk call bell: bright inharmonic ring with a tiny hammer click"""
    modes = [(f, 1.0, 0.9), (f * 1.62, 0.7, 0.55), (f * 2.31, 0.5, 0.4), (f * 3.18, 0.35, 0.3), (f * 4.1, 0.2, 0.22)]
    y = modal(d, modes, r) + 0.5 * hp(_noise(r, d), 5000) * env_exp(ns(d), 90)
    return fades(amp * y / 2.5, 0.0005, 0.2)


def door_slam(r, amp=0.8):
    d = 0.9; t = tt(d); y = 0.9 * np.sin(TAU * 52 * t) * env_exp(len(t), 9) + 0.8 * lp(_noise(r, d), 700) * env_exp(len(t), 16) + 0.25 * modal(d, [(310, 1, 0.25), (780, 0.5, 0.15)], r)
    return fades(amp * y, 0.001, 0.2)


def creak(r, d=1.2, amp=0.3, f0=110.0, f1=190.0):
    """wood / hinge creak: stuttering saw glide through a body resonance"""
    t = tt(d); fr = f0 + (f1 - f0) * (t / d) ** 1.4 + 6 * np.sin(TAU * 17 * t)
    y = sum(np.sin(k * phase(fr)) / k for k in range(1, 12)) * (0.5 + 0.5 * (r.random(len(t)) > 0.35))
    y = reson(y, 520, 8) * 0.12 + bp(y, 300, 2200)
    return fades(amp * y * np.sin(np.pi * t / d) ** 0.7 / 3, 0.02, 0.08)


def scrape(r, d=1.4, amp=0.25):
    """metal dragged on concrete: swept narrow noise with a shuddering amplitude"""
    n = ns(d); x = _noise(r, d); out = np.zeros(n); sg = 512
    for i in range(0, n, sg):
        p = i / n; fc = 900 + 1800 * p + 300 * np.sin(i / 3000)
        out[i:i + sg] = bp(x[max(0, i - 1024):i + sg], fc * 0.7, fc * 1.3)[-len(out[i:i + sg]):]
    return fades(amp * out * (0.5 + 0.5 * np.abs(np.sin(TAU * 11 * tt(d)))) * np.sin(np.pi * np.linspace(0, 1, n)) ** 0.6, 0.05, 0.2)


def step(r, amp=0.25, squeak=False):
    d = 0.16; t = tt(d); y = lp(_noise(r, d), 1100) * env_exp(len(t), 38) + 0.5 * np.sin(TAU * 130 * t) * env_exp(len(t), 45)
    if squeak: y += 0.25 * np.sin(phase(1400 + 700 * t / d)) * env_exp(len(t), 12)
    return amp * y


def whisper(r, d=2.0, amp=0.18, rate=4.5):
    """breathy voice-like noise with a syllable rhythm. never intelligible. stereo (2, n)"""
    syl = np.clip(np.sin(TAU * rate * tt(d) + 3 * smooth_noise(ns(d), r, 2.0)), 0, 1) ** 1.5
    L = bp(_noise(r, d), 1800, 6500) * syl; R_ = bp(_noise(r, d), 1800, 6500) * np.roll(syl, ns(0.013))
    L = reson(L, 2600, 3) * 0.08 + L; R_ = reson(R_, 3100, 3) * 0.08 + R_
    return fades(amp * np.stack([L, R_]), 0.4, 0.5)


def static(r, d=1.0, amp=0.2):
    x = _noise(r, d) * (r.random(ns(d)) > 0.15); return fades(amp * hp(x, 1200) * (0.5 + 0.5 * (r.random(ns(d)) > 0.5)), 0.01, 0.05)


def tinnitus(d=3.0, amp=0.05, f=8300.0):
    t = tt(d); return fades(amp * np.sin(TAU * f * t) * (0.6 + 0.4 * np.sin(TAU * 0.3 * t)), 0.5, 1.5)


# ------------------------------------------------------------------ beats: hits, risers, stingers
def sub_hit(r, amp=0.9, f=44.0, d=1.8):
    """the felt-not-heard impact: a falling sine plus a rumble tail"""
    t = tt(d); fr = f + 55 * np.exp(-t * 14)
    return fades(amp * (np.sin(phase(fr)) * env_exp(len(t), 2.6) + 0.35 * lp(_noise(r, d), 120) * env_exp(len(t), 3.5)), 0.0005, 0.4)


def riser(r, d=3.0, amp=0.3, f0=200.0, f1=2400.0):
    """noise + rising sines building to a scare. ends abruptly on purpose: cut the music, THEN the hit"""
    n = ns(d); t = np.arange(n) / SR; p = t / d; x = _noise(r, d); out = np.zeros(n); sg = 512
    for i in range(0, n, sg):
        fc = f0 * (f1 / f0) ** (i / n); out[i:i + sg] = bp(x[max(0, i - 1024):i + sg], fc * 0.6, fc * 1.4)[-len(out[i:i + sg]):]
    tone = np.sin(phase(f0 * 0.5 * (f1 / f0) ** p)) * 0.4 + np.sin(phase(f0 * 0.5 * 1.06 * (f1 / f0) ** p)) * 0.4
    return fades(amp * (out * 1.2 + tone) * p ** 2.2, 0.02, 0.003)


def cluster(r, freqs, d=2.0, amp=0.4, att=0.01, bright=2500.0):
    """dissonant chord (semitone clusters) for stingers. stereo (2, n)"""
    n = ns(d); out = np.zeros((2, n))
    for i, f in enumerate(freqs):
        y = np.zeros(n); ph = phase(np.full(n, f))
        for k in range(1, 12): y += (1 / k) / (1 + (k * f / bright) ** 2) * np.sin(k * ph + r.uniform(0, TAU))
        th = (r.uniform(-0.8, 0.8) + 1) * np.pi / 4; out[0] += y * np.cos(th); out[1] += y * np.sin(th)
    e = env_exp(n, 2.2) * (1 - np.exp(-np.arange(n) / SR / att))
    return out * e[None, :] * amp / np.sqrt(len(freqs))


def stinger(r, amp=0.9, root=55.0):
    """the jump-scare hit: cluster + sub + noise burst. place it exactly on the cut/flash frame. stereo (2, n)"""
    d = 2.2; n = ns(d); out = cluster(r, [root * 4, root * 4 * 1.0595, root * 8 * 1.122, root * 6 * 1.0595], d, 0.6)
    burst = hp(_noise(r, d), 800) * env_exp(n, 14) * 0.7
    out = out + np.stack([burst, burst * 0.9]) + np.stack([sub_hit(r, 0.9, root * 0.8, d)] * 2)
    return fades(out * amp, 0.0005, 0.3)


def reverse_swell(r, d=1.2, amp=0.35):
    """a reversed cymbal-ish suck-in before silence"""
    x = hp(_noise(r, d), 3000) * env_exp(ns(d), 3.0); return fades(amp * x[::-1], 0.1, 0.002)


# ------------------------------------------------------------------ editing hits (sync with edit.js tricks)
def rule_hit(r, amp=0.7):
    """the thump that lands with every rule reveal: low body + paper snap. place on the same frame as the card/shake"""
    d = 0.5; t = tt(d)
    y = np.sin(phase(46 + 60 * np.exp(-t * 40))) * env_exp(len(t), 9) + 0.5 * hp(_noise(r, d), 2500) * env_exp(len(t), 70) + 0.3 * lp(_noise(r, d), 300) * env_exp(len(t), 18)
    return fades(amp * y, 0.0005, 0.1)


def glitch(r, d=0.25, amp=0.3):
    """digital stutter for a broken rule / tear frame: gated, bit-crushed noise"""
    n = ns(d); x = np.round(_noise(r, d) * 6) / 6 * (r.random(n) > 0.4); g = np.repeat(r.random(n // 480 + 1) > 0.35, 480)[:n]
    return fades(amp * hp(x * g, 600), 0.002, 0.03)


def cold_open_hit(r, amp=0.8):
    """a short, nasty jump-scare after the hook line: stinger body without the long tail. stereo (2, n)"""
    d = 0.7; n = ns(d); c = cluster(r, [220, 233, 311, 466], d, 0.5, att=0.003, bright=3500)
    burst = hp(_noise(r, d), 1200) * env_exp(n, 22) * 0.6
    return fades((c + np.stack([burst, burst]) + np.stack([sub_hit(r, 0.8, 50, d)] * 2)) * amp, 0.0005, 0.15)
