"""Music bed for the ad, made from scratch (no samples, nothing to license). No sound effects.

Run:  python capture/music.py         (ad: public/audio/music.wav)
      python capture/music.py demo    (demo: public/audio/music-demo.wav)
Writes public/audio/music.wav: 120 BPM (one beat = 15 frames, one bar = 60 frames at 30 fps).
Quiet, filtered intro under the hook; the beat drops at 4 s when the Confirmi logo lands.
To use your own track instead, put it at public/audio/track.mp3: the ad picks it up.
"""

import os
import wave

import numpy as np

SR = 44100
BPM = 120
BEAT = 60 / BPM            # 0.5 s
BAR = BEAT * 4             # 2 s
LENGTH = 32.0
DROP = 4.0                 # frame 120: logo
LIFT = 12.0                # frame 360: arpeggio joins
OFFER = 26.0               # frame 780: kick drops out for the closing card
END = 30.0                 # last chord

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "audio")
rng = np.random.default_rng(7)


def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def t_of(n: int) -> np.ndarray:
    return np.arange(n) / SR


def fft_filter(x: np.ndarray, lo: float = 0, hi: float = SR / 2) -> np.ndarray:
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if lo:
        g *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4)
    if hi < SR / 2:
        g *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * g, len(x))


class Track:
    def __init__(self, seconds: float):
        self.n = int(seconds * SR)
        self.L = np.zeros(self.n)
        self.R = np.zeros(self.n)

    def add(self, at: float, x: np.ndarray, gain: float = 1.0, pan: float = 0.0):
        i = int(at * SR)
        if i >= self.n:
            return
        x = x[: self.n - i] * gain
        self.L[i : i + len(x)] += x * np.sqrt((1 - pan) / 2)
        self.R[i : i + len(x)] += x * np.sqrt((1 + pan) / 2)


# ── instruments ────────────────────────────────────────────────────────────
def pluck(m: float, dur: float, vel: float = 1.0, bright: float = 1.0) -> np.ndarray:
    """Saw-like pluck: higher harmonics fade faster, like a closing filter."""
    n = int((dur + 0.6) * SR)
    t = t_of(n)
    x = np.zeros(n)
    for detune in (-0.07, 0.07):
        f = hz(m + detune)
        for k in range(1, int(7000 / f) + 1):
            x += np.sin(2 * np.pi * k * f * t) / k * np.exp(-t * (2.5 + 1.1 * k / bright))
    env = np.minimum(t / 0.003, 1) * np.clip(1 - (t - dur) / 0.12, 0, 1)
    return x * env * vel * 0.35


def pad(ms: list[int], dur: float) -> np.ndarray:
    n = int((dur + 0.8) * SR)
    t = t_of(n)
    x = np.zeros(n)
    for m in ms:
        for d in (-0.08, 0.0, 0.08):
            f = hz(m + d)
            x += np.sin(2 * np.pi * f * t) + 0.2 * np.sin(4 * np.pi * f * t)
    x = fft_filter(x, hi=1400)
    env = np.minimum(t / 0.6, 1) * np.clip(1 - (t - dur) / 0.7, 0, 1)
    return x * env / (len(ms) * 3)


def sub(m: float, dur: float) -> np.ndarray:
    n = int((dur + 0.05) * SR)
    t = t_of(n)
    f = hz(m)
    x = np.tanh(1.6 * (np.sin(2 * np.pi * f * t) + 0.15 * np.sin(4 * np.pi * f * t)))
    return x * np.minimum(t / 0.008, 1) * np.clip(1 - (t - dur) / 0.04, 0, 1)


def kick() -> np.ndarray:
    t = t_of(int(0.4 * SR))
    f = 48 + 90 * np.exp(-t * 32)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7.5) + 0.08 * np.exp(-t * 400) * rng.standard_normal(len(t))


NOISE = rng.standard_normal(SR * 2)
HAT_N = fft_filter(NOISE, lo=8000)
CLAP_N = fft_filter(NOISE, lo=1100, hi=7000)


def hat(length: float, decay: float) -> np.ndarray:
    n = int(length * SR)
    return HAT_N[:n] * np.exp(-t_of(n) * decay)


def clap() -> np.ndarray:
    n = int(0.35 * SR)
    t = t_of(n)
    env = np.exp(-t * 16) + 0.7 * np.exp(-((t - 0.011) * 380) ** 2) + 0.6 * np.exp(-((t - 0.022) * 380) ** 2)
    return CLAP_N[:n] * env


def reverb(x: np.ndarray, seconds: float = 2.2, seed: int = 1) -> np.ndarray:
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = t_of(n)
    ir = fft_filter(r.standard_normal(n), hi=6000) * np.exp(-t / 0.55)
    ir /= np.sqrt(np.sum(ir**2))
    size = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)
    return y[: len(x)]


# vi – IV – I – V in D major: Bm7, Gmaj7, D, A
CHORDS = [
    ([59, 62, 66, 69], 35),
    ([55, 59, 62, 66], 31),
    ([57, 62, 66, 69], 38),
    ([57, 61, 64, 71], 33),
]
STABS = [0, 0.75, 1.5, 2.25, 3, 3.5]  # syncopated chord rhythm, in beats


def song() -> np.ndarray:
    keys, drums, low = Track(LENGTH), Track(LENGTH), Track(LENGTH)
    kicks: list[float] = []
    eps = 1e-6
    bar = 0
    t0 = 0.0
    while t0 < END - eps:
        notes, root = CHORDS[bar % 4]
        intro = t0 < DROP - eps
        offer = t0 >= OFFER - eps
        keys.add(t0, pad(notes, BAR), 0.55 if intro else 0.4)
        for b in STABS:
            for k, m in enumerate(notes):
                keys.add(t0 + b * BEAT, pluck(m, BEAT * 0.45, 0.32, bright=0.35 if intro else 1.0), pan=(k - 1.5) * 0.2)
        if t0 >= LIFT - eps and not offer:
            for i in range(8):
                m = notes[[0, 1, 2, 3, 2, 1, 3, 2][i]] + 12
                keys.add(t0 + i * BEAT / 2, pluck(m, BEAT * 0.3, 0.13), pan=0.4 if i % 2 else -0.4)
        if not intro:
            for b in range(4):
                if not offer:
                    kicks.append(t0 + b * BEAT)
                    drums.add(t0 + b * BEAT, kick(), 0.85)
                drums.add(t0 + (b + 0.5) * BEAT, hat(0.18, 22), 0.11, pan=0.25)
                for s16 in range(4):
                    drums.add(t0 + (b + s16 / 4) * BEAT, hat(0.04, 90), 0.035 if s16 % 2 else 0.02, pan=-0.3)
            for b in (1, 3):
                drums.add(t0 + b * BEAT, clap(), 0.2)
            for b in range(4):
                low.add(t0 + (b + 0.5) * BEAT, sub(root + 12, BEAT * 0.42), 0.3)
        else:
            low.add(t0, sub(root + 12, BAR * 0.95), 0.12)
        t0 += BAR
        bar += 1

    # landing chord: D major, rings out
    keys.add(END, pad(CHORDS[2][0], 1.6), 0.6)
    for k, m in enumerate(CHORDS[2][0] + [74]):
        keys.add(END, pluck(m, 1.2, 0.3, bright=0.6))
    low.add(END, sub(38, 1.4), 0.3)

    t = t_of(keys.n)
    duck = np.ones(keys.n)
    for k in kicks:
        d = t - k
        m = (d >= 0) & (d < 0.5)
        duck[m] *= 1 - 0.45 * np.exp(-d[m] / 0.11)

    L = keys.L * duck + 0.25 * reverb(keys.L, seed=1) + drums.L + 0.08 * reverb(drums.L, seed=3) + low.L * duck
    R = keys.R * duck + 0.25 * reverb(keys.R, seed=2) + drums.R + 0.08 * reverb(drums.R, seed=4) + low.R * duck
    mix = np.stack([L, R], axis=1)
    mix *= np.clip((LENGTH - t) / 1.5, 0, 1)[:, None]
    mix = np.tanh(mix / np.max(np.abs(mix)) * 1.25) / np.tanh(1.25)
    return mix * 0.89


def write(name: str, x: np.ndarray, peak: float = 0.89) -> None:
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = x / max(np.max(np.abs(x)), 1e-9) * peak
    data = (np.clip(x, -1, 1) * 32767).astype("<i2")
    os.makedirs(OUT, exist_ok=True)
    with wave.open(os.path.join(OUT, name), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    print(f"{name}: {len(x) / SR:.2f}s")


# The demo video (src/Video.tsx DEMO, about 82 s, no voice): the beat drops when the Confirmi logo
# appears (10 s), the arpeggio joins on the app tour (20 s), the kick drops out for the offer (76 s).
DEMO = {"LENGTH": 82.0, "DROP": 10.0, "LIFT": 20.0, "OFFER": 76.0, "END": 80.0}

if __name__ == "__main__":
    import sys

    if sys.argv[1:] == ["demo"]:
        globals().update(DEMO)
        write("music-demo.wav", song())
    else:
        write("music.wav", song())
