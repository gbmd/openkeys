// Replay a recording through the note detector, offline.
//
//   node tests/tools/replay.mjs recording.wav [labels.txt] [--free] [--no-hp] [--knock Hz]
//
// labels.txt is the file "Meet your piano" exports (Audacity format). Lines "ASK <note>" tell
// the detector which note is expected (like the app does); with --free nothing is expected.
// Prints every detection, grouped by the note that was asked for.
import { heard, highpass, nm, readLabels, readWav, replay } from './replay-lib.mjs';

export { highpass };
const args = process.argv.slice(2);
const wavPath = args.find(a => a.endsWith('.wav'));
const labPath = args.find(a => a.endsWith('.txt'));
const FREE = args.includes('--free'),
  NOHP = args.includes('--no-hp');
const KNOCK = args.includes('--knock') ? +args[args.indexOf('--knock') + 1] : 0;

const { sr, x } = readWav(wavPath);
const r = replay(x, sr, labPath ? readLabels(labPath) : [], { free: FREE, knock: KNOCK, hp: !NOHP });
console.log(
  `noise ${r.noiseDb.toFixed(1)} dB, threshold ${r.thrDb.toFixed(1)} dB, ${FREE ? 'free listening' : 'expecting the asked note'}${NOHP ? ', no high-pass' : ''}${KNOCK ? `, knock ${KNOCK} Hz` : ''}`,
);
const fmt = g => `${nm(g.m)}${g.via === 'expect' ? '*' : ''}@${g.t.toFixed(1)}`;
if (r.quiet.length) console.log(`before the first note: ${r.quiet.map(fmt).join('  ')}`);
let ok = 0,
  n = 0;
for (const row of r.rows) {
  if (row.asked == null) {
    if (row.got.length) console.log(`  silence heard: ${row.got.map(fmt).join('  ')}`);
    continue;
  }
  n++;
  const good = heard(row);
  ok += good;
  console.log(`${good ? '✓' : '✗'} asked ${nm(row.asked).padEnd(4)} heard: ${row.got.map(fmt).join('  ') || '(nothing)'}`);
}
console.log(`${ok}/${n} asked notes recognised  (* = matched as the expected note)`);
