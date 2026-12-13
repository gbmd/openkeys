// Piano timbre model: analysis of a recorded note, interpolation across the keyboard and the
// per-note voice parameters used by the synth. Pure code (no Web Audio), runs in the browser and in Node.
//
// A fitted note is a small plain object (JSON numbers only):
//   m   MIDI note actually analysed        B   inharmonicity coefficient x 1e6 (null = not measurable)
//   a   dB of partials 1..12 relative to the strongest (extrapolated to the moment of the strike)
//   d   decay: [rate of the fundamental in dB/s, exponent g]; partial k decays at d[0] * k^g dB/s
//   nz  hammer noise level relative to the note (0..0.5)     nf  its centre frequency in Hz
//   q   number of partials clearly above the noise
// Only these numbers are kept: the recorded audio itself is never used for playback.

export const NPART = 12;
const LN10 = Math.LN10;
const freqOf = m => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const median = v => {
  const s = v.slice().sort((a, b) => a - b),
    n = s.length;
  return n ? (n & 1 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN;
};
const r1 = v => Math.round(v * 10) / 10;

/* ---------- defaults per register (used where nothing could be measured) ---------- */

/** Typical inharmonicity coefficient of a piano string at this note. */
export function defaultB(m) {
  return clamp(1e-4 * Math.pow(10, (m - 36) / 36), 5e-5, 2e-2);
}
/** Typical decay [dB/s of the fundamental, exponent]: faster for high notes and for high partials. */
export function defaultDecay(m) {
  return [clamp(3 + 0.22 * (m - 36), 2.5, 30), 0.7];
}
export const decayOf = (d, k) => clamp(d[0] * Math.pow(k, d[1]), 0.8, 120);
/** Typical partial levels (dB) for the register: steeper spectral tilt for high notes. */
export function defaultPartials(m) {
  const tilt = clamp(6 + 0.07 * (m - 36), 5, 12),
    f1 = m < 48 ? -2 * ((48 - m) / 12) : 0; // weak fundamental in the bass
  const a = [];
  for (let k = 1; k <= NPART; k++) a.push(f1 * (k === 1 ? 1 : 0) - tilt * Math.log2(k) * (k === 1 ? 0 : 1));
  return a;
}
export function defaultNote(m) {
  return {
    m,
    B: Math.round(defaultB(m) * 1e6),
    a: defaultPartials(m),
    d: defaultDecay(m),
    nz: 0.12,
    nf: 3000,
    q: 0,
  };
}

/* ---------- FFT ---------- */

const plans = new Map();
function plan(M) {
  let p = plans.get(M);
  if (p) return p;
  const bits = Math.log2(M),
    rev = new Uint32Array(M),
    cos = new Float64Array(M / 2),
    sin = new Float64Array(M / 2);
  for (let i = 0; i < M; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  for (let i = 0; i < M / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / M);
    sin[i] = -Math.sin((2 * Math.PI * i) / M);
  }
  p = { rev, cos, sin, re: new Float64Array(M), im: new Float64Array(M) };
  plans.set(M, p);
  return p;
}
const hanns = new Map();
function hann(N) {
  let w = hanns.get(N);
  if (!w) {
    w = new Float64Array(N);
    for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
    hanns.set(N, w);
  }
  return w;
}
/** Power spectrum (M/2 bins) of x[start .. start+N) with a Hann window, zero-padded to M. */
export function powerSpec(x, start, N, M) {
  const { rev, cos, sin, re, im } = plan(M),
    w = hann(N);
  re.fill(0);
  im.fill(0);
  for (let i = 0; i < N; i++) {
    const j = start + i;
    if (j >= 0 && j < x.length) re[rev[i]] = x[j] * w[i];
  }
  for (let size = 2; size <= M; size <<= 1) {
    const half = size >> 1,
      step = M / size;
    for (let i = 0; i < M; i += size)
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j,
          b = a + half,
          tr = re[b] * cos[k] - im[b] * sin[k],
          ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
  }
  const pw = new Float64Array(M / 2);
  for (let i = 0; i < M / 2; i++) pw[i] = re[i] * re[i] + im[i] * im[i];
  return pw;
}

/* ---------- small helpers ---------- */

function highpass(x, sr, fc, q = 0.707) {
  const w = (2 * Math.PI * fc) / sr,
    al = Math.sin(w) / (2 * q),
    c = Math.cos(w),
    a0 = 1 + al;
  const b0 = (1 + c) / 2 / a0,
    b1 = -(1 + c) / a0,
    a1 = (-2 * c) / a0,
    a2 = (1 - al) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
const rms = (x, a, b) => {
  a = Math.max(0, a);
  b = Math.min(x.length, b);
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return b > a ? Math.sqrt(s / (b - a)) : 0;
};
/** Theil-Sen line through (t, y): robust against outliers. */
function robustLine(t, y) {
  const n = t.length,
    sl = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) if (t[j] !== t[i]) sl.push((y[j] - y[i]) / (t[j] - t[i]));
  const s = median(sl),
    b = median(y.map((v, i) => v - s * t[i]));
  return { s, b };
}
/** Onset (sample index) of the note: first time the high-passed envelope passes 35% of its maximum. */
export function findOnset(x, sr) {
  const h = highpass(x, sr, 120),
    hop = Math.round(sr * 0.003),
    env = [];
  let mx = 0;
  for (let i = 0; i + 2 * hop <= h.length; i += hop) {
    const v = rms(h, i, i + 2 * hop);
    env.push(v);
    if (v > mx) mx = v;
  }
  if (mx < 1e-5) return -1;
  let i = env.findIndex(v => v > 0.35 * mx);
  const lvl = env[i];
  while (i > 0 && env[i - 1] > 0.12 * lvl) i--;
  return i * hop;
}

/* ---------- analysis of one recorded note ---------- */

/**
 * Fit the timbre of one recorded note.
 * @param {Float32Array} x  mono audio containing the note (some pre-roll before the strike is welcome)
 * @param {number} sr       sample rate
 * @param {number} target   MIDI note that was asked for
 * @param {{tune?: number, octaves?: boolean}} [o]  tune: cents offset of the piano; octaves: also try the
 *   octave neighbours of target when the asked note does not fit (the setup accepts any octave)
 * @returns the fitted note (see top of file) plus diagnostics in `info`, or null when unusable
 */
export function analyzeNote(x, sr, target, o = {}) {
  if (!x || x.length < sr * 0.8) return null;
  let clip = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 0.98) clip++;
  if (clip / x.length > 0.03) return null;
  const on = findOnset(x, sr);
  if (on < 0) return null;
  const cands = [target];
  if (o.octaves)
    for (const d of [-12, 12, -24, 24]) if (target + d >= 21 && target + d <= 108) cands.push(target + d);
  let best = null;
  for (const m of cands) {
    const r = fitNote(x, sr, on, m, o.tune || 0);
    if (!r) continue;
    // the asked note wins when it is plausible; otherwise the neighbour with the most clear partials
    if (!best || (m !== target && best.q < 4 && r.q > best.q + 1)) best = r;
    if (m === target && ((r.q >= 4 && r.p1 > -30) || (r.q >= 2 && r.p1 > -3))) {
      best = r;
      break;
    }
  }
  return best;
}

function fitNote(x, sr, on, m, tune) {
  const N = 1 << Math.round(Math.log2(0.32 * sr)),
    M = N * 2,
    bin = sr / M,
    fmax = Math.min(0.45 * sr, 12000);
  const f0n = freqOf(m) * Math.pow(2, tune / 1200),
    Bd = defaultB(m);
  // noise reference: the room before the strike (hum, rumble, earlier notes still ringing)
  const preN = on - Math.round(0.06 * sr);
  let pre = null;
  if (preN > 0.15 * sr) pre = powerSpec(x, Math.max(0, preN - N), Math.min(N, preN), M);
  const localNoise = (pw, f) => {
    const w = Math.max(0.5 * f0n, 30),
      a = Math.max(1, Math.floor((f - w) / bin)),
      b = Math.min(pw.length - 1, Math.ceil((f + w) / bin)),
      v = [];
    for (let i = a; i <= b; i++) v.push(pw[i]);
    return median(v) || 1e-20;
  };
  // strongest peak near an expected frequency; returns null when it is not clearly above the noise
  const peakNear = (pw, f, tol) => {
    const a = Math.max(2, Math.floor((f * (1 - tol)) / bin)),
      b = Math.min(pw.length - 3, Math.ceil((f * (1 + tol)) / bin));
    let i = -1,
      v = 0;
    for (let j = a; j <= b; j++)
      if (pw[j] > v && pw[j] >= pw[j - 1] && pw[j] >= pw[j + 1]) ((v = pw[j]), (i = j));
    if (i < 0) return null;
    if (v < 16 * localNoise(pw, f)) return null; // 12 dB over the local floor
    if (pre) {
      let pm = 0;
      for (let j = Math.max(0, i - 6); j <= Math.min(pre.length - 1, i + 6); j++) pm = Math.max(pm, pre[j]);
      if (v < 6 * pm) return null; // hum or an earlier note
    }
    const l = Math.log(pw[i - 1] + 1e-30),
      c = Math.log(pw[i] + 1e-30),
      r = Math.log(pw[i + 1] + 1e-30),
      den = l - 2 * c + r,
      di = den < 0 ? clamp((0.5 * (l - r)) / den, -0.5, 0.5) : 0;
    let e = 0;
    for (let j = i - 4; j <= i + 4; j++) e += pw[j];
    return { f: (i + di) * bin, e };
  };
  // 1. frequencies of the partials in a frame just after the attack -> f0 and inharmonicity
  const ref = powerSpec(x, on + Math.round(0.06 * sr), N, M),
    pts = [];
  for (let k = 1; k <= NPART; k++) {
    const fe = k * f0n * Math.sqrt(1 + Bd * k * k);
    if (fe > fmax) break;
    const p = peakNear(ref, fe, 0.025);
    if (p) pts.push({ k, f: p.f, e: p.e });
  }
  if (pts.length < 2) return null;
  // energy at half the fundamental (and its odd multiple) means the played note is an octave lower
  {
    const top = Math.max(...pts.map(p => p.e)),
      h1 = peakNear(ref, 0.5 * f0n, 0.02),
      h3 = peakNear(ref, 1.5 * f0n, 0.02);
    if (h1 && h3 && h1.e > 0.01 * top && h3.e > 0.01 * top) return null;
  }
  let f0 = f0n,
    B = null,
    use = pts.slice();
  const fit = () => {
    // (f/k)^2 = f0^2 (1 + B k^2): least squares line in k^2
    const n = use.length;
    let sx = 0,
      sy = 0,
      sxx = 0,
      sxy = 0;
    for (const p of use) {
      const X = p.k * p.k,
        Y = (p.f / p.k) ** 2;
      sx += X;
      sy += Y;
      sxx += X * X;
      sxy += X * Y;
    }
    const den = n * sxx - sx * sx;
    if (n < 4 || den < 1e-9) return { c: sy / n, s: 0, lin: false };
    const s = (n * sxy - sx * sy) / den;
    return { c: (sy - s * sx) / n, s, lin: true };
  };
  let fr = fit();
  for (let it = 0; it < 4 && use.length > 3; it++) {
    let worst = -1,
      wc = 8;
    use.forEach((p, i) => {
      const fp = Math.sqrt(fr.c + fr.s * p.k * p.k) * p.k,
        cents = Math.abs(1200 * Math.log2(p.f / fp));
      if (cents > wc) ((wc = cents), (worst = i));
    });
    if (worst < 0) break;
    use.splice(worst, 1);
    fr = fit();
  }
  f0 = Math.sqrt(Math.max(fr.c, 1)) || f0n;
  const kmax = Math.max(...use.map(p => p.k));
  if (fr.lin && kmax >= 6 && use.length >= 5) B = clamp(fr.s / fr.c, 1e-5, 3e-2);
  // a fundamental that is far from what was asked: this is not the right note
  if (Math.abs(1200 * Math.log2(f0 / f0n)) > 120) return null;
  const Bu = B == null ? Bd : B;
  const fk = k => k * f0 * Math.sqrt(1 + Bu * k * k);
  // 2. levels of every partial in frames over ~1.6 s -> level at the strike and decay rate
  const hops = [],
    step = Math.round(0.2 * sr);
  for (let s = on + Math.round(0.04 * sr), j = 0; s + N <= x.length && j < 9; s += step, j++) hops.push(s);
  if (hops.length < 3) return null;
  const rows = []; // per partial: {t[], db[]}
  for (let k = 1; k <= NPART; k++) rows.push({ t: [], db: [] });
  for (const s of hops) {
    const pw = powerSpec(x, s, N, M),
      tc = (s - on + N / 2) / sr;
    for (let k = 1; k <= NPART; k++) {
      const row = rows[k - 1];
      if (fk(k) > fmax || row.stop) continue;
      const p = peakNear(pw, fk(k), 0.012);
      if (p) {
        row.t.push(tc);
        row.db.push(10 * Math.log10(p.e));
      } else row.stop = true; // sunk into the noise: stop collecting (keeps the fit honest)
    }
  }
  const lev = [],
    dec = [];
  for (let k = 1; k <= NPART; k++) {
    const { t, db } = rows[k - 1];
    if (t.length >= 3) {
      const { s, b } = robustLine(t, db);
      lev.push(b);
      dec.push(clamp(-s, 0.8, 90));
    } else if (t.length >= 1) {
      lev.push(db[0] + 0.5 * 6 * t[0]); // one frame: assume ~6 dB/s
      dec.push(null);
    } else {
      lev.push(null);
      dec.push(null);
    }
  }
  const have = lev.filter(v => v != null);
  if (have.length < 2) return null;
  const top = Math.max(...have),
    a = lev.map(v => (v == null ? null : v - top));
  // measured levels of a single note are ragged (strike point, room, phone): pull them towards the note's
  // own spectral tilt so a lucky or unlucky partial does not end up in the model
  {
    const ks = [],
      vs = [];
    a.forEach((v, k) => {
      if (v != null) (ks.push(Math.log2(k + 1)), vs.push(v));
    });
    if (ks.length >= 3) {
      const l = robustLine(ks, vs);
      a.forEach((v, k) => {
        if (v != null && k > 0) {
          const e = l.b + l.s * Math.log2(k + 1);
          a[k] = Math.max(-50, e + clamp(v - e, -12, 8));
        }
      });
    }
  }
  // fill gaps: missing partials inside the series are interpolated, the tail continues with -4 dB/partial
  let last = -1;
  for (let k = 0; k < NPART; k++) if (a[k] != null) last = k;
  for (let k = 0; k < NPART; k++) {
    if (a[k] != null) continue;
    if (k > last) a[k] = Math.max(-60, a[last] - 4 * (k - last));
    else {
      let lo = k - 1;
      while (lo >= 0 && a[lo] == null) lo--;
      let hi = k + 1;
      while (hi < NPART && a[hi] == null) hi++;
      a[k] = lo < 0 ? a[hi] - 3 * (hi - k) : a[lo] + ((a[hi] - a[lo]) * (k - lo)) / (hi - lo);
    }
  }
  // decay of partial k ~ d1 * k^g: robust line through log(rate) over log(k)
  const df = defaultDecay(m),
    dp = [];
  dec.forEach((v, k) => {
    if (v != null && rows[k].t.length >= 4) dp.push([Math.log2(k + 1), Math.log(v)]);
  });
  let dd = df;
  if (dp.length >= 3) {
    const l = robustLine(
      dp.map(p => p[0]),
      dp.map(p => p[1]),
    );
    const g = clamp(l.s / Math.LN2, 0, 1.5);
    // keep the level at k = 4 where the data is, then move back to k = 1
    dd = [clamp(Math.exp(l.b + l.s * 2) / Math.pow(4, g), 0.8, 60), g];
  } else if (dp.length)
    dd = [clamp(Math.exp(median(dp.map(p => p[1]))) / Math.pow(2, df[1]), 0.8, 60), df[1]];
  // 3. the hammer: noise burst in the first 30 ms above 1.5 kHz, compared with the tonal sound
  const hp = highpass(x, sr, 1500),
    n30 = Math.round(0.03 * sr),
    tA = rms(x, on + Math.round(0.05 * sr), on + Math.round(0.35 * sr)),
    hA = rms(hp, on - Math.round(0.002 * sr), on + n30),
    hS = rms(hp, on + Math.round(0.08 * sr), on + Math.round(0.3 * sr));
  const nz = tA > 0 ? clamp(Math.sqrt(Math.max(0, hA * hA - hS * hS)) / tA, 0, 0.5) : 0;
  let nf = 3000;
  if (nz > 0.02) {
    const pw = powerSpec(hp, on - Math.round(0.002 * sr), 1024, 1024),
      b = sr / 1024;
    let s0 = 0,
      s1 = 0;
    for (let i = Math.ceil(1500 / b); i < pw.length && i * b < 10000; i++) {
      s0 += pw[i];
      s1 += pw[i] * i * b;
    }
    if (s0 > 0) nf = clamp(s1 / s0, 1500, 6000);
  }
  return {
    m,
    B: B == null ? null : Math.round(B * 1e6),
    a: a.map(v => Math.round(Math.min(0, v))),
    d: [r1(dd[0]), Math.round(dd[1] * 100) / 100],
    nz: Math.round(nz * 100) / 100,
    nf: Math.round(nf / 50) * 50,
    q: have.length,
    info: { f0, cents: 1200 * Math.log2(f0 / freqOf(m)), p1: a[0] == null ? -99 : a[0], N: have.length },
  };
}
/** The compact stored form of a fitted note (no diagnostics). */
export function compact(n) {
  const { info, ...c } = n; // eslint-disable-line no-unused-vars
  return c;
}

/* ---------- the model across the keyboard ---------- */

/** Roll-off of a phone microphone at low frequencies: gain (dB) to put back on a measured partial. */
export function micFix(f) {
  return f >= 150 ? 0 : Math.min(6, 8 * Math.log2(150 / f));
}

function lerpAt(pts, m) {
  // pts: [[m, v]] sorted; piecewise linear, flat outside
  if (!pts.length) return null;
  if (m <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (m <= pts[i][0]) {
      const [m0, v0] = pts[i - 1],
        [m1, v1] = pts[i];
      return v0 + ((v1 - v0) * (m - m0)) / (m1 - m0 || 1);
    }
  return pts[pts.length - 1][1];
}
export function isModel(model) {
  return !!(model && Array.isArray(model.n) && model.n.length >= 3);
}
/** Build the stored model from fitted notes (drops anything without enough partials). */
export function buildModel(notes) {
  const n = notes
    .filter(v => v && v.q >= 2)
    .map(compact)
    .sort((p, q) => p.m - q.m);
  // one entry per MIDI note: keep the one with most partials
  const out = [];
  for (const v of n) {
    const l = out[out.length - 1];
    if (l && l.m === v.m) {
      if (v.q > l.q) out[out.length - 1] = v;
    } else out.push(v);
  }
  // a lone odd decay or B (a bad recording of one key) is replaced by the median of its neighbours' ratios
  const rd = out.map(v => [Math.log(v.d[0] / defaultDecay(v.m)[0]), v.d[1]]),
    rb = out.map(v => (v.B ? Math.log((v.B * 1e-6) / defaultB(v.m)) : null));
  out.forEach((v, i) => {
    const near = i2 => (i2 < 0 || i2 >= out.length ? null : i2);
    const med = g => {
      const vals = [i - 1, i, i + 1]
        .map(near)
        .filter(j => j != null)
        .map(j => rd[j][g]);
      const md = vals.length >= 3 ? median(vals) : rd[i][g];
      return g === 0 && Math.abs(rd[i][0] - md) < Math.log(1.8)
        ? rd[i][0]
        : g === 0
          ? md
          : (rd[i][1] + md) / 2;
    };
    v.d = [r1(defaultDecay(v.m)[0] * Math.exp(med(0))), Math.round(med(1) * 100) / 100];
    if (v.B) {
      const vals = [i - 1, i, i + 1]
        .map(near)
        .filter(j => j != null && rb[j] != null)
        .map(j => rb[j]);
      if (vals.length >= 3) v.B = Math.round(defaultB(v.m) * Math.exp(median(vals)) * 1e6);
    }
  });
  return { v: 1, n: out };
}
/**
 * Timbre of any key (MIDI 21..108) from the analysed notes: piecewise linear in MIDI. Values that are
 * measured relative to a typical piano (B, decay) are interpolated as ratios of the register defaults, so
 * outside the measured range the model keeps its character but follows the usual trend.
 */
export function timbreAt(model, m) {
  const N = isModel(model) ? model.n : [],
    def = defaultNote(m);
  if (!N.length) return def;
  // levels per partial
  const a = [];
  for (let k = 0; k < NPART; k++)
    a.push(
      lerpAt(
        N.map(v => [v.m, v.a[k]]),
        m,
      ),
    );
  // pull the interpolated levels towards their own tilt (see analyzeNote)
  {
    const ks = a.map((_, k) => Math.log2(k + 1)),
      l = robustLine(ks, a);
    for (let k = 1; k < NPART; k++) a[k] = l.b + l.s * ks[k] + 0.85 * (a[k] - (l.b + l.s * ks[k]));
  }
  // inharmonicity: ratio to the default curve (log), only notes where it was measurable
  const bp = N.filter(v => v.B).map(v => [v.m, Math.log((v.B * 1e-6) / defaultB(v.m))]);
  const lb = bp.length ? lerpAt(bp, m) : 0,
    B = clamp(defaultB(m) * Math.exp(clamp(lb, -2.5, 2.5)), 2e-5, 3e-2);
  const d = [
    clamp(
      defaultDecay(m)[0] *
        Math.exp(
          lerpAt(
            N.map(v => [v.m, Math.log(v.d[0] / defaultDecay(v.m)[0])]),
            m,
          ),
        ),
      0.8,
      60,
    ),
    clamp(
      lerpAt(
        N.map(v => [v.m, v.d[1]]),
        m,
      ),
      0,
      1.5,
    ),
  ];
  const nz = lerpAt(
      N.map(v => [v.m, v.nz]),
      m,
    ),
    nf = lerpAt(
      N.map(v => [v.m, v.nf]),
      m,
    );
  return { m, B: Math.round(B * 1e6), a, d, nz, nf, q: N.length };
}

/**
 * Everything the synth needs for one key: partial frequencies, gains (linear, normalised to a total of
 * 1) and decay rates, the number of strings and detune, the hammer noise. `vel` 0..1 brightens the tone.
 */
export function voiceParams(model, m, vel = 0.8, tune = 0) {
  const t = timbreAt(model, m),
    B = t.B * 1e-6,
    f0 = freqOf(m) * Math.pow(2, clamp(tune, -60, 60) / 1200),
    parts = [];
  let tot = 0;
  for (let k = 1; k <= NPART; k++) {
    const f = k * f0 * Math.sqrt(1 + B * k * k);
    if (f > 12000) break;
    let db = t.a[k - 1] + micFix(f) * (k <= 3 ? 1 : 0);
    if (k === 1) db = Math.max(db, m < 52 ? -9 - (52 - m) * 0.1 : -30); // a phone hardly hears the lowest partial
    db += (vel - 0.8) * 12 * Math.log2(k); // harder strike -> brighter
    db -= f > 6000 ? (f - 6000) / 600 : 0; // soften the very top
    const g = Math.pow(10, db / 20),
      dk = decayOf(t.d, k);
    parts.push({ k, f, g, d: dk });
    tot += g * g;
  }
  const norm = 1 / Math.sqrt(tot || 1);
  for (const p of parts) p.g *= norm;
  return {
    m,
    f0,
    B,
    parts,
    strings: m < 33 ? 1 : m < 48 ? 2 : 3,
    detune: clamp(0.5 + 0.02 * Math.abs(m - 60), 0.4, 1.4), // cents between the strings of a note
    nz: Math.max(t.nz, 0.04) * (0.5 + vel),
    nf: t.nf,
    rel: clamp(0.5 - (m - 21) * 0.004, 0.12, 0.5), // time constant of the damper (s)
  };
}

/** The strings of a note as [detune factor, weight]: the outer strings are weaker, so the beating never cancels fully. */
export function stringsOf(n) {
  return n === 1
    ? [[0, 1]]
    : n === 2
      ? [
          [-0.5, 1],
          [0.5, 0.6],
        ]
      : [
          [-1, 0.4],
          [0, 1],
          [1, 0.4],
        ];
}
/** Offline additive rendering of a voice (used by tests and tests/tools/timbre.mjs; the browser uses Web Audio). */
export function renderVoice(v, sr, seconds, seed = 1) {
  const n = Math.round(sr * seconds),
    y = new Float32Array(n);
  const per = stringsOf(v.strings);
  const wsum = per.reduce((q, z) => q + z[1], 0);
  for (const p of v.parts) {
    const k = LN10 / 20,
      w = (2 * Math.PI * p.f) / sr;
    for (const [s, wt] of per) {
      const ws = w * Math.pow(2, (s * v.detune) / 1200),
        gs = (p.g * wt) / wsum;
      let ph = 0;
      for (let i = 0; i < n; i++) {
        y[i] += gs * Math.exp(-k * p.d * (i / sr)) * Math.sin(ph);
        ph += ws;
      }
    }
  }
  // hammer noise: band-passed noise burst, ~8 ms
  let r = 12345 + seed,
    lp = 0,
    hp = 0;
  const a = Math.exp((-2 * Math.PI * v.nf) / sr),
    nn = Math.round(sr * 0.04);
  for (let i = 0; i < nn && i < n; i++) {
    r = (r * 1664525 + 1013904223) >>> 0;
    const u = r / 2147483648 - 1;
    lp = lp * a + u * (1 - a);
    hp = u - lp; // crude high-pass
    y[i] += v.nz * 0.5 * hp * Math.exp(-i / (0.008 * sr));
  }
  return y;
}
