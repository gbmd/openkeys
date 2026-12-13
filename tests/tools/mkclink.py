"""Household noises for the key-choice test: a glass put down (short bright clink), a cup on a table
(thud), a knock; then one real piano E4. Usage: python3 mkclink.py out.wav"""
import numpy as np, wave, sys
sr = 48000; rng = np.random.default_rng(7)
def clink(f0):
    t = np.arange(int(sr * 0.4)) / sr; y = np.zeros_like(t)
    for r, a in [(1, 1), (2.76, 0.6), (5.4, 0.4), (8.9, 0.2)]:   # inharmonic, like glass
        y += a * np.sin(2 * np.pi * f0 * r * t + rng.uniform(0, 6)) * np.exp(-t * 18)
    return 0.35 * y
def thud():
    t = np.arange(int(sr * 0.3)) / sr
    return 0.6 * np.sin(2 * np.pi * 110 * t) * np.exp(-t * 30) + 0.2 * rng.normal(0, 1, len(t)) * np.exp(-t * 60)
def piano(m):
    f = 440 * 2 ** ((m - 69) / 12); t = np.arange(int(sr * 2.0)) / sr; y = np.zeros_like(t)
    for k, a in enumerate([1, 0.6, 0.35, 0.25, 0.15], 1): y += a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (1.5 + k * 0.6))
    return 0.3 * y * np.minimum(1, t / 0.003)
events = [(1.5, clink(1318)), (3.0, thud()), (4.5, clink(659)), (6.0, clink(1046)), (7.5, thud()), (9.5, piano(64))]
y = np.zeros(int(sr * 12.5))
for at, seg in events: s = int(at * sr); y[s:s + len(seg)] += seg
y += rng.normal(0, 0.002, len(y)); y = np.clip(y, -1, 1)
w = wave.open(sys.argv[1], 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y * 32767).astype(np.int16).tobytes()); w.close()
