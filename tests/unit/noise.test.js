import { describe, it, expect } from 'vitest';
import { Detector } from '../../src/audio/detector.js';
import { FFT, fftSetup, hp4Coefs, hpRms, oddPartials, powerSpectrum } from '../../src/audio/dsp.js';
import { NoiseFloor } from '../../src/audio/noise.js';

const SR = 48000;
const f = m => 440 * 2 ** ((m - 69) / 12);
let seed = 5;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
function sine(freq, sec, amp, decay = 0) {
  const x = new Float32Array(Math.round(SR * sec));
  for (let i = 0; i < x.length; i++)
    x[i] = amp * Math.sin((2 * Math.PI * freq * i) / SR) * Math.exp(-decay * (i / SR));
  return x;
}
function note(m, sec, amp = 0.2, amps = [1, 0.6, 0.35, 0.25, 0.15]) {
  const x = new Float32Array(Math.round(SR * sec));
  amps.forEach((a, k) => {
    const s = sine(f(m) * (k + 1), sec, amp * a, 2);
    for (let i = 0; i < x.length; i++) x[i] += s[i] * Math.min(1, i / (0.003 * SR));
  });
  return x;
}
/** noise (hum + hiss) for `sec` seconds, then the signal added at `at` seconds */
function room(sec, hum = 0.01, hiss = 0.002) {
  const x = new Float32Array(Math.round(SR * sec));
  for (let i = 0; i < x.length; i++) x[i] = hum * Math.sin((2 * Math.PI * 100 * i) / SR) + hiss * rnd();
  return x;
}
function add(x, y, at) {
  const o = Math.round(at * SR);
  for (let i = 0; i < y.length && o + i < x.length; i++) x[o + i] += y[i];
  return x;
}
function run(x, { learnSec = 0, expected = null, thr = 0.003, det = new Detector(SR) } = {}) {
  const buf = new Float32Array(4096),
    out = [];
  for (let end = 4096; end <= x.length; end += 800) {
    const t = (end / SR) * 1000;
    buf.set(x.subarray(end - 4096, end));
    out.push(...det.process(buf, t, { thr, learn: t < learnSec * 1000, expected }).map(d => d.m));
  }
  return out;
}

describe('NoiseFloor', () => {
  it('learns a steady spectrum and subtracts it', () => {
    fftSetup(4096);
    const nf = new NoiseFloor(FFT.N / 2),
      x = room(2);
    for (let end = 4096; end <= x.length; end += 800) nf.learn(powerSpectrum(x.subarray(end - 4096, end)));
    const pw = powerSpectrum(x.subarray(20000, 24096)).slice();
    const out = nf.subtract(pw, new Float32Array(pw.length));
    const sum = a => a.reduce((s, v) => s + v, 0);
    expect(sum(out)).toBeLessThan(0.05 * sum(pw)); // the hum is gone
    const hum = Math.round(100 / (SR / 4096));
    expect(out[hum]).toBe(0);
  });
  it('follows a quieter room fast and a louder one slowly', () => {
    fftSetup(4096);
    const nf = new NoiseFloor(FFT.N / 2),
      loud = powerSpectrum(room(0.2, 0.05).subarray(0, 4096)).slice(),
      quiet = powerSpectrum(room(0.2, 0.005).subarray(0, 4096)).slice();
    for (let i = 0; i < 5; i++) nf.track(loud);
    const k = Math.round(100 / (SR / 4096)),
      a = nf.n[k];
    for (let i = 0; i < 100; i++) nf.track(quiet);
    expect(nf.n[k]).toBeLessThan(a * 0.1);
    const b = nf.n[k];
    nf.track(loud);
    expect(nf.n[k]).toBeLessThan(b * 3.5); // at most 3x per frame (and a lot less)
  });
  it('packs into a short string and back', () => {
    fftSetup(4096);
    const nf = new NoiseFloor(FFT.N / 2),
      x = room(1);
    for (let end = 4096; end <= x.length; end += 800) nf.learn(powerSpectrum(x.subarray(end - 4096, end)));
    const p = nf.pack(SR);
    expect(p.b.length).toBeLessThan(900);
    const nf2 = new NoiseFloor(FFT.N / 2);
    expect(nf2.unpack(p, SR)).toBe(true);
    const k = Math.round(100 / (SR / 4096));
    expect(Math.abs(10 * Math.log10(nf2.n[k] / nf.n[k]))).toBeLessThan(1);
    expect(nf2.unpack({ sr: SR, b: '???' }, SR)).toBe(false);
    expect(nf2.unpack(null, SR)).toBe(false);
  });
});

describe('dsp helpers', () => {
  it('hpRms passes a note and rejects rumble', () => {
    const c = hp4Coefs(150, SR),
      note = sine(440, 0.2, 0.1),
      rumble = sine(40, 0.2, 0.1);
    expect(hpRms(note, 1024, c)).toBeGreaterThan(0.06);
    expect(hpRms(rumble, 1024, c)).toBeLessThan(0.002);
  });
  it('oddPartials sees the odd partials of the note an octave lower', () => {
    fftSetup(4096);
    const bin = SR / 4096,
      sum = (fund, ks) => {
        const x = new Float32Array(4096);
        for (const k of ks) {
          const s = sine(fund * k, 4096 / SR, k === 2 ? 0.2 : 0.02);
          for (let i = 0; i < 4096; i++) x[i] += s[i];
        }
        return powerSpectrum(x).slice();
      };
    expect(oddPartials(sum(65.4, [2, 3, 4, 5, 6, 7, 9]), bin, 130.8)).toBeGreaterThanOrEqual(3); // C2, mostly 2nd partial
    expect(oddPartials(sum(130.8, [1, 2, 3, 4, 5, 6]), bin, 130.8)).toBe(0); // a real C3
  });
});

describe('Detector in noise', () => {
  it('hears a note over steady hum that the setup learned', () => {
    const x = add(room(6), note(60, 2), 3.5);
    expect(run(x, { learnSec: 2.9 })).toEqual([60]);
  });
  it('does not turn mains hum into a note', () => {
    const x = room(6, 0.05, 0.001);
    expect(run(x, { thr: 0.001 })).toEqual([]);
    expect(run(x, { learnSec: 2.9, thr: 0.001 })).toEqual([]);
  });
  it('ignores a low thump (door, knock) but hears the note after it', () => {
    let x = add(room(8), sine(120, 0.3, 0.3, 25), 3.2);
    x = add(x, note(64, 2), 5);
    expect(run(x, { learnSec: 2.9 })).toEqual([64]);
  });
  it('lets a quiet note through when the room is quiet and not when the noise is as loud', () => {
    const quiet = add(room(6, 0, 0.0005), note(84, 2, 0.01), 3.5);
    expect(run(quiet, { learnSec: 2.9, thr: 0.002 })).toEqual([84]);
    const noisy = add(room(6, 0, 0.02), note(84, 2, 0.01), 3.5);
    expect(run(noisy, { learnSec: 2.9, thr: 0.002 })).toEqual([]);
  });
  it('adapts to a room that gets louder, within seconds', () => {
    const x = new Float32Array(SR * 14);
    add(x, room(3, 0.001, 0.0005), 0);
    add(x, room(11, 0, 0.03), 3); // a fan is switched on (hiss, 20 dB louder)
    add(x, note(60, 2), 12.5);
    // the setup measured the quiet room; a few seconds after the fan starts a new note must be heard, noise must not
    const det = new Detector(SR),
      out = run(x, { learnSec: 2.9, thr: 0.003, det });
    expect(out).toEqual([60]);
  });
  it('exports and imports the noise profile', () => {
    const det = new Detector(SR);
    expect(det.exportNoise()).toBe(null);
    run(room(3), { learnSec: 2.9, det });
    const p = det.exportNoise();
    expect(p.sr).toBe(SR);
    const det2 = new Detector(SR);
    expect(det2.importNoise(p)).toBe(true);
    expect(det2.noise.ready).toBe(true);
    expect(det2.hfloor).toBeGreaterThan(0);
  });
});
