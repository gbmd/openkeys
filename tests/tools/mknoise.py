"""Synthetic noisy piano recordings for the detector's noise tests (tests/tools/eval-noise.mjs).

    python3 mknoise.py OUTDIR            writes OUTDIR/noise_<kind>_<snr>.wav + .txt (labels)
    python3 mknoise.py --mix IN.wav KIND SNR_DB OUT.wav
                                         mixes one noise kind into any recording (e.g. your own setup
                                         recording, for private tests; keep the result out of git)

Every file has 3.5 s of room noise first (like the setup's quiet phase), then 11 notes (low to high)
4 s apart, each with a ~130 Hz key knock like a real upright, a phone-mic high-pass and a bit of
clipping-free level variation (high notes are quieter). The noise kinds are mixed in at a given SNR
(piano note RMS in its first 0.5 s over noise RMS):

  pink    steady fan, 1/f noise            brown   rumble / air conditioning, 1/f^2
  hum     mains hum 50 + 100 + 150 Hz      fridge  tonal hum at a musical pitch (A#3 233 Hz + 2nd partial)
  babble  speech-like: band noise 200-3000 Hz, modulated at syllable rate (3-6 Hz)
  bumps   door / knock thumps: short low-frequency transients in the silent gaps

Labels (Audacity format): "ASK <note>" just before the key strike, "END" when the note has died away
(everything between END and the next ASK is silence: anything detected there is a ghost).
"""
import numpy as np, wave, sys, os

sr = 48000
NOTES = [36, 38, 45, 48, 55, 60, 64, 67, 72, 79, 84]
GAP, LEAD = 4.0, 3.5
SNRS = [20, 10, 4]
KINDS = ["pink", "brown", "hum", "fridge", "babble", "bumps"]
NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
nm = lambda m: NAMES[m % 12] + str(m // 12 - 1)


def note(m, dur, rng, detune=-15.0):
    f0 = 440 * 2 ** ((m - 69) / 12) * 2 ** (detune / 1200)
    t = np.arange(int(sr * dur)) / sr
    y = np.zeros_like(t)
    B = 0.00025 * 2 ** ((48 - m) / 12) if m < 72 else 0.0002
    strings = [0, 1.2, -0.9] if m >= 44 else [0, 1.5]
    for k in range(1, 16):
        fk = f0 * k * np.sqrt(1 + B * k * k)
        if fk > 5000:
            break
        a = (1.0 / k**0.6) * (0.5 if k == 1 and m < 48 else 1)
        dec = 1.2 + 0.25 * k + (48 - min(m, 48)) * 0.01
        for c in strings:
            y += a * np.sin(2 * np.pi * fk * 2 ** (c / 1200) * t + rng.uniform(0, 6.28)) * np.exp(-t * dec)
    y *= np.minimum(1, t / 0.003) / len(strings)
    amp = 0.30 if m < 60 else 0.22 if m < 72 else 0.10  # quiet high notes
    return y * amp


def knock(rng, dur=0.12, f=130.0, amp=0.10):
    """Key knock: a short thump of the action, as loud as a quiet high note."""
    t = np.arange(int(sr * dur)) / sr
    return amp * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t * 30) * np.minimum(1, t / 0.002)


def hpf(y, fc):
    w = np.tan(np.pi * fc / sr)
    q = 0.707
    n = 1 / (1 + w / q + w * w)
    b0, b1, b2 = n, -2 * n, n
    a1 = 2 * (w * w - 1) * n
    a2 = (1 - w / q + w * w) * n
    out = np.zeros_like(y)
    x1 = x2 = y1 = y2 = 0.0
    for i, x in enumerate(y):
        o = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, x
        y2, y1 = y1, o
        out[i] = o
    return out


def colored(L, rng, power):
    """Noise with a 1/f^power power spectrum, unit RMS."""
    X = np.fft.rfft(rng.normal(size=L))
    f = np.fft.rfftfreq(L, 1 / sr)
    f[0] = f[1]
    X *= f ** (-power / 2)
    X[0] = 0
    y = np.fft.irfft(X, L)
    return y / np.sqrt(np.mean(y**2))


def band(L, rng, lo, hi):
    X = np.fft.rfft(rng.normal(size=L))
    f = np.fft.rfftfreq(L, 1 / sr)
    X[(f < lo) | (f > hi)] = 0
    y = np.fft.irfft(X, L)
    return y / np.sqrt(np.mean(y**2))


def make_noise(kind, L, rng, quiet_from):
    t = np.arange(L) / sr
    if kind == "pink":
        return colored(L, rng, 1.0)
    if kind == "brown":
        return colored(L, rng, 2.0)
    if kind == "hum":
        y = np.sin(2 * np.pi * 50 * t) + 1.0 * np.sin(2 * np.pi * 100 * t + 1) + 0.5 * np.sin(2 * np.pi * 150 * t + 2)
        return y / np.sqrt(np.mean(y**2)) + 0.05 * rng.normal(size=L)
    if kind == "fridge":
        f = 440 * 2 ** ((58 - 69) / 12)  # A#3 = 233 Hz, a compressor hum a little off pitch
        y = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * 2 * f * t + 1) + 0.15 * np.sin(2 * np.pi * 3 * f * t)
        return y / np.sqrt(np.mean(y**2)) + 0.05 * rng.normal(size=L)
    if kind == "babble":
        y = band(L, rng, 200, 3000)
        env = np.zeros(L)
        for r in (3.1, 4.3, 5.7):  # a few syllable-rate modulators, slowly drifting
            env += 0.5 + 0.5 * np.sin(2 * np.pi * r * t + rng.uniform(0, 6.28) + 2 * np.sin(2 * np.pi * 0.3 * t))
        env = np.clip(env / 3, 0, 1) ** 2
        y = y * env
        return y / np.sqrt(np.mean(y**2))
    if kind == "bumps":
        y = 0.02 * colored(L, rng, 1.0)
        # a door/knock thump every ~2 s after the quiet phase: 60-200 Hz, ~80 ms
        for s in np.arange(quiet_from, L / sr - 0.5, 2.1) + rng.uniform(0, 0.4):
            i = int(s * sr)
            n = int(0.25 * sr)
            tt = np.arange(n) / sr
            f = rng.uniform(60, 200)
            y[i : i + n] += (
                rng.uniform(0.6, 1.0) * np.sin(2 * np.pi * f * tt) * np.exp(-tt * rng.uniform(15, 30)) * np.minimum(1, tt / 0.003)
            )[: L - i]
        return y / np.sqrt(np.mean(y**2))
    raise ValueError(kind)


def piano_track(seed):
    rng = np.random.default_rng(seed)
    L = int(sr * (LEAD + GAP * len(NOTES) + 1.5))
    y = np.zeros(L)
    labels = []
    ref = []
    for i, m in enumerate(NOTES):
        s = int(sr * (LEAD + i * GAP))
        seg = note(m, 2.4, rng)
        kn = knock(rng)
        seg[: len(kn)] += kn
        y[s : s + len(seg)] += seg[: L - s]
        ref.append(np.sqrt(np.mean(seg[: int(0.5 * sr)] ** 2)))
        labels += [(s / sr - 0.15, "ASK " + nm(m)), (s / sr + 2.2, "END")]
    return y, labels, float(np.mean(ref))


def write(path, y):
    y = np.clip(y, -1, 1)
    w = wave.open(path, "wb")
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes((y * 32767).astype(np.int16).tobytes())
    w.close()


def main(out):
    os.makedirs(out, exist_ok=True)
    y0, labels, ref = piano_track(7)
    y0 = hpf(y0, 130)  # phone mic
    lab = "".join(f"{t:.3f}\t{t:.3f}\t{x}\n" for t, x in [(0, "quiet: room noise")] + labels)
    for kind in ["clean"] + KINDS:
        for snr in [None] if kind == "clean" else SNRS:
            rng = np.random.default_rng(11 + (KINDS.index(kind) if kind != "clean" else 0) * 7 + (snr or 0))
            y = y0.copy()
            if kind == "clean":
                y += 0.002 * rng.normal(size=len(y))  # the same faint mic hiss as the other fixtures
            else:
                n = make_noise(kind, len(y), rng, LEAD - 0.3)
                n = hpf(n, 60) if kind in ("hum", "brown") else n
                n *= ref / 10 ** (snr / 20) / np.sqrt(np.mean(n**2))
                if kind == "bumps":  # bumps are measured by their peak: keep them below clipping
                    n *= 1.0
                y += n + 0.0008 * rng.normal(size=len(y))
            name = "noise_clean" if kind == "clean" else f"noise_{kind}_{snr}"
            write(os.path.join(out, name + ".wav"), y)
            open(os.path.join(out, name + ".txt"), "w").write(lab)
            print(name)


def mix(src, kind, snr, dst):
    """Mix noise into a recording. SNR is relative to the loud parts (top 20% of 100 ms windows)."""
    w = wave.open(src)
    assert w.getframerate() == sr and w.getsampwidth() == 2, "needs a 48 kHz 16-bit WAV"
    y = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768
    if w.getnchannels() > 1:
        y = y.reshape(-1, w.getnchannels())[:, 0]
    k = sr // 10
    r = np.sqrt(np.mean(y[: len(y) // k * k].reshape(-1, k) ** 2, axis=1))
    ref = np.sqrt(np.mean(np.sort(r)[-max(1, len(r) // 5) :] ** 2))
    rng = np.random.default_rng(3)
    n = make_noise(kind, len(y), rng, 3.2)
    n = hpf(n, 60) if kind in ("hum", "brown") else n
    n[: int(2.95 * sr)] *= 0.3 if kind == "bumps" else 1  # keep the setup's quiet phase usable
    n *= ref / 10 ** (snr / 20) / np.sqrt(np.mean(n**2))
    write(dst, y + n)


if __name__ == "__main__":
    if sys.argv[1] == "--mix":
        mix(sys.argv[2], sys.argv[3], float(sys.argv[4]), sys.argv[5])
    else:
        main(sys.argv[1])
