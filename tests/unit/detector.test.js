import { describe, it, expect } from 'vitest';
import { Detector, notePresent } from '../../src/audio/detector.js';
import { FFT, powerSpectrum, yin } from '../../src/audio/dsp.js';

const SR = 48000;
const f = m => 440 * 2 ** ((m - 69) / 12);
function tone(m, sec, amps = [1, 0.6, 0.35, 0.25, 0.15]) {
  const x = new Float32Array(Math.round(SR * sec));
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    let v = 0;
    amps.forEach((a, k) => (v += a * Math.sin(2 * Math.PI * f(m) * (k + 1) * t)));
    x[i] = 0.2 * v * Math.exp(-2 * t) * Math.min(1, t / 0.003);
  }
  return x;
}
function run(x, expected = null) {
  const det = new Detector(SR),
    buf = new Float32Array(4096),
    out = [];
  const pad = new Float32Array(SR * 0.3 + x.length);
  pad.set(x, SR * 0.3);
  for (let end = 4096; end <= pad.length; end += 800) {
    buf.set(pad.subarray(end - 4096, end));
    out.push(...det.process(buf, (end / SR) * 1000, { thr: 0.003, expected }).map(d => d.m));
  }
  return out;
}
describe('dsp', () => {
  it('YIN finds the pitch of A4', () => {
    const x = tone(69, 0.1).subarray(2000, 4048),
      d = new Float32Array(1024);
    const [hz] = yin(x, SR, d);
    expect(Math.abs(hz - 440)).toBeLessThan(2);
  });
});
describe('Detector', () => {
  it('hears a single note once', () => {
    expect(run(tone(60, 1))).toEqual([60]);
  });
  it('hears a low D2 even with a weak fundamental', () => {
    expect(run(tone(38, 1.2, [0.05, 1, 0.9, 0.6, 0.45, 0.3, 0.2]))).toEqual([38]);
  });
  it('verifies an expected note directly', () => {
    const x = tone(79, 0.8);
    const pw = powerSpectrum(x.subarray(4000, 4000 + FFT.N));
    expect(notePresent(pw, SR / FFT.N, 79).ok).toBe(true);
    expect(notePresent(pw, SR / FFT.N, 77).ok).toBe(false);
    expect(run(x, [79])).toEqual([79]);
  });
});
