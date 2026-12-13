// Noise robustness report: replays recordings through the detector and counts, per file,
//   expected mode  (the asked note is passed as `expected`, like the app does while you play a song / the setup)
//     rec    asked notes recognised          ghost  detections of any other note, or during silence
//   free mode (--free: nothing expected, pure pitch detection)
//     rec    asked notes recognised          wrong  detections of another pitch while a note was asked
//                                            sil    detections during silence (before the first note, after "END")
//
//   node tests/tools/eval-noise.mjs                       all of tests/fixtures/noise/*.wav (npm run fixtures)
//   --no-setup   as if "Meet your piano" was never run: default sensitivity, noise learned on the go
//   node tests/tools/eval-noise.mjs --real rec.wav labels.txt [--knock 129]   one real recording
//   node tests/tools/eval-noise.mjs --dir other/ --json
// Synthetic fixtures carry "END" labels, so everything between "END" and the next "ASK" is silence.
// A real recording has no END labels: only its quiet phase before the first note counts as silence, and every
// detection that is not the asked pitch counts as wrong (repeating the asked note is fine).
import fs from 'fs';
import path from 'path';
import { heard, readLabels, readWav, replay } from './replay-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, n = 1) => (args.includes(k) ? args.slice(args.indexOf(k) + 1, args.indexOf(k) + 1 + n) : null);
const JSON_OUT = args.includes('--json');

function score(r) {
  const asked = r.rows.filter(w => w.asked != null);
  let wrong = 0,
    sil = r.quiet.length;
  for (const w of r.rows) {
    if (w.asked == null) sil += w.got.length;
    else wrong += w.got.filter(g => g.m !== w.asked).length;
  }
  return { rec: asked.filter(heard).length, n: asked.length, wrong, sil };
}
const SETUP = !args.includes('--no-setup');
function evalFile(wav, lab, knock = 0) {
  const { sr, x } = readWav(wav),
    labels = readLabels(lab);
  const e = score(replay(x, sr, labels, { knock, setup: SETUP })),
    f = score(replay(x, sr, labels, { knock, free: true, setup: SETUP }));
  return { exp: { rec: e.rec, n: e.n, ghost: e.wrong + e.sil }, free: { rec: f.rec, n: f.n, wrong: f.wrong, sil: f.sil } };
}

const files = [];
if (opt('--real', 2)) {
  const [w, l] = opt('--real', 2);
  files.push({ name: path.basename(w), wav: w, lab: l, knock: +(opt('--knock') || [0])[0], group: 'real' });
} else {
  const dir = (opt('--dir') || [path.join(import.meta.dirname, '../fixtures/noise')])[0];
  if (!fs.existsSync(dir)) {
    console.error(`no fixtures in ${dir}: run "npm run fixtures" first`);
    process.exit(1);
  }
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.wav')).sort()) {
    const lab = path.join(dir, f.replace(/\.wav$/, '.txt'));
    if (fs.existsSync(lab)) files.push({ name: f.replace(/\.wav$/, ''), wav: path.join(dir, f), lab, group: f.split('_')[1] });
  }
}
const res = files.map(f => ({ ...f, ...evalFile(f.wav, f.lab, f.knock) }));
if (JSON_OUT) {
  console.log(JSON.stringify(res.map(({ name, group, exp, free }) => ({ name, group, exp, free })), null, 1));
  process.exit(0);
}
const pad = (s, n) => String(s).padStart(n);
console.log(`${'file'.padEnd(20)} | expected: rec  ghost | free: rec  wrong  sil`);
const tot = { er: 0, en: 0, eg: 0, fr: 0, fn: 0, fw: 0, fs: 0 };
for (const r of res) {
  console.log(
    `${r.name.padEnd(20)} |  ${pad(r.exp.rec + '/' + r.exp.n, 11)} ${pad(r.exp.ghost, 5)} |  ${pad(r.free.rec + '/' + r.free.n, 9)} ${pad(r.free.wrong, 5)} ${pad(r.free.sil, 4)}`,
  );
  tot.er += r.exp.rec;
  tot.en += r.exp.n;
  tot.eg += r.exp.ghost;
  tot.fr += r.free.rec;
  tot.fn += r.free.n;
  tot.fw += r.free.wrong;
  tot.fs += r.free.sil;
}
console.log(
  `${'TOTAL'.padEnd(20)} |  ${pad(tot.er + '/' + tot.en, 11)} ${pad(tot.eg, 5)} |  ${pad(tot.fr + '/' + tot.fn, 9)} ${pad(tot.fw, 5)} ${pad(tot.fs, 4)}`,
);
