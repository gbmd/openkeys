// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { parseMusicXML } from '../../src/import/musicxml.js';

describe('MusicXML time signature', () => {
  const score = (beats, type, first) => `<score-partwise><part id="P1">
    <measure number="0"><attributes><divisions>2</divisions><time><beats>${beats}</beats><beat-type>${type}</beat-type></time></attributes>
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>${first}</duration></note></measure>
    <measure number="1"><note><pitch><step>C</step><octave>5</octave></pitch><duration>${(beats * 8) / type}</duration></note></measure>
    </part></score-partwise>`;
  it('reads 6/8 and 3/8, and moves an upbeat to the end of its bar', () => {
    const a = parseMusicXML(score(6, 8, 1));
    expect(a).toMatchObject({ meter: '6/8', beatsPerBar: 3 });
    expect(a.notes.map(n => n.t)).toEqual([2.5, 3]);
    expect(parseMusicXML(score(3, 8, 3))).toMatchObject({ meter: '3/8', beatsPerBar: 1.5 });
    expect(parseMusicXML(score(3, 4, 6)).notes.map(n => n.t)).toEqual([0, 3]);
  });
});
