"""Synthesizes Set's feedback sounds: a rising three-note mallet chime for a set, a soft low
two-note drop for a miss.
Usage: python3 -I scripts/make-sounds.py apps/mobile/assets/sounds"""

import array
import math
import sys
import wave

RATE = 44100


def mallet(freq, start, dur, decay, amp, out):
    """Marimba-like note: fundamental plus a fast-decaying 3.93x partial and a 3 ms attack."""
    s0 = int(start * RATE)
    for i in range(int(dur * RATE)):
        t = i / RATE
        env = min(1.0, t / 0.003) * math.exp(-t / decay)
        v = math.sin(2 * math.pi * freq * t)
        v += 0.28 * math.exp(-t / (decay * 0.25)) * math.sin(2 * math.pi * freq * 3.93 * t)
        v += 0.08 * math.exp(-t / (decay * 0.15)) * math.sin(2 * math.pi * freq * 9.2 * t)
        out[s0 + i] += amp * env * v


def thud(freq, start, dur, decay, amp, out):
    """Soft low note with a slight downward pitch bend, for a miss."""
    s0 = int(start * RATE)
    phase = 0.0
    for i in range(int(dur * RATE)):
        t = i / RATE
        f = freq * (1 - 0.12 * min(1.0, t / 0.12))
        phase += 2 * math.pi * f / RATE
        env = min(1.0, t / 0.004) * math.exp(-t / decay)
        v = math.sin(phase) + 0.15 * math.sin(2 * phase)
        out[s0 + i] += amp * env * v


def write(path, samples, peak_db=-3.0):
    peak = max(abs(x) for x in samples) or 1.0
    gain = (10 ** (peak_db / 20)) / peak
    n = len(samples)
    fade = int(0.01 * RATE)  # 10 ms fade-out so the tail never clicks
    data = array.array("h")
    for i, x in enumerate(samples):
        g = gain * (min(1.0, (n - i) / fade))
        data.append(int(max(-1.0, min(1.0, x * g)) * 32767))
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(data.tobytes())


def main(out_dir):
    # Set: C6, E6, G6 at 0 / 45 / 90 ms (the haptic taps land on the same beats).
    s = [0.0] * int(0.55 * RATE)
    mallet(1046.5, 0.000, 0.30, 0.09, 0.55, s)
    mallet(1318.5, 0.045, 0.30, 0.09, 0.60, s)
    mallet(1568.0, 0.090, 0.45, 0.16, 0.75, s)
    write(f"{out_dir}/set.wav", s)

    # Miss: two soft low notes falling a minor third, quieter than the set chime.
    m = [0.0] * int(0.32 * RATE)
    thud(233.1, 0.000, 0.20, 0.06, 0.8, m)
    thud(196.0, 0.075, 0.24, 0.08, 0.8, m)
    write(f"{out_dir}/miss.wav", m, peak_db=-6.0)


if __name__ == "__main__":
    main(sys.argv[1])
