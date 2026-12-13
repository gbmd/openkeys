// Pure signal processing: YIN pitch detection, FFT, overtone analysis.
export function yin(x, sr, d, fmin = 55) {
  const W = x.length >> 1,
    tMin = Math.max(2, Math.floor(sr / 1700)),
    tMax = Math.min(W - 1, Math.ceil(sr / fmin));
  let run = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) {
      const v = x[j] - x[j + tau];
      s += v * v;
    }
    run += s;
    d[tau] = run > 0 ? (s * tau) / run : 1;
  }
  let tau = -1;
  for (let t = tMin; t <= tMax; t++) {
    if (d[t] < 0.15) {
      while (t + 1 <= tMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) {
    let mi = tMin;
    for (let t = tMin; t <= tMax; t++) if (d[t] < d[mi]) mi = t;
    if (d[mi] < 0.3) tau = mi;
    else return [0, 0];
  }
  let tb = tau;
  if (tau > 1 && tau < tMax) {
    const a = d[tau - 1],
      b = d[tau],
      c = d[tau + 1],
      den = a + c - 2 * b;
    if (den > 0) tb = tau + (a - c) / (2 * den);
  }
  return [sr / tb, 1 - d[tau]];
}
export const FFT = { N: 0 };
export function fftSetup(N) {
  FFT.N = N;
  FFT.re = new Float32Array(N);
  FFT.im = new Float32Array(N);
  FFT.win = new Float32Array(N);
  FFT.pw = new Float32Array(N / 2);
  for (let i = 0; i < N; i++) FFT.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const bits = Math.log2(N);
  FFT.rev = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    FFT.rev[i] = r;
  }
  FFT.cos = new Float32Array(N / 2);
  FFT.sin = new Float32Array(N / 2);
  for (let i = 0; i < N / 2; i++) {
    FFT.cos[i] = Math.cos((2 * Math.PI * i) / N);
    FFT.sin[i] = -Math.sin((2 * Math.PI * i) / N);
  }
}
export function powerSpectrum(x) {
  const { N, re, im, win, rev, cos, sin, pw } = FFT,
    o = x.length - N;
  for (let i = 0; i < N; i++) {
    re[rev[i]] = x[o + i] * win[i];
    im[rev[i]] = 0;
  }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1,
      step = N / size;
    for (let i = 0; i < N; i += size)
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
  for (let i = 0; i < N / 2; i++) pw[i] = re[i] * re[i] + im[i] * im[i];
  return pw;
}
export function pkPow(pw, bin, f) {
  const i = Math.round(f / bin);
  let s = 0;
  for (let j = i - 1; j <= i + 1; j++) if (j > 0 && j < pw.length) s += pw[j];
  return s;
}
export function subEv(pw, bin, f, r) {
  const fc = f / r;
  let tot = 0,
    ex = 0;
  for (let k = 1; k <= 4 * r && k * fc < 4000; k++) {
    const p = pkPow(pw, bin, k * fc);
    tot += p;
    if (k % r) ex += p;
  }
  return tot > 0 ? ex / tot : 0;
}
export function harmMatch(pw, bin, f) {
  let h = 0,
    tot = 0;
  for (let k = 1; k <= 10 && k * f < 4000; k++) h += pkPow(pw, bin, k * f);
  const i0 = Math.floor(40 / bin),
    i1 = Math.min(pw.length - 1, Math.ceil(4000 / bin));
  for (let i = i0; i <= i1; i++) tot += pw[i];
  return tot > 0 ? h / tot : 0;
}
/** Biquad high-pass sections (RBJ) of a 4th-order Butterworth: [[b0,b1,b2,a1,a2], ...]. */
export function hp4Coefs(fc, sr) {
  const w = (2 * Math.PI * fc) / sr,
    c = Math.cos(w);
  return [0.5412, 1.3066].map(q => {
    const al = Math.sin(w) / (2 * q),
      a0 = 1 + al;
    return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0];
  });
}
/**
 * RMS of the last `len` samples of x after a 4th-order high-pass (rejects rumble, mains hum and key
 * knocks below fc, so the onset sees the broadband attack of a note, not a thump). The filter is run over
 * `warm` extra samples first to settle.
 */
export function hpRms(x, len, coefs, warm = 256) {
  const N = x.length,
    start = Math.max(0, N - len - warm);
  const st = coefs.map(() => [0, 0, 0, 0]); // x1, x2, y1, y2 per section
  let s = 0;
  for (let i = start; i < N; i++) {
    let v = x[i];
    for (let k = 0; k < coefs.length; k++) {
      const [b0, b1, b2, a1, a2] = coefs[k],
        z = st[k],
        y = b0 * v + b1 * z[0] + b2 * z[1] - a1 * z[2] - a2 * z[3];
      z[1] = z[0];
      z[0] = v;
      z[3] = z[2];
      z[2] = y;
      v = y;
    }
    if (i >= N - len) s += v * v;
  }
  return Math.sqrt(s / len);
}
/**
 * Odd-partial evidence for a note an octave below f: how many of the partials 3, 5, 7, 9 of f/2 (halfway
 * between the partials of f) stand clearly out of the spectrum around them. A phone often records a low
 * note with almost only its 2nd partial, which looks like the note an octave higher.
 */
export function oddPartials(pw, bin, f, ratio = 8) {
  const fc = f / 2,
    L = pw.length;
  let n = 0;
  for (const k of [3, 5, 7, 9]) {
    const i = Math.round((k * fc) / bin);
    if (i < 12 || i + 12 >= L || k * fc > 4000) continue;
    let p = 0;
    const side = [];
    for (let j = i - 1; j <= i + 1; j++) p = Math.max(p, pw[j]);
    for (let j = 4; j <= 9; j++) side.push(pw[i - j], pw[i + j]);
    side.sort((a, b) => a - b);
    if (p > ratio * (side[5] + side[6]) * 0.5 + 1e-12) n++; // median of the neighbourhood
  }
  return n;
}
