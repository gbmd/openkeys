// Replay a recording through the note detector, offline.
//
//   node tests/tools/replay.mjs recording.wav [labels.txt] [--free] [--no-hp]
//
// labels.txt is the file "Meet your piano" exports (Audacity format). Lines "ASK <note>" tell
// the detector which note is expected (like the app does); with --free nothing is expected.
// Prints every detection, grouped by the note that was asked for.
import fs from 'fs';
import { Detector } from '../../src/audio/detector.js';
import { parseNoteName } from '../../src/music/notes.js';

const args = process.argv.slice(2);
const wavPath = args.find(a => a.endsWith('.wav'));
const labPath = args.find(a => a.endsWith('.txt'));
const FREE = args.includes('--free'), NOHP = args.includes('--no-hp');
const KNOCK = args.includes('--knock') ? +args[args.indexOf('--knock') + 1] : 0;

function readWav(p) {
  const b = fs.readFileSync(p), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 12, sr = 0, ch = 1, bits = 16, data = null;
  while (o < b.length - 8) {
    const id = b.toString('ascii', o, o + 4), len = dv.getUint32(o + 4, true);
    if (id === 'fmt ') { ch = dv.getUint16(o + 10, true); sr = dv.getUint32(o + 12, true); bits = dv.getUint16(o + 22, true); }
    if (id === 'data') data = [o + 8, len];
    o += 8 + len + (len & 1);
  }
  if (bits !== 16) throw new Error('only 16-bit WAV supported');
  const n = data[1] / 2 / ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = dv.getInt16(data[0] + i * 2 * ch, true) / 32768;
  return { sr, x };
}
// same 2nd-order high-pass the app puts in front of the detector
export function highpass(x, sr, fc = 60, q = 0.707) {
  const w = (2 * Math.PI * fc) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
  const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, b2 = b0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const nm = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);

let { sr, x } = readWav(wavPath);
if (!NOHP) x = highpass(x, sr);
const labels = labPath
  ? fs.readFileSync(labPath, 'utf8').trim().split('\n').map(l => l.split('\t')).filter(a => a.length >= 3).map(a => [+a[0], a[2].trim()])
  : [];
// threshold like the setup: room noise (first 2.9 s) + 10 dB
let s = 0; const q = Math.min(x.length, Math.round(2.9 * sr));
for (let i = 0; i < q; i++) s += x[i] * x[i];
const noiseDb = 20 * Math.log10(Math.sqrt(s / q) + 1e-9), thr = Math.pow(10, (noiseDb + 10) / 20);

const det = new Detector(sr), hop = Math.round(sr / 60), buf = new Float32Array(4096);
let li = 0, asked = null; const rows = [];
for (let end = 4096; end <= x.length; end += hop) {
  const t = (end / sr) * 1000;
  while (li < labels.length && labels[li][0] * 1000 <= t) {
    const txt = labels[li][1];
    if (txt.startsWith('ASK ')) { asked = parseNoteName(txt.slice(4).replace('♯', '#')).m; rows.push({ asked, got: [] }); }
    li++;
  }
  buf.set(x.subarray(end - 4096, end));
  const out = det.process(buf, t, { thr, knock: KNOCK, expected: !FREE && asked != null ? [asked] : null });
  for (const d of out) (rows[rows.length - 1] || (rows[0] = { asked: null, got: [] })).got.push(`${nm(d.m)}${d.via === 'expect' ? '*' : ''}@${(t / 1000).toFixed(1)}`);
}
console.log(`noise ${noiseDb.toFixed(1)} dB, threshold ${(20 * Math.log10(thr)).toFixed(1)} dB, ${FREE ? 'free listening' : 'expecting the asked note'}${NOHP ? ', no high-pass' : ''}${KNOCK ? `, knock ${KNOCK} Hz` : ''}`);
let ok = 0;
for (const r of rows) {
  const good = r.got.some(g => g.startsWith(nm(r.asked) + '*') || g.startsWith(nm(r.asked) + '@'));
  ok += good;
  console.log(`${good ? '✓' : '✗'} asked ${(r.asked != null ? nm(r.asked) : '-').padEnd(4)} heard: ${r.got.join('  ') || '(nothing)'}`);
}
console.log(`${ok}/${rows.length} asked notes recognised  (* = matched as the expected note)`);
