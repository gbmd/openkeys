import { describe, it, expect } from 'vitest';
import { parseNotation, toNotation } from '../../src/music/notation.js';
import { BUILTIN } from '../../src/content/songs.js';

describe('notation', () => {
  it('parses notes, lengths, chords, rests, fingers and hands', () => {
    const { notes, errors } = parseNotation('RH: C4 E4:2 C4+E4+G4:1/2 R G4@5\nLH: C3:4');
    expect(errors).toEqual([]);
    expect(notes.filter(n => n.h === 'R').map(n => [n.t, n.m, n.d])).toEqual([
      [0, 60, 1],
      [1, 64, 2],
      [3, 60, 0.5],
      [3, 64, 0.5],
      [3, 67, 0.5],
      [4.5, 67, 1],
    ]);
    expect(notes.find(n => n.h === 'L')).toMatchObject({ t: 0, m: 48, d: 4 });
    expect(notes.find(n => n.f === 5).m).toBe(67);
  });
  it('reads a rest at the start of a line, not a hand', () => {
    expect(parseNotation('R:2 G4')).toMatchObject({ errors: [], notes: [{ t: 2, m: 67 }] });
    expect(parseNotation('L: C3').notes[0]).toMatchObject({ t: 0, h: 'L' });
  });
  it('reports unreadable tokens', () => {
    expect(parseNotation('C4 X9 D4').errors).toEqual(['X9']);
  });
  it('round-trips every built-in song', () => {
    for (const s of BUILTIN.filter(s => !s.gen)) {
      const back = parseNotation(toNotation(s, true)).notes;
      const key = n => `${n.t.toFixed(3)}/${n.m}/${n.h}`;
      expect(back.map(key), s.id).toEqual(s.notes.map(key));
    }
  });
});
