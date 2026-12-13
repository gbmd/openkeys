import { describe, expect, it } from 'vitest';
import {
  NPART,
  analyzeNote,
  buildModel,
  compact,
  defaultB,
  isModel,
  renderVoice,
  timbreAt,
  voiceParams,
} from '../../src/audio/timbre.js';

const SR = 48000;
const f0Of = m => 440 * Math.pow(2, (m - 69) / 12);
/** Synthetic piano-like note: partials with given levels (dB), decay d1*k^g, inharmonicity B, 0.5 s of room before. */
function synth(
  m,
  {
    B = 3e-4,
    tilt = 4,
    d1 = 6,
    g = 0.6,
    hum = 0,
    knock = 0,
    noise = 0.0004,
    tune = 0,
    clipAt = 0,
    gain = 1,
  } = {},
) {
  const f0 = f0Of(m) * Math.pow(2, tune / 1200),
    parts = [];
  for (let k = 1; k <= 12; k++) {
    const f = k * f0 * Math.sqrt(1 + B * k * k);
    if (f < 12000)
      parts.push({ k, f, g: Math.pow(10, (-tilt * (k - 1)) / 20) * 0.2, d: d1 * Math.pow(k, g) });
  }
  const y = renderVoice({ parts, strings: 1, detune: 0, nz: 0, nf: 3000 }, SR, 2.2),
    x = new Float32Array(Math.round(0.5 * SR) + y.length);
  let r = 7;
  for (let i = 0; i < x.length; i++) {
    r = (r * 1664525 + 1013904223) >>> 0;
    const t = i / SR;
    x[i] =
      (r / 2147483648 - 1) * noise +
      0.002 * Math.sin(2 * Math.PI * 40 * t) +
      hum * Math.sin(2 * Math.PI * 100 * t);
    if (i >= 0.5 * SR) {
      x[i] += y[i - Math.round(0.5 * SR)];
      const tt = t - 0.5;
      if (knock && tt < 0.08) x[i] += knock * Math.sin(2 * Math.PI * 130 * tt) * Math.exp(-tt / 0.02);
    }
    x[i] *= gain;
    if (clipAt) x[i] = Math.max(-clipAt, Math.min(clipAt, x[i]));
  }
  return x;
}

describe('analyzeNote', () => {
  it('recovers partial levels, decay and inharmonicity of a synthetic note', () => {
    const r = analyzeNote(synth(57, { B: 4e-4, tilt: 4, d1: 6, g: 0.6 }), SR, 57);
    expect(r.m).toBe(57);
    expect(r.q).toBeGreaterThanOrEqual(10);
    expect(Math.abs(r.B - 400)).toBeLessThan(60);
    for (let k = 1; k < 8; k++) expect(Math.abs(r.a[k] + 4 * k)).toBeLessThan(3.5);
    expect(Math.abs(r.d[0] - 6)).toBeLessThan(1.8);
    expect(Math.abs(r.d[1] - 0.6)).toBeLessThan(0.3);
    expect(Math.abs(r.info.cents)).toBeLessThan(3);
  });
  it('follows a piano that is tuned off pitch', () => {
    const r = analyzeNote(synth(60, { tune: -25 }), SR, 60);
    expect(r.info.cents).toBeGreaterThan(-29);
    expect(r.info.cents).toBeLessThan(-21);
  });
  it('is not fooled by rumble, hum and a 130 Hz key knock', () => {
    const r = analyzeNote(synth(64, { hum: 0.01, knock: 0.2, B: 3e-4 }), SR, 64);
    expect(r).not.toBeNull();
    expect(r.m).toBe(64);
    expect(r.a[0]).toBe(0);
    for (let k = 1; k < 6; k++) expect(Math.abs(r.a[k] + 4 * k)).toBeLessThan(4);
  });
  it('works on a low note next to 100 Hz hum', () => {
    const r = analyzeNote(synth(43, { hum: 0.006, B: 1.5e-4 }), SR, 43); // G2 = 98 Hz
    expect(r).not.toBeNull();
    expect(r.q).toBeGreaterThanOrEqual(6);
    expect(Math.abs(r.info.cents)).toBeLessThan(6);
  });
  it('finds the right octave when the asked note was played in another octave', () => {
    const r = analyzeNote(synth(48), SR, 60, { octaves: true });
    expect(r.m).toBe(48);
  });
  it('rejects silence, noise only and heavily clipped notes', () => {
    expect(analyzeNote(new Float32Array(SR * 3), SR, 60)).toBeNull();
    const n = new Float32Array(SR * 3).map(() => Math.random() * 0.01 - 0.005);
    expect(analyzeNote(n, SR, 60)).toBeNull();
    expect(analyzeNote(synth(60, { clipAt: 1, gain: 30 }), SR, 60)).toBeNull();
  });
  it('gives plain numbers and a small result', () => {
    const r = compact(analyzeNote(synth(60), SR, 60));
    const s = JSON.stringify(r);
    expect(s.length).toBeLessThan(220);
    expect(JSON.parse(s)).toEqual(r);
    expect(r.a).toHaveLength(NPART);
  });
});

function fakeNote(m, p = {}) {
  return {
    m,
    B: Math.round(defaultB(m) * 1e6),
    a: Array.from({ length: 12 }, (_, k) => -4 * k),
    d: [8, 0.6],
    nz: 0.1,
    nf: 3000,
    q: 8,
    ...p,
  };
}
describe('model', () => {
  const model = buildModel([
    fakeNote(36, { B: 80, d: [5, 0.5] }),
    fakeNote(60, { B: 300, d: [10, 0.6] }),
    fakeNote(84, { B: 3000, d: [20, 0.7], a: [0, -10, -20, -30, -40, -50, -50, -50, -50, -50, -50, -50] }),
    fakeNote(72, { q: 1 }),
  ]);
  it('keeps only usable notes, sorted, and is small', () => {
    expect(isModel(model)).toBe(true);
    expect(model.n.map(n => n.m)).toEqual([36, 60, 84]);
    expect(JSON.stringify(model).length).toBeLessThan(2000);
  });
  it('reproduces measured notes and interpolates between them', () => {
    expect(timbreAt(model, 60).d[0]).toBeCloseTo(10, 0);
    const mid = timbreAt(model, 72);
    expect(mid.d[0]).toBeGreaterThan(10);
    expect(mid.d[0]).toBeLessThan(20);
    expect(mid.B).toBeGreaterThan(300);
    expect(mid.B).toBeLessThan(3000);
    expect(mid.a[1]).toBeLessThan(-4);
  });
  it('is monotonic in inharmonicity and decay in a smooth model', () => {
    let pb = 0,
      pd = 0;
    for (let m = 24; m <= 108; m += 6) {
      const t = timbreAt(model, m);
      expect(t.B).toBeGreaterThanOrEqual(pb * 0.99);
      expect(t.d[0]).toBeGreaterThanOrEqual(pd * 0.99);
      pb = t.B;
      pd = t.d[0];
    }
  });
  it('gives every key of the piano finite parameters, also outside the measured range', () => {
    for (let m = 21; m <= 108; m++) {
      const v = voiceParams(model, m, 0.8, 0);
      expect(v.parts.length).toBeGreaterThanOrEqual(2);
      let e = 0;
      for (const p of v.parts) {
        expect(Number.isFinite(p.f) && Number.isFinite(p.g) && Number.isFinite(p.d)).toBe(true);
        expect(p.f).toBeGreaterThan(v.f0 * p.k * 0.999);
        e += p.g * p.g;
      }
      expect(e).toBeCloseTo(1, 5);
    }
  });
  it('falls back to register defaults without a model', () => {
    expect(isModel(null)).toBe(false);
    expect(timbreAt(null, 60).B).toBe(Math.round(defaultB(60) * 1e6));
  });
  it('keeps a weak measured fundamental of a bass note audible and brightens with velocity', () => {
    const weak = buildModel(
      [36, 40, 44].map(m => fakeNote(m, { a: [-40, 0, -4, -8, -12, -16, -20, -24, -28, -32, -36, -40] })),
    );
    const v = voiceParams(weak, 38, 0.8, 0),
      p1 = v.parts[0].g / v.parts[1].g;
    expect(20 * Math.log10(p1)).toBeGreaterThan(-12);
    const soft = voiceParams(model, 60, 0.3, 0),
      hard = voiceParams(model, 60, 1, 0);
    expect(hard.parts[7].g / hard.parts[0].g).toBeGreaterThan(soft.parts[7].g / soft.parts[0].g);
  });
  it('renders a note with a sane level', () => {
    const y = renderVoice(voiceParams(model, 60, 1, 0), SR, 1);
    let pk = 0;
    for (const v of y) pk = Math.max(pk, Math.abs(v));
    expect(pk).toBeGreaterThan(0.05);
    expect(pk).toBeLessThan(2.5);
  });
});
