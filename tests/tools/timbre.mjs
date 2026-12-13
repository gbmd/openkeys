// Fit the piano timbre model from a "Meet your piano" recording, offline.
//
//   node tests/tools/timbre.mjs setup.wav setup-labels.txt [--render /tmp/out] [--json]
//
// Uses the "OK <note>" lines of the labels file (the "onset" line before each one marks the strike), cuts
// the same window the app grabs (0.5 s before the strike to 2.1 s after) and prints the fitted notes and
// the model. With --render the model is also rendered back to WAV files (one per fitted note, plus a few
// interpolated keys) and the partial levels / decay of the render are compared with the recording.
import fs from 'fs';
import { analyzeNote, buildModel, defaultB, findOnset, timbreAt, voiceParams, renderVoice, powerSpec } from '../../src/audio/timbre.js';
import { parseNoteName } from '../../src/music/notes.js';

const args = process.argv.slice(2);
const wavPath = args.find(a => a.endsWith('.wav')),
  labPath = args.find(a => a.endsWith('.txt'));
const rIdx = args.indexOf('--render'),
  renderDir = rIdx >= 0 ? args[rIdx + 1] : null,
  JSONOUT = args.includes('--json');
if (!wavPath || !labPath) {
  console.error('usage: node tests/tools/timbre.mjs setup.wav setup-labels.txt [--render dir] [--json]');
  process.exit(1);
}
export function readWav(p) {
  const b = fs.readFileSync(p),
    dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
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
export function writeWav(p, y, sr) {
  const b = Buffer.alloc(44 + y.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + y.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(y.length * 2, 40);
  for (let i = 0; i < y.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, y[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(p, b);
}
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const nm = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);

const { sr, x } = readWav(wavPath);
const labels = fs.readFileSync(labPath, 'utf8').trim().split('\n').map(l => l.split('\t')).filter(a => a.length >= 3).map(a => [+a[0], a[2].trim()]);
let ask = null, onset = null;
const caps = [];
for (const [t, txt] of labels) {
  if (txt.startsWith('ASK ')) ask = parseNoteName(txt.slice(4).replace('♯', '#')).m;
  else if (txt === 'onset') onset = t;
  else if (txt.startsWith('OK ') && ask != null && onset != null) {
    // the app captures 2.6 s ending 2.1 s after the detector's onset
    const end = Math.round((onset + 2.1) * sr), seg = x.slice(Math.max(0, end - Math.round(2.6 * sr)), end);
    caps.push({ ask, seg });
  }
}
const fits = [], tune = 0;
console.log(`${wavPath}: ${(x.length / sr).toFixed(1)} s at ${sr} Hz, ${caps.length} captured notes\n`);
console.log('note   asked  cents   B(e-6)  q  partials 1..12 (dB)                               decay d1 dB/s, exponent g  noise  nf');
for (const c of caps) {
  const r = analyzeNote(c.seg, sr, c.ask, { tune, octaves: true });
  if (!r) { console.log(`${nm(c.ask).padEnd(6)} (not usable)`); continue; }
  fits.push({ r, seg: c.seg });
  console.log(`${nm(r.m).padEnd(6)} ${nm(c.ask).padEnd(5)} ${r.info.cents.toFixed(0).padStart(5)} ${String(r.B ?? '-').padStart(8)} ${String(r.q).padStart(2)}  ${r.a.map(v => String(v).padStart(4)).join('')}   ${r.d.map(v => String(v).padStart(5)).join('')}   ${r.nz.toFixed(2)} ${r.nf}`);
}
const model = buildModel(fits.map(f => f.r));
console.log(`\nmodel: ${model.n.length} notes, ${JSON.stringify(model).length} bytes`);
if (JSONOUT) console.log(JSON.stringify(model));
console.log('\ninterpolated keys (partials 1..12 dB, B e-6, decay):');
for (const m of [24, 36, 48, 60, 72, 84, 96, 108]) {
  const t = timbreAt(model, m);
  console.log(`${nm(m).padEnd(4)} ${t.a.map(v => String(Math.round(v)).padStart(4)).join('')}  B=${t.B}  d=${t.d.map(v => v.toFixed(1)).join(',')}`);
}
if (renderDir) {
  fs.mkdirSync(renderDir, { recursive: true });
  // Independent measurement used for both signals: level of each partial (at the frequencies fitted in the
  // recording) in a window 0.10-0.44 s and one 1.0-1.34 s after the strike -> levels and decay in dB/s.
  const N = 1 << 14, M = N * 2, bin = sr / M;
  const measure = (sig, on, fs0) => {
    const lev = [0, 1].map(w => {
      const pw = powerSpec(sig, on + Math.round((w ? 1.0 : 0.1) * sr), N, M);
      return fs0.map(f => {
        const i = Math.round(f / bin);
        let e = 0;
        for (let j = i - 4; j <= i + 4; j++) e += pw[j] || 0;
        return 10 * Math.log10(e + 1e-30);
      });
    });
    return lev;
  };
  console.log('\nrender vs recording, measured the same way on both (partials >= 15 dB over the noise and within 38 dB of the strongest, still >= 6 dB over it at 1 s):');
  console.log('note  partials  level rms diff  max diff   decay mean diff (dB/s)   decay rec -> render (dB/s, mean of partials)');
  let tot = [], totd = [];
  for (const { r, seg } of fits) {
    const v = voiceParams(model, r.m, 0.8, 0), y = renderVoice(v, sr, 2.2);
    writeWav(`${renderDir}/render-${nm(r.m)}.wav`, y, sr);
    // the comparison uses one string per note: the beating of the real 2-3 strings is random in a recording
    const y1 = renderVoice({ ...v, strings: 1, nz: 0 }, sr, 2.2);
    const pad = new Float32Array(Math.round(0.5 * sr) + y1.length);
    pad.set(y1, Math.round(0.5 * sr));
    const on = findOnset(seg, sr), fs0 = v.parts.map(p => p.f);
    // compare at the fitted partial frequencies of the recording (f0 and B from the fit)
    const B = (r.B ?? Math.round(defaultB(r.m) * 1e6)) * 1e-6, f0 = r.info.f0;
    const fr = v.parts.map(p => p.k * f0 * Math.sqrt(1 + B * p.k * p.k));
    void fs0;
    const [r1, r2] = measure(seg, on, fr), [s1, s2] = measure(pad, Math.round(0.5 * sr), fr);
    const noise = (() => { const pw = powerSpec(seg, Math.max(0, on - N - 2000), N, M); const b = []; for (let i = 0; i < pw.length; i++) b.push(pw[i]); b.sort((a, c) => a - c); return 10 * Math.log10(b[b.length >> 1] * 8 + 1e-30); })();
    const top1 = Math.max(...r1), top2 = Math.max(...s1);
    const ok = fr.map((_, i) => r1[i] > noise + 15 && r2[i] > noise + 6 && r1[i] - top1 > -38 && r.a[i] > -38);
    const idx = ok.map((g, i) => (g ? i : -1)).filter(i => i >= 0);
    if (idx.length < 2) { console.log(`${nm(r.m).padEnd(5)} too few partials above the noise`); continue; }
    const dl = idx.map(i => (s1[i] - top2) - (r1[i] - top1)),
      dd = idx.map(i => ((s1[i] - s2[i]) - (r1[i] - r2[i])) / 0.9),
      dr = idx.map(i => (r1[i] - r2[i]) / 0.9), ds = idx.map(i => (s1[i] - s2[i]) / 0.9);
    const rm = a => Math.sqrt(a.reduce((q, z) => q + z * z, 0) / a.length), mean = a => a.reduce((q, z) => q + z, 0) / a.length;
    tot.push(...dl); totd.push(...dd);
    console.log(`${nm(r.m).padEnd(5)} ${String(idx.length).padStart(5)}    ${rm(dl).toFixed(1).padStart(8)} dB  ${Math.max(...dl.map(Math.abs)).toFixed(1).padStart(6)} dB  ${mean(dd.map(Math.abs)).toFixed(1).padStart(10)}              ${mean(dr).toFixed(1)} -> ${mean(ds).toFixed(1)}`);
  }
  const rmAll = Math.sqrt(tot.reduce((q, z) => q + z * z, 0) / (tot.length || 1));
  console.log(`all notes: level rms difference ${rmAll.toFixed(1)} dB over ${tot.length} partials, decay mean abs difference ${(totd.reduce((q, z) => q + Math.abs(z), 0) / (totd.length || 1)).toFixed(1)} dB/s`);
  for (const m of [24, 33, 52, 66, 80, 96]) writeWav(`${renderDir}/render-${nm(m)}-interp.wav`, renderVoice(voiceParams(model, m, 0.8, 0), sr, 2.2), sr);
}
