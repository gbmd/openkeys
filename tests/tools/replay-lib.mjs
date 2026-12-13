// Offline replay of a recording through the detector, shared by replay.mjs and eval-noise.mjs.
// It mirrors the app: the same high-pass in front of the detector, 4096-sample frames at 60 per second,
// the setup's quiet phase (first 2.9 s) measured for the microphone threshold, and "ASK <note>" labels
// as the expected note (like the engine / setup tour do).
import fs from 'fs';
import * as D from '../../src/audio/detector.js';

const { Detector, ADAPT } = D; // ADAPT is missing in older detector versions (baseline runs)
import { parseNoteName } from '../../src/music/notes.js';

export function readWav(p) {
  const b = fs.readFileSync(p),
    dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 12,
    sr = 0,
    ch = 1,
    bits = 16,
    data = null;
  while (o < b.length - 8) {
    const id = b.toString('ascii', o, o + 4),
      len = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      ch = dv.getUint16(o + 10, true);
      sr = dv.getUint32(o + 12, true);
      bits = dv.getUint16(o + 22, true);
    }
    if (id === 'data') data = [o + 8, len];
    o += 8 + len + (len & 1);
  }
  if (bits !== 16) throw new Error('only 16-bit WAV supported');
  const n = data[1] / 2 / ch,
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = dv.getInt16(data[0] + i * 2 * ch, true) / 32768;
  return { sr, x };
}
// same 2nd-order high-pass the app puts in front of the detector
export function highpass(x, sr, fc = 60, q = 0.707) {
  const w = (2 * Math.PI * fc) / sr,
    al = Math.sin(w) / (2 * q),
    c = Math.cos(w),
    a0 = 1 + al;
  const b0 = (1 + c) / 2 / a0,
    b1 = -(1 + c) / a0,
    b2 = b0,
    a1 = (-2 * c) / a0,
    a2 = (1 - al) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const nm = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);

export function readLabels(p) {
  return fs
    .readFileSync(p, 'utf8')
    .trim()
    .split('\n')
    .map(l => l.split('\t'))
    .filter(a => a.length >= 3)
    .map(a => [+a[0], a[2].trim()]);
}

/**
 * Run the detector over a recording.
 * @returns { noiseDb, thrDb, rows: [{asked, got: [{m, via, t}]}], quiet: [{m, via, t}] }
 *   rows: one per "ASK" label (asked = null after an "END" label: silence); quiet: detections before the first ASK.
 */
export function replay(x, sr, labels, { free = false, knock = 0, hp = true, setup = true } = {}) {
  if (hp) x = highpass(x, sr);
  // threshold like the setup: room noise (first 2.9 s) + 10 dB
  let s = 0;
  const q = Math.min(x.length, Math.round(2.9 * sr));
  for (let i = 0; i < q; i++) s += x[i] * x[i];
  const noiseDb = 20 * Math.log10(Math.sqrt(s / q) + 1e-9),
    thr = setup ? Math.pow(10, (noiseDb + 10) / 20) : Math.pow(10, (-30 - 0.6 * 36) / 20); // no setup: the default sensitivity
  const det = new Detector(sr),
    hop = Math.round(sr / 60),
    buf = new Float32Array(4096);
  let li = 0,
    asked = null,
    cur = null;
  const rows = [],
    quiet = [];
  for (let end = 4096; end <= x.length; end += hop) {
    const t = (end / sr) * 1000;
    while (li < labels.length && labels[li][0] * 1000 <= t) {
      const txt = labels[li][1];
      if (txt.startsWith('ASK ')) {
        asked = parseNoteName(txt.slice(4).replace('♯', '#')).m;
        rows.push((cur = { asked, got: [] }));
      } else if (txt === 'END') {
        asked = null;
        rows.push((cur = { asked: null, got: [] }));
      }
      li++;
    }
    buf.set(x.subarray(end - 4096, end));
    const out = det.process(buf, t, { thr, knock, learn: t < 2900 && setup, expected: !free && asked != null ? [asked] : null });
    for (const d of out) (cur ? cur.got : quiet).push({ m: d.m, via: d.via, t: t / 1000 });
  }
  return { noiseDb, thrDb: 20 * Math.log10(thr), rows, quiet };
}
// experiments: ADAPT_JSON='{"margin":3}' node tests/tools/eval-noise.mjs
if (process.env.ADAPT_JSON && ADAPT) Object.assign(ADAPT, JSON.parse(process.env.ADAPT_JSON));
export const heard = r => r.got.some(g => g.m === r.asked);
