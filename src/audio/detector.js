// Pure note detector (no Web Audio): onsets, pitch, low-note correction and checking
// for an expected note. Fed with the latest 4096 samples once per frame. Used live by mic.js
// and offline by tests/tools/replay.mjs to replay real recordings.
import { FFT, fftSetup, powerSpectrum, subEv, yin } from './dsp.js';

const midiFreq = m => 440 * Math.pow(2, (m - 69) / 12);

/** Sum of power within ±tol (relative) around f. */
export function bandPow(pw, bin, f, tol = 0.015) {
  const a = Math.max(1, Math.floor((f * (1 - tol)) / bin)),
    b = Math.min(pw.length - 1, Math.ceil((f * (1 + tol)) / bin));
  let s = 0;
  for (let i = a; i <= b; i++) s += pw[i];
  return s;
}
/** Share of the power at/above a note's fundamental that sits on that note's overtones. */
export function tonalShare(pw, bin, f, kmax = 8) {
  const lo = Math.max(1, Math.floor((f * 0.93) / bin)),
    hi = Math.min(pw.length - 1, Math.ceil(5000 / bin));
  let tot = 0;
  for (let i = lo; i <= hi; i++) tot += pw[i];
  let h = 0;
  for (let k = 1; k <= kmax && k * f < 5000; k++) h += bandPow(pw, bin, k * f);
  return tot > 0
    ? { share: Math.min(1, h / tot), fund: (bandPow(pw, bin, f) + bandPow(pw, bin, 2 * f)) / tot }
    : { share: 0, fund: 0 };
}
/** Is note m (with the piano's tuning in cents) clearly sounding? Tolerates stretch tuning. */
export function notePresent(pw, bin, m, tune = 0, minShare = 0.45) {
  let best = { share: 0, fund: 0 };
  for (const c of [-20, -10, 0, 10, 20]) {
    const r = tonalShare(pw, bin, midiFreq(m) * Math.pow(2, (tune + c) / 1200));
    if (r.share > best.share) best = r;
  }
  return { ...best, ok: best.share >= minShare && best.fund >= 0.12 };
}

/** Share of power on overtones of fNew that are NOT overtones of fOld (does the new note explain anything new?). */
export function extraShare(pw, bin, fNew, fOld) {
  const lo = Math.max(1, Math.floor((Math.min(fNew, fOld) * 0.93) / bin)),
    hi = Math.min(pw.length - 1, Math.ceil(5000 / bin));
  let tot = 0;
  for (let i = lo; i <= hi; i++) tot += pw[i];
  let ex = 0;
  for (let k = 1; k <= 10 && k * fNew < 5000; k++) {
    const f = k * fNew,
      j = Math.round(f / fOld);
    if (j >= 1 && Math.abs(f / (j * fOld) - 1) < 0.02) continue;
    ex += bandPow(pw, bin, f);
  }
  return tot > 0 ? ex / tot : 0;
}

export const DEFAULTS = { gate: 0.3, sub2: 0.3, sub3: 0.4, knock: 0 };

export class Detector {
  constructor(sampleRate) {
    this.sr = sampleRate;
    if (FFT.N !== 4096) fftSetup(4096);
    this.ds = new Float32Array(1024);
    this.ds4 = new Float32Array(1024);
    this.yb = new Float32Array(1024);
    Object.assign(this, {
      expRun: {},
      peak: 0,
      level: 0,
      note: null,
      cents: 0,
      rawF: 0,
      last: null,
      cand: null,
      candN: 0,
      hist: [0, 0, 0, 0],
      needEmit: false,
      attackAt: -1e9,
      lastOnset: -1e9,
      lastEmit: -1e9,
      quiet: 0,
      frame: 0,
      loud: false,
      clip: 0,
    });
  }
  /** Power spectrum of the current frame (computed once per frame, on demand). */
  spectrum() {
    if (this.specFrame !== this.frame) {
      this.specFrame = this.frame;
      this.pw = powerSpectrum(this.buf);
    }
    return this.pw;
  }
  get bin() {
    return this.sr / FFT.N;
  }
  /** Lower the note by an octave / octave+fifth if the spectrum shows it is really lower. */
  lowFix(m, f, o) {
    const pw = this.spectrum(),
      bin = this.bin;
    let out = m;
    if (m - 12 >= 24 && subEv(pw, bin, f, 2) > o.sub2) {
      out = m - 12;
      if (m - 24 >= 24 && subEv(pw, bin, f / 2, 2) > o.sub2) out = m - 24;
    } else if (m - 19 >= 24 && subEv(pw, bin, f, 3) > o.sub3) out = m - 19;
    return out;
  }
  /**
   * @param b Float32Array, latest 4096 samples
   * @param t time in ms
   * @param o { thr, tune, sub2, sub3, gate, expected: number[]|null }
   * @returns array of detections [{ m, via: 'yin'|'expect' }] (usually empty)
   */
  process(b, t, o) {
    o = { ...DEFAULTS, tune: 0, ...o };
    this.frame++;
    this.buf = b;
    const N = b.length;
    let s = 0,
      cl = 0;
    for (let i = N - 1024; i < N; i++) {
      s += b[i] * b[i];
      if (b[i] > 0.985 || b[i] < -0.985) cl++;
    }
    const rms = Math.sqrt(s / 1024);
    this.level = rms;
    this.clip = Math.max(cl / 1024, this.clip * 0.97);
    const loud = rms > o.thr;
    this.loud = loud;
    const hmin = Math.min(...this.hist),
      prev = this.hist[this.hist.length - 1];
    this.hist.push(rms);
    this.hist.shift();
    if (loud && rms > hmin * 1.6 + o.thr * 0.3 && rms > prev * 1.2 && t - this.attackAt > 110) {
      this.attackAt = t;
      this.lastOnset = t;
      this.needEmit = true;
      this.expRun = {};
      this.peak = rms;
      this.cand = null;
      this.candN = 0;
    }
    if (!loud) {
      if (++this.quiet > 5) {
        this.last = null;
        this.cand = null;
        this.candN = 0;
        this.note = null;
      }
      return [];
    }
    this.quiet = 0;

    // 1) The note we are waiting for: check for it directly (robust against noise and knocks).
    if (
      o.expected &&
      o.expected.length &&
      this.needEmit &&
      t - this.attackAt >= 60 &&
      t - this.attackAt < 700
    ) {
      // low notes must be present on 3 frames in a row (a short knock is not)
      const seen = o.expected.filter(m => notePresent(this.spectrum(), this.bin, m, o.tune).ok);
      for (const m of o.expected) this.expRun[m] = seen.includes(m) ? (this.expRun[m] || 0) + 1 : 0;
      const hits = seen.filter(m => m > 52 || this.expRun[m] >= 3);
      if (hits.length) {
        this.needEmit = false;
        this.last = this.note = hits[0];
        this.lastEmit = t;
        return hits.map(m => ({ m, via: 'expect' }));
      }
    }

    // 2) General pitch detection (YIN), with a longer second look for low notes.
    let x = b.subarray(N - 2048),
      sr = this.sr;
    if (sr > 32000) {
      const d = this.ds,
        off = N - 2048;
      for (let i = 0; i < d.length; i++) d[i] = (b[off + 2 * i] + b[off + 2 * i + 1]) * 0.5;
      x = d;
      sr /= 2;
    }
    let [f, conf] = yin(x, sr, this.yb);
    if (!(f > 0) || conf < 0.8 || f < 200) {
      const d = this.ds4,
        q = N / d.length;
      for (let i = 0; i < d.length; i++) {
        let a = 0;
        for (let j = 0; j < q; j++) a += b[i * q + j];
        d[i] = a / q;
      }
      const [f2, c2] = yin(d, this.sr / q, this.yb, 50);
      if (f2 > 0 && f2 < 260 && c2 >= 0.7 && (!(f > 0) || conf < 0.8 || c2 >= conf - 0.05)) {
        f = f2;
        conf = Math.max(c2, 0.8);
      }
    }
    if (!(f > 0) || conf < 0.8) {
      this.candN = 0;
      return [];
    }
    const mf = 69 + 12 * Math.log2(f / 440) - o.tune / 100;
    let m = Math.round(mf);
    this.cents = Math.round((mf - m) * 100);
    this.rawF = f;
    if (m >= 33 && m <= 57) m = this.lowFix(m, f, o);
    if (m < 33 || m > 108) return []; // below A1: mains hum or rumble
    if (m === this.cand) this.candN++;
    else {
      this.cand = m;
      this.candN = 1;
    }
    const waitingForExpected = o.expected && o.expected.length && t - this.attackAt < 160;
    const fresh = this.needEmit && t - this.attackAt < 300 && !waitingForExpected;
    const changed = this.last === null || (m !== this.last && (m - this.last) % 12 !== 0);
    // low notes: wait ~150 ms and require the sound to still be there (knocks and bumps die away fast)
    this.peak = Math.max(this.peak || 0, rms);
    const low = m <= 52,
      need = low ? 9 : 3;
    if (low && rms < this.peak * 0.25) {
      this.candN = 0;
      return [];
    }
    // A key knock (a short thump from the piano's action or body, learned during setup) can look like a
    // low note for ~200 ms. Pitches near it must wait until the knock has died away.
    const nearKnock = o.knock > 0 && [0.5, 1, 2].some(r => Math.abs(f / (o.knock * r) - 1) < 0.06);
    if (nearKnock && t - this.attackAt < 260) return [];
    // A lower note without a new key strike must last (knocks and resonances fade within ~200 ms).
    const needChanged = this.last !== null && m < this.last ? 12 : need + 1;
    if (!((fresh && this.candN >= need) || (changed && this.candN >= needChanged && conf > 0.88))) return [];
    const recent = t - this.lastEmit < 300;
    if (t - this.lastEmit < 70) return [];
    if (fresh && recent && this.last !== null && m % 12 === this.last % 12) return []; // same note again: a double trigger
    // 3) Only accept a pitch if most of the sound really belongs to that note
    //    (rejects key knocks, body resonances and hum that YIN can lock onto).
    if (tonalShare(this.spectrum(), this.bin, midiFreq(m) * Math.pow(2, o.tune / 1200)).share < o.gate) {
      this.candN = 0;
      return [];
    }
    // A different note without a new key strike: only if it explains sound the current note does not
    // (stops knocks and resonances right after a note from showing up as a second, lower note).
    if ((!fresh || recent) && this.last !== null && m !== this.last) {
      const tr = Math.pow(2, o.tune / 1200);
      const r = f / (midiFreq(this.last) * tr),
        k = Math.round(r);
      if (k >= 2 && k <= 6 && Math.abs(r / k - 1) < 0.06) {
        this.candN = 0;
        return [];
      } // an overtone of the note still ringing
      if (extraShare(this.spectrum(), this.bin, midiFreq(m) * tr, midiFreq(this.last) * tr) < 0.25) {
        this.candN = 0;
        return [];
      }
    }
    this.last = this.note = m;
    this.lastEmit = t;
    this.needEmit = false;
    return [{ m, via: 'yin' }];
  }
}
