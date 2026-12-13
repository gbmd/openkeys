// Note names, spellings and MIDI <-> name/frequency helpers.
import { settings } from '../state/store.js';

export const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const SOL = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
export const SOLF = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
export function isBlack(m) {
  return [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
}
export function freqOf(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}
export function nm(m, o = {}) {
  const pc = ((m % 12) + 12) % 12,
    oct = Math.floor(m / 12) - 1,
    st = o.style || settings.labels;
  let n;
  if (st === 'solfege') n = (o.fl ? SOLF : SOL)[pc];
  else {
    n = (o.fl ? FL : SH)[pc];
    if (st === 'german') {
      if (n === 'B') n = 'H';
      else if (n === 'Bb' || n === 'A#') n = 'B';
    }
    n = n.replace('#', '♯').replace(/^([A-H])b$/, '$1♭');
  }
  return o.oct === false ? n : n + oct;
}
export const LET = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
export function parseNoteName(s) {
  const r = /^([A-Ha-h])(##|#|♯|bb|b|♭)?(-?\d)?$/.exec(s);
  if (!r) return null;
  const a = r[2] || '';
  let acc = 0,
    fl = false;
  if (a === '#' || a === '♯') acc = 1;
  else if (a === '##') acc = 2;
  else if (a === 'b' || a === '♭') {
    acc = -1;
    fl = true;
  } else if (a === 'bb') {
    acc = -2;
    fl = true;
  }
  const oct = r[3] !== undefined ? parseInt(r[3], 10) : 4;
  const m = (oct + 1) * 12 + LET[r[1].toUpperCase()] + acc;
  return m < 21 || m > 108 ? null : { m, fl };
}
export function parseDur(s) {
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number);
    return a / b;
  }
  return parseFloat(s);
}
