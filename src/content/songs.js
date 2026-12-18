// Built-in lessons, songs and drills, song construction, auto-fingering and exercise generators.
import { meterOf, parseMeter } from '../music/meter.js';
import { parseNotation } from '../music/notation.js';
import { isBlack } from '../music/notes.js';
import { state } from '../state/store.js';
import { clamp } from '../util.js';

export const BACH_SRC = [
  'C4 E4 G4 C5 E5 G4 C5 E5',
  'C4 D4 A4 D5 F5 A4 D5 F5',
  'B3 D4 G4 D5 F5 G4 D5 F5',
  'C4 E4 G4 C5 E5 G4 C5 E5',
  'C4 E4 A4 E5 A5 A4 E5 A5',
  'C4 D4 F#4 A4 D5 F#4 A4 D5',
  'B3 D4 G4 D5 G5 G4 D5 G5',
  'B3 C4 E4 G4 C5 E4 G4 C5',
]
  .map(b => {
    const s = b
      .split(' ')
      .map(x => x + ':1/4')
      .join(' ');
    return s + ' ' + s;
  })
  .join(' |\n');
export const MINUET_A =
  'D5 G4:1/2 A4:1/2 B4:1/2 C5:1/2 | D5 G4 G4 | E5 C5:1/2 D5:1/2 E5:1/2 F#5:1/2 | G5 G4 G4 | C5 D5:1/2 C5:1/2 B4:1/2 A4:1/2 | B4 C5:1/2 B4:1/2 A4:1/2 G4:1/2';
export const BUILTIN_RAW = [
  {
    id: 'l1',
    cat: 'Lessons',
    level: 1,
    title: '1 · Find middle C',
    bpm: 60,
    tip: 'Middle C is the white key just left of the two black keys in the middle of the keyboard (it has a dot here). Use your right thumb.',
    posture: 'Sit tall, relax your shoulders, curve your fingers and keep your wrists level.',
    src: 'C4@1:2 R:2 | C4@1:2 R:2 | C4@1:2 R:2 | C4@1:4',
  },
  {
    id: 'l2',
    cat: 'Lessons',
    level: 1,
    title: '2 · C, D and E',
    bpm: 66,
    tip: 'Thumb on C, finger 2 on D, finger 3 on E. Keep your hand relaxed and round, like holding a ball.',
    posture: 'Keep your fingers curved and your wrist level, not drooping.',
    src: 'C4 D4 E4:2 | E4 D4 C4:2 | C4 E4 D4 C4 | E4:2 C4:2 | D4 E4 D4 C4 | C4:4',
  },
  {
    id: 'l3',
    cat: 'Lessons',
    level: 1,
    title: '3 · Five fingers: C to G',
    bpm: 70,
    tip: 'One finger per key: C = 1 (thumb), D = 2, E = 3, F = 4, G = 5 (pinky). This is the "C position".',
    posture: 'Let your fingers fall on the keys with their tips, wrists level and arms relaxed.',
    src: 'C4 D4 E4 F4 | G4:4 | G4 F4 E4 D4 | C4:4 | C4 E4 G4:2 | G4 E4 C4:2 | E4 F4 G4 F4 | E4 D4 C4:2',
  },
  {
    id: 'l4',
    cat: 'Lessons',
    level: 1,
    title: '4 · Left hand: C to G',
    bpm: 70,
    tip: 'Now the left hand, one octave lower. Pinky (5) on C, thumb (1) on G.',
    posture: 'Same posture: relaxed shoulders, curved fingers, wrist level with your hand.',
    src: 'LH: C3 D3 E3 F3 | G3:4 | G3 F3 E3 D3 | C3:4 | C3 E3 G3:2 | G3 E3 C3:2',
  },
  {
    id: 'l5',
    cat: 'Lessons',
    level: 2,
    title: '5 · Black keys',
    bpm: 66,
    tip: 'Black keys are sharps (♯, one key up) and flats (♭, one key down). C♯ is the black key just right of C.',
    src: 'C4 C#4 D4 D#4 | E4:4 | F4 F#4 G4 G#4 | A4:4 | A4 Ab4 G4 Gb4 | F4:4 | E4 Eb4 D4 Db4 | C4:4',
  },
  {
    id: 'l6',
    cat: 'Lessons',
    level: 2,
    title: '6 · Hands together',
    bpm: 60,
    tip: 'The left hand holds long notes while the right hand moves. Tip: practise each hand alone first with the hand button.',
    src: 'RH: C4 D4 E4 C4 | E4 F4 G4:2 | G4 F4 E4 D4 | C4:4\nLH: C3:4 | C3:2 G3:2 | G3:4 | C3:4',
  },
  {
    id: 'l7',
    cat: 'Lessons',
    level: 2,
    title: '7 · First chords',
    bpm: 56,
    tip: 'Press all keys of a chord at the same time. C chord = C + E + G. With the microphone, chords are checked loosely.',
    src: 'C4+E4+G4:4 | C4+F4+A4:4 | B3+D4+G4:4 | C4+E4+G4:4 | C4+E4+G4:2 C4+F4+A4:2 | B3+D4+G4:2 C4+E4+G4:2',
  },
  {
    id: 'sc_c',
    cat: 'Technique',
    level: 2,
    title: 'C major scale (right hand)',
    bpm: 72,
    tip: 'After E (finger 3), tuck your thumb under to play F. On the way down, cross finger 3 over the thumb onto E.',
    src: 'C4@1 D4@2 E4@3 F4@1 | G4@2 A4@3 B4@4 C5@5 | B4@4 A4@3 G4@2 F4@1 | E4@3 D4@2 C4@1:2',
  },
  {
    id: 'sc_cl',
    cat: 'Technique',
    level: 2,
    title: 'C major scale (left hand)',
    bpm: 72,
    tip: 'Left hand: after G (thumb), cross finger 3 over to A.',
    src: 'LH: C3@5 D3@4 E3@3 F3@2 | G3@1 A3@3 B3@2 C4@1 | B3@2 A3@3 G3@1 F3@2 | E3@3 D3@4 C3@5:2',
  },
  {
    id: 'arp_c',
    cat: 'Technique',
    level: 2,
    title: 'Broken chords C – F – G – C',
    bpm: 72,
    tip: 'Play the chord notes one after another. Keep the wrist loose.',
    src: 'C4@1 E4@3 G4@5:2 | C4@1 F4@3 A4@5:2 | B3@1 D4@2 G4@5:2 | C4@1 E4@3 G4@5:2 | G4@5 E4@3 C4@1:2',
  },
  {
    id: 'sc_g',
    cat: 'Technique',
    level: 3,
    title: 'G major scale (right hand)',
    bpm: 72,
    tip: 'G major has one black key: F♯. Same thumb-tuck as in C major.',
    src: 'G4@1 A4@2 B4@3 C5@1 | D5@2 E5@3 F#5@4 G5@5 | F#5@4 E5@3 D5@2 C5@1 | B4@3 A4@2 G4@1:2',
  },
  {
    id: 'sc_am',
    cat: 'Technique',
    level: 3,
    title: 'A minor scale (right hand)',
    bpm: 72,
    tip: 'A minor uses only white keys, like C major, but starts on A. Listen to the sadder sound.',
    src: 'A4@1 B4@2 C5@3 D5@1 | E5@2 F5@3 G5@4 A5@5 | G5@4 F5@3 E5@2 D5@1 | C5@3 B4@2 A4@1:2',
  },
  {
    id: 'd1',
    cat: 'Training',
    drill: true,
    level: 1,
    title: 'Read notes: C to G',
    bpm: 60,
    gen: { lo: 60, hi: 67, n: 16, white: true },
    tip: 'Read the note on the staff and play it. If you are stuck for a few seconds, the key lights up.',
  },
  {
    id: 'd2',
    cat: 'Training',
    drill: true,
    level: 1,
    title: 'Read notes: C4 to C5',
    bpm: 60,
    gen: { lo: 60, hi: 72, n: 20, white: true },
  },
  {
    id: 'd3',
    cat: 'Training',
    drill: true,
    level: 2,
    title: 'Read notes: bass clef C3 to G3',
    bpm: 60,
    gen: { lo: 48, hi: 55, n: 16, white: true },
    tip: 'The lower staff (bass clef) is for the left hand. Its top line is A3.',
  },
  {
    id: 'd4',
    cat: 'Training',
    drill: true,
    level: 2,
    title: 'Read notes: C3 to C5, both staves',
    bpm: 60,
    gen: { lo: 48, hi: 72, n: 24, white: true },
  },
  {
    id: 'd5',
    cat: 'Training',
    drill: true,
    level: 3,
    title: 'Read notes: sharps & flats',
    bpm: 60,
    gen: { lo: 60, hi: 72, n: 20, white: false },
  },
  {
    id: 'ear1',
    cat: 'Training',
    drill: true,
    level: 1,
    title: 'Ear training: C to G',
    bpm: 60,
    gen: { type: 'ear', lo: 60, hi: 67, n: 12 },
    tip: 'Listen to the note, then find it on the keyboard. The first note is always C. Tap 👂 to hear it again.',
  },
  {
    id: 'ear2',
    cat: 'Training',
    drill: true,
    level: 2,
    title: 'Ear training: C4 to C5',
    bpm: 60,
    gen: { type: 'ear', lo: 60, hi: 72, n: 16 },
    tip: 'Listen, then find the note. The first note is C. Tap 👂 to hear it again.',
  },
  {
    id: 'sight',
    cat: 'Training',
    sheet: true,
    level: 2,
    title: 'Sight-reading challenge',
    bpm: 72,
    gen: { type: 'sight' },
    tip: 'A new short melody every time, sheet music only. Score 90%+ to level up. Try it in Keep tempo mode for a real test.',
  },
  {
    id: 's_mary',
    cat: 'Songs',
    level: 1,
    title: 'Mary Had a Little Lamb',
    bpm: 90,
    src: 'E4 D4 C4 D4 | E4 E4 E4:2 | D4 D4 D4:2 | E4 G4 G4:2 | E4 D4 C4 D4 | E4 E4 E4 E4 | D4 D4 E4 D4 | C4:4',
  },
  {
    id: 's_entchen',
    cat: 'Songs',
    level: 1,
    title: 'Alle meine Entchen',
    bpm: 96,
    src: 'C4 D4 E4 F4 | G4:2 G4:2 | A4 A4 A4 A4 | G4:4 | A4 A4 A4 A4 | G4:4 | F4 F4 F4 F4 | E4:2 E4:2 | D4 D4 D4 D4 | C4:4',
  },
  {
    id: 's_haenschen',
    cat: 'Songs',
    level: 1,
    title: 'Hänschen klein',
    bpm: 100,
    src: 'G4 E4 E4:2 | F4 D4 D4:2 | C4 D4 E4 F4 | G4 G4 G4:2 | G4 E4 E4:2 | F4 D4 D4:2 | C4 E4 G4 G4 | C4:4',
  },
  {
    id: 's_lune',
    cat: 'Songs',
    level: 1,
    title: 'Au clair de la lune',
    bpm: 90,
    src: 'C4 C4 C4 D4 | E4:2 D4:2 | C4 E4 D4 D4 | C4:4 | C4 C4 C4 D4 | E4:2 D4:2 | C4 E4 D4 D4 | C4:4',
  },
  {
    id: 's_ode',
    cat: 'Songs',
    level: 1,
    title: 'Ode to Joy',
    bpm: 96,
    src: 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:3/2 D4:1/2 D4:2 | E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:3/2 C4:1/2 C4:2',
  },
  {
    id: 's_jingle',
    cat: 'Songs',
    level: 1,
    title: 'Jingle Bells',
    bpm: 110,
    src: 'E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:3/2 D4:1/2 | E4:4 | F4 F4 F4:3/2 F4:1/2 | F4 E4 E4 E4:1/2 E4:1/2 | E4 D4 D4 E4 | D4:2 G4:2 | E4 E4 E4:2 | E4 E4 E4:2 | E4 G4 C4:3/2 D4:1/2 | E4:4 | F4 F4 F4 F4 | F4 E4 E4 E4:1/2 E4:1/2 | G4 G4 F4 D4 | C4:4',
  },
  {
    id: 's_twinkle',
    cat: 'Songs',
    level: 2,
    title: 'Twinkle Twinkle Little Star',
    bpm: 96,
    src: 'C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2',
  },
  {
    id: 's_jakob',
    cat: 'Songs',
    level: 2,
    title: 'Frère Jacques / Bruder Jakob',
    bpm: 100,
    src: 'C4 D4 E4 C4 | C4 D4 E4 C4 | E4 F4 G4:2 | E4 F4 G4:2 | G4:1/2 A4:1/2 G4:1/2 F4:1/2 E4 C4 | G4:1/2 A4:1/2 G4:1/2 F4:1/2 E4 C4 | C4 G3 C4:2 | C4 G3 C4:2',
  },
  {
    id: 's_ode2',
    cat: 'Songs',
    level: 2,
    title: 'Ode to Joy (both hands)',
    bpm: 84,
    src: 'RH: E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:3/2 D4:1/2 D4:2 | E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:3/2 C4:1/2 C4:2\nLH: C3:4 | G2:4 | C3:4 | G2:4 | C3:4 | G2:4 | C3:4 | G2:2 C3:2',
  },
  {
    id: 's_birthday',
    cat: 'Songs',
    level: 2,
    title: 'Happy Birthday',
    bpm: 90,
    beatsPerBar: 3,
    src: 'R:2 G4:3/4 G4:1/4 | A4 G4 C5 | B4:2 G4:3/4 G4:1/4 | A4 G4 D5 | C5:2 G4:3/4 G4:1/4 | G5 E5 C5 | B4 A4 F5:3/4 F5:1/4 | E5 C5 D5 | C5:3',
  },
  {
    id: 's_stille',
    cat: 'Songs',
    level: 2,
    title: 'Stille Nacht / Silent Night',
    bpm: 72,
    beatsPerBar: 3,
    src: 'G4:3/2 A4:1/2 G4 | E4:3 | G4:3/2 A4:1/2 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 | A4:2 A4 | C5:3/2 B4:1/2 A4 | G4:3/2 A4:1/2 G4 | E4:3 |\nA4:2 A4 | C5:3/2 B4:1/2 A4 | G4:3/2 A4:1/2 G4 | E4:3 | D5:2 D5 | F5:3/2 D5:1/2 B4 | C5:3 | E5:3 | C5:3/2 G4:1/2 E4 | G4:3/2 F4:1/2 D4 | C4:3',
  },
  {
    id: 's_minuet',
    cat: 'Songs',
    level: 3,
    title: 'Minuet in G (Petzold)',
    bpm: 100,
    beatsPerBar: 3,
    tip: 'A classic first "real" piece. Loop bars 1–4 first.',
    src:
      MINUET_A +
      ' | F#4 G4:1/2 A4:1/2 B4:1/2 G4:1/2 | A4:3 |\n' +
      MINUET_A +
      ' | A4 B4:1/2 A4:1/2 G4:1/2 F#4:1/2 | G4:3',
  },
  {
    id: 's_bach',
    cat: 'Songs',
    level: 3,
    title: 'Prelude in C (Bach), bars 1–8',
    bpm: 52,
    tip: 'Every bar is one chord, broken into the same pattern twice. Slow it down and keep it even.',
    src: BACH_SRC,
  },
  {
    id: 's_elise',
    cat: 'Songs',
    level: 3,
    title: 'Für Elise (opening)',
    bpm: 66,
    beatsPerBar: 3,
    tip: 'Practise the right hand alone first (hand button), slowly.',
    src: 'RH: R:2 E5:1/2 D#5:1/2 | E5:1/2 D#5:1/2 E5:1/2 B4:1/2 D5:1/2 C5:1/2 | A4:1 R:1/2 C4:1/2 E4:1/2 A4:1/2 | B4:1 R:1/2 E4:1/2 G#4:1/2 B4:1/2 | C5:1 R:1/2 E4:1/2 E5:1/2 D#5:1/2\nE5:1/2 D#5:1/2 E5:1/2 B4:1/2 D5:1/2 C5:1/2 | A4:1 R:1/2 C4:1/2 E4:1/2 A4:1/2 | B4:1 R:1/2 E4:1/2 C5:1/2 B4:1/2 | A4:3\nLH: R:3 | R:3 | A2:1/2 E3:1/2 A3:1/2 R:3/2 | E2:1/2 E3:1/2 G#3:1/2 R:3/2 | A2:1/2 E3:1/2 A3:1/2 R:3/2 | R:3\nA2:1/2 E3:1/2 A3:1/2 R:3/2 | E2:1/2 E3:1/2 G#3:1/2 R:3/2 | A2:1/2 E3:1/2 A3:1/2 R:3/2',
  },
];
export function diaOf(m, fl) {
  const pc = m % 12,
    oct = Math.floor(m / 12) - 1;
  const L = fl ? [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6] : [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  return oct * 7 + L[pc];
}
export function whiteMidi(d) {
  return (Math.floor(d / 7) + 1) * 12 + [0, 2, 4, 5, 7, 9, 11][((d % 7) + 7) % 7];
}
export function autoFinger(s) {
  if (s.gen || s.notes.some(n => n.f)) return;
  for (const h of ['R', 'L']) {
    const ns = s.notes.filter(n => n.h === h);
    if (!ns.length || ns.some(n => isBlack(n.m))) continue;
    const ds = ns.map(n => diaOf(n.m));
    const lo = Math.min(...ds),
      hi = Math.max(...ds);
    if (hi - lo > 4) continue;
    ns.forEach((n, i) => (n.f = h === 'R' ? ds[i] - lo + 1 : hi - ds[i] + 1));
  }
}
export function makeSong(o) {
  const s = { beatsPerBar: 4, bpm: 80, level: 1, ...o };
  if (s.gen) s.notes = [];
  else if (!o.notes) {
    const p = parseNotation(s.src || '');
    s.notes = p.notes;
    s.errors = p.errors;
    if (!o.title && p.meta.title) s.title = p.meta.title;
    if (!o.bpm && p.meta.bpm) s.bpm = p.meta.bpm;
    if (!o.beatsPerBar && !o.meter) {
      if (p.meta.beatsPerBar) s.beatsPerBar = p.meta.beatsPerBar;
      if (p.meta.meter) s.meter = p.meta.meter;
    }
  }
  s.bpm = clamp(+s.bpm || 80, 20, 300);
  const meter = parseMeter(s.meter);
  s.beatsPerBar = meter ? meter.beats : clamp(+s.beatsPerBar || 4, 1, 16);
  if (!meter) delete s.meter;
  const { n, d } = meterOf(s);
  s.meter = `${n}/${d}`;
  autoFinger(s);
  return s;
}
export const BUILTIN = BUILTIN_RAW.map(makeSong);
export function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}
export function genNotes(g) {
  if (g.type === 'sight') return genSight(state.adaptive.sight || 1);
  const pool = [];
  for (let m = g.lo; m <= g.hi; m++)
    if (g.type === 'ear' || !g.white || !isBlack(m)) if (g.type !== 'ear' || !isBlack(m)) pool.push(m);
  const out = [];
  let prev = -1;
  for (let i = 0; i < g.n; i++) {
    let m;
    if (g.type === 'ear' && i === 0) m = 60;
    else
      do {
        m = pick(pool);
      } while (m === prev && pool.length > 1);
    prev = m;
    out.push({
      t: g.type === 'ear' ? i * 2 : i,
      d: 1,
      m,
      h: m < 60 ? 'L' : 'R',
      fl: isBlack(m) && Math.random() < 0.5,
    });
  }
  return out;
}
export function genSight(L) {
  L = clamp(L, 1, 5);
  const lo = 28,
    hi = L >= 2 ? 35 : 32;
  const pats = [
    [1, 1, 1, 1],
    [2, 1, 1],
    [1, 1, 2],
    [2, 2],
  ];
  if (L >= 2) pats.push([3, 1], [1, 2, 1], [4]);
  if (L >= 3) pats.push([0.5, 0.5, 1, 1, 1], [1, 1, 0.5, 0.5, 1], [1, 0.5, 0.5, 2], [1.5, 0.5, 2]);
  const out = [];
  let d = pick([28, 30, 32]),
    t = 0;
  for (let b = 0; b < 4; b++) {
    const pat = b === 3 ? pick([[2, 2], [1, 1, 2], [4]]) : pick(pats);
    pat.forEach((dur, i) => {
      const last = b === 3 && i === pat.length - 1;
      if (last) d = hi >= 35 && d >= 32 ? 35 : 28;
      else if (out.length) {
        const r = Math.random(),
          step = r < 0.62 ? 1 : r < 0.85 && L >= 2 ? 2 : r < 0.93 ? 0 : 1;
        d = clamp(d + step * (Math.random() < 0.5 ? -1 : 1), lo, hi);
      }
      let m = whiteMidi(d),
        fl = false;
      if (L >= 5 && !last && Math.random() < 0.2) {
        const up = Math.random() < 0.5,
          mm = m + (up ? 1 : -1);
        if (isBlack(mm)) {
          m = mm;
          fl = !up;
        }
      }
      out.push({ t, d: dur, m, h: 'R', fl });
      t += dur;
    });
    if (L >= 4) {
      const first = out.find(n => n.h === 'R' && n.t >= b * 4);
      const pc = first ? first.m % 12 : 0;
      out.push({
        t: b * 4,
        d: 4,
        m: [0, 4, 7].includes(pc) ? 48 : [2, 5, 11].includes(pc) ? 43 : 41,
        h: 'L',
      });
    }
  }
  return out;
}
