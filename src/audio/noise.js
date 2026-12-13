// Background-noise model for the detector (pure, runs in the browser and in Node).
//
// `NoiseFloor` keeps a per-bin estimate of the background power spectrum (room noise, fan, mains hum, a
// fridge's tonal hum). It is learned once at the start (setup's quiet phase, `learn`) and then follows the
// room slowly: it falls quickly when a bin gets quieter and rises slowly (and never faster than 3x per
// frame) when it gets louder, so a played note is not mistaken for noise. `subtract` removes it from a
// spectrum (spectral subtraction, floored at 0), `level` gives the noise level in a band.
// `pack` / `unpack` turn the profile into a short string that the setup stores in state.piano.

const SMOOTH = 1 / 3;
export const NOISE = {
  down: 0.03, // follow a drop in noise (per frame)
  up: 0.012, // follow a rise in noise (per frame), capped at UPCAP x the current estimate
  upcap: 3,
  k: 2.2, // over-subtraction: a noise bin fluctuates around its mean
  eps: 1e-9,
};

export class NoiseFloor {
  constructor(nbins) {
    this.n = new Float32Array(nbins);
    this.sm = new Float32Array(nbins);
    this.frames = 0;
  }
  get ready() {
    return this.frames > 0;
  }
  /** Smooth over 3 bins (a noise bin is exponentially distributed; its neighbours are the same noise). */
  _smooth(pw) {
    const s = this.sm,
      L = pw.length;
    s[0] = pw[0];
    for (let i = 1; i < L - 1; i++) s[i] = (pw[i - 1] + pw[i] + pw[i + 1]) * SMOOTH;
    s[L - 1] = pw[L - 1];
    return s;
  }
  reset() {
    this.n.fill(0);
    this.frames = 0;
  }
  /** Setup's quiet phase: plain average of the frames so far. */
  learn(pw) {
    const s = this._smooth(pw),
      n = this.n,
      a = 1 / Math.min(++this.frames, 120);
    for (let i = 0; i < n.length; i++) n[i] += a * (s[i] - n[i]);
  }
  /** Normal operation: follow the background (min-statistics like: down fast, up slowly). */
  track(pw, upScale = 1, gain = 1) {
    const s = this._smooth(pw),
      n = this.n;
    if (!this.frames++) {
      n.set(s);
      return;
    }
    const { upcap, eps } = NOISE,
      down = NOISE.down * gain,
      up = NOISE.up * upScale * gain;
    for (let i = 0; i < n.length; i++) {
      const v = s[i],
        c = n[i];
      n[i] = v < c ? c + down * (v - c) : c + up * (Math.min(v, upcap * c + eps) - c);
    }
  }
  /** out[i] = max(0, pw[i] - k * noise[i]) */
  subtract(pw, out, k = NOISE.k) {
    const n = this.n;
    for (let i = 0; i < pw.length; i++) {
      const v = pw[i] - k * n[i];
      out[i] = v > 0 ? v : 0;
    }
    return out;
  }
  /** Sum of the noise power in bins [a, b). */
  band(a, b) {
    let s = 0;
    for (let i = a; i < Math.min(b, this.n.length); i++) s += this.n[i];
    return s;
  }
  /** Compact string of the profile for state.piano: 1 byte per bin in 0.5 dB steps from -80 dB (below ~5 kHz). */
  pack(sr, fmax = 5000) {
    const bin = sr / (2 * this.n.length),
      m = Math.min(this.n.length, Math.ceil(fmax / bin)),
      u = new Uint8Array(m);
    for (let i = 0; i < m; i++)
      u[i] = Math.max(0, Math.min(255, Math.round(2 * (10 * Math.log10(this.n[i] + 1e-12) + 80))));
    let s = '';
    for (let i = 0; i < m; i += 0x2000) s += String.fromCharCode(...u.subarray(i, i + 0x2000));
    return { sr, b: btoa(s) };
  }
  /** Load a profile made by pack() (also from another sample rate: bins are mapped by frequency). */
  unpack(p, sr) {
    if (!p || !p.b || !p.sr) return false;
    let u;
    try {
      u = Uint8Array.from(atob(p.b), c => c.charCodeAt(0));
    } catch (e) {
      return false;
    }
    if (u.length < 50) return false;
    const n = this.n,
      binIn = p.sr / (2 * this.n.length),
      bin = sr / (2 * n.length);
    for (let i = 0; i < n.length; i++) {
      const j = Math.min(u.length - 1, Math.round((i * bin) / binIn));
      n[i] = Math.pow(10, (u[j] / 2 - 80) / 10) - 1e-12;
      if (i * bin > 5000) n[i] = n[Math.max(0, i - 1)]; // above the stored range: hold the last value
    }
    this.frames = 1;
    return true;
  }
}
