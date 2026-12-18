import { describe, it, expect } from 'vitest';
import { parseMidi } from '../../src/import/midi-file.js';

const vlq = n => {
  const b = [n & 0x7f];
  while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
  return b;
};
function smf(notes, ppq = 480, time = null) {
  const ev = [];
  for (const [t, d, m] of notes) ev.push([t * ppq, 0x90, m, 90], [(t + d) * ppq, 0x80, m, 0]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const trk = [...vlq(0), 0xff, 0x51, 3, 0x07, 0xa1, 0x20];
  if (time) trk.push(0, 0xff, 0x58, 4, time[0], time[1], 24, 8);
  let last = 0;
  for (const e of ev) {
    trk.push(...vlq(e[0] - last), e[1], e[2], e[3]);
    last = e[0];
  }
  trk.push(0, 0xff, 0x2f, 0);
  const L = trk.length;
  return new Uint8Array([
    0x4d,
    0x54,
    0x68,
    0x64,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    ppq >> 8,
    ppq & 255,
    0x4d,
    0x54,
    0x72,
    0x6b,
    L >>> 24,
    (L >>> 16) & 255,
    (L >>> 8) & 255,
    L & 255,
    ...trk,
  ]).buffer;
}
describe('MIDI file import', () => {
  it('reads notes, tempo and splits hands by pitch', () => {
    const s = parseMidi(
      smf([
        [0, 1, 64],
        [1, 1, 62],
        [2, 2, 60],
        [0, 4, 48],
      ]),
    );
    expect(s.bpm).toBe(120);
    expect(s.notes.map(n => [n.t, n.d, n.m, n.h])).toEqual([
      [0, 4, 48, 'L'],
      [0, 1, 64, 'R'],
      [1, 1, 62, 'R'],
      [2, 2, 60, 'R'],
    ]);
  });
  it('reads the time signature and only cuts whole empty bars', () => {
    const s = parseMidi(
      smf(
        [
          [5, 1, 67],
          [6, 3, 72],
        ],
        480,
        [3, 2],
      ),
    );
    expect(s).toMatchObject({ meter: '3/4', beatsPerBar: 3 });
    expect(s.notes.map(n => n.t)).toEqual([2, 3]);
    expect(parseMidi(smf([[0, 1, 60]], 480, [6, 3]))).toMatchObject({ meter: '6/8', beatsPerBar: 3 });
  });
  it('rejects other files', () => {
    expect(() => parseMidi(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer)).toThrow();
  });
});
