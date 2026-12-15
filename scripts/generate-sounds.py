#!/usr/bin/env python3
"""Synthesizes IssieTime's placeholder sounds (no external deps).

Writes each file to assets/sounds/ (bundled by Metro, used on iOS) and to
android/app/src/main/assets/ (copied at startup on Android, see src/sounds.ts).

Run: python3 scripts/generate-sounds.py
These are placeholders - replace them with designed sounds when available (keep the names).
"""
import math
import os
import random
import struct
import wave

RATE = 22050
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIRS = [
    os.path.join(ROOT, "assets", "sounds"),
    os.path.join(ROOT, "android", "app", "src", "main", "assets"),
]


def silence(sec):
    return [0.0] * int(sec * RATE)


def mix_into(buf, start_sec, samples, gain=1.0):
    start = int(start_sec * RATE)
    need = start + len(samples)
    if need > len(buf):
        buf.extend([0.0] * (need - len(buf)))
    for i, s in enumerate(samples):
        buf[start + i] += s * gain


def env_adsr(n, a, d, s, r):
    """a/d/r in seconds, s = sustain level"""
    out = []
    na, nd, nr = int(a * RATE), int(d * RATE), int(r * RATE)
    for i in range(n):
        if i < na:
            v = i / max(1, na)
        elif i < na + nd:
            v = 1 - (1 - s) * (i - na) / max(1, nd)
        else:
            v = s
        if i > n - nr:
            v *= max(0.0, (n - i) / max(1, nr))
        out.append(v)
    return out


def note_freq(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def tone(freq, sec, shape="sine", a=0.005, d=0.08, s=0.6, r=0.08, detune=0.0):
    n = int(sec * RATE)
    env = env_adsr(n, a, d, s, r)
    out = []
    for i in range(n):
        t = i / RATE
        ph = (freq * t) % 1.0
        if shape == "sine":
            v = math.sin(2 * math.pi * freq * t)
        elif shape == "tri":
            v = 4 * abs(ph - 0.5) - 1
        elif shape == "soft-square":
            # band-limited-ish square: first odd harmonics
            v = sum(math.sin(2 * math.pi * freq * k * t) / k for k in (1, 3, 5, 7)) * 0.8
        elif shape == "saw":
            v = sum(math.sin(2 * math.pi * freq * k * t) / k for k in range(1, 8)) * 0.6
        else:
            v = 0
        if detune:
            v = 0.5 * v + 0.5 * math.sin(2 * math.pi * freq * (1 + detune) * t)
        out.append(v * env[i])
    return out


def bell(freq, sec):
    partials = [(1.0, 1.0, 1.6), (2.76, 0.5, 2.6), (5.40, 0.25, 4.0), (8.93, 0.12, 6.0), (0.5, 0.3, 1.2)]
    n = int(sec * RATE)
    out = []
    for i in range(n):
        t = i / RATE
        v = 0.0
        for mult, amp, decay in partials:
            v += amp * math.exp(-decay * t) * math.sin(2 * math.pi * freq * mult * t)
        out.append(v * min(1.0, i / (0.002 * RATE)))
    return out


def normalize(buf, peak=0.85):
    m = max(1e-9, max(abs(x) for x in buf))
    return [x * peak / m for x in buf]


def write(name, buf):
    data = b"".join(struct.pack("<h", int(max(-1, min(1, x)) * 32767)) for x in buf)
    for d in OUT_DIRS:
        os.makedirs(d, exist_ok=True)
        with wave.open(os.path.join(d, name), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(data)
    print("wrote", name, f"{len(buf) / RATE:.2f}s")


def make_tick():
    # soft wood-block click
    n = int(0.06 * RATE)
    rnd = random.Random(1)
    out = []
    for i in range(n):
        t = i / RATE
        body = math.sin(2 * math.pi * 1250 * t) * math.exp(-t * 90)
        click = (rnd.random() * 2 - 1) * math.exp(-t * 600) * 0.3
        out.append(body + click)
    write("tick.wav", normalize(out, 0.5))


def make_chime():
    buf = silence(2.6)
    for k, m in enumerate([76, 83, 88]):  # E5 B5 E6
        mix_into(buf, k * 0.12, bell(note_freq(m), 2.3), 0.5)
    write("end-chime.wav", normalize(buf))


def make_fanfare():
    # "level complete" synth run
    buf = silence(1.8)
    seq = [67, 72, 76, 79, 84]
    for i, m in enumerate(seq):
        mix_into(buf, i * 0.09, tone(note_freq(m), 0.16, "soft-square", s=0.5, r=0.05), 0.35)
    for m in (72, 76, 79, 84):  # final chord
        mix_into(buf, 0.5, tone(note_freq(m), 1.2, "saw", a=0.01, d=0.3, s=0.4, r=0.5, detune=0.004), 0.22)
    write("end-fanfare.wav", normalize(buf))


def make_powerup():
    # rising arcade sweep with sparkle
    sec = 1.1
    n = int(sec * RATE)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / RATE
        f = 300 * (2 ** (t * 3.2))
        f *= 1 + 0.03 * math.sin(2 * math.pi * 28 * t)
        phase += f / RATE
        v = 1 if (phase % 1.0) < 0.5 else -1
        v = 0.6 * v + 0.4 * math.sin(2 * math.pi * phase)
        out.append(v * min(1, t * 40) * max(0.0, 1 - t / sec) ** 0.6)
    buf = out + silence(0.4)
    mix_into(buf, 0.85, bell(note_freq(96), 0.6), 0.4)
    write("end-powerup.wav", normalize(buf, 0.7))


def make_music_adventure():
    # 8-bar loop at 120 bpm, A minor: Am - F - C - G. Bass + arp + light hat.
    bpm = 120
    beat = 60 / bpm
    bars = 8
    buf = silence(bars * 4 * beat)
    chords = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]
    rnd = random.Random(7)
    for bar in range(bars):
        ch = chords[bar % 4]
        t0 = bar * 4 * beat
        # bass on 1 and 3 (+ the "and" of 4)
        for b, dur in ((0, 1.6), (2, 1.2), (3.5, 0.4)):
            mix_into(buf, t0 + b * beat, tone(note_freq(ch[0] - 12), dur * beat, "tri", s=0.7, r=0.05), 0.55)
        # 16th arpeggio, up an octave
        pattern = [0, 1, 2, 1, 0, 2, 1, 2]
        for s16 in range(16):
            m = ch[pattern[s16 % 8]] + 12 + (12 if s16 in (6, 14) else 0)
            mix_into(buf, t0 + s16 * beat / 4, tone(note_freq(m), beat / 4 * 0.9, "soft-square", d=0.05, s=0.3, r=0.03), 0.12)
        # hats on 8ths
        for e in range(8):
            n = int(0.03 * RATE)
            hat = [(rnd.random() * 2 - 1) * math.exp(-i / (0.006 * RATE)) for i in range(n)]
            mix_into(buf, t0 + e * beat / 2, hat, 0.08 if e % 2 else 0.05)
        # kick on 1 and 3
        for b in (0, 2):
            n = int(0.18 * RATE)
            kick = [math.sin(2 * math.pi * (55 + 90 * math.exp(-i / (0.02 * RATE))) * i / RATE) * math.exp(-i / (0.07 * RATE)) for i in range(n)]
            mix_into(buf, t0 + b * beat, kick, 0.45)
    write("music-adventure.wav", normalize(buf, 0.7))


def make_music_relax():
    # slow pad, Dmaj7 - Gmaj7 - Bm7 - Aadd9, 4s each, + sparse bell notes
    buf = silence(16)
    chords = [(62, 66, 69, 73), (55, 59, 62, 66), (59, 62, 66, 69), (57, 61, 64, 71)]
    for k, ch in enumerate(chords):
        for m in ch:
            mix_into(buf, k * 4.0, tone(note_freq(m), 4.6, "sine", a=1.2, d=0.5, s=0.8, r=1.2, detune=0.003), 0.14)
        mix_into(buf, k * 4.0, tone(note_freq(ch[0] - 12), 4.4, "sine", a=0.8, s=0.8, r=1.0), 0.18)
    for t, m in ((1.0, 81), (3.0, 78), (6.0, 83), (9.5, 81), (13.0, 76), (14.5, 78)):
        mix_into(buf, t, bell(note_freq(m), 2.0), 0.08)
    buf = buf[: 16 * RATE]
    # cross-fade the tail into the head so the loop restart is seamless-ish
    fade = int(0.8 * RATE)
    for i in range(fade):
        buf[i] *= i / fade
        buf[-1 - i] *= i / fade
    write("music-relax.wav", normalize(buf, 0.6))


if __name__ == "__main__":
    make_tick()
    make_chime()
    make_fanfare()
    make_powerup()
    make_music_adventure()
    make_music_relax()
