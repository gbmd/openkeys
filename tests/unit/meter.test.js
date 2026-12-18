import { describe, it, expect } from 'vitest';
import { BUILTIN, genNotes, makeSong } from '../../src/content/songs.js';
import { meterOf, noteParts, parseMeter, pulseOf, restsFor } from '../../src/music/meter.js';
import { parseNotation, toNotation } from '../../src/music/notation.js';

/** Sum of written notes and rests per bar, for one hand. */
function barSums(notes, bpb, bars) {
  const sums = Array(bars).fill(0),
    seen = new Set();
  const add = (t, d) => (sums[Math.floor(t / bpb + 1e-6)] += d);
  for (const n of notes) {
    if (seen.has(n.t)) continue; // chord
    seen.add(n.t);
    for (const p of noteParts(n.t, n.d, bpb)) add(p.t, p.d);
  }
  for (const r of restsFor(notes, bpb, 0, bars * bpb)) add(r.t, r.d);
  return sums.map(x => Math.round(x * 1000) / 1000);
}

describe('time signatures', () => {
  it('parses meters; beats are quarter notes', () => {
    expect(parseMeter('3/4')).toEqual({ n: 3, d: 4, beats: 3 });
    expect(parseMeter('6/8').beats).toBe(3);
    expect(parseMeter('3/8').beats).toBe(1.5);
    expect(parseMeter('3')).toBe(null);
    expect(parseMeter('3/5')).toBe(null);
  });
  it('keeps the meter of a song, and derives it from the bar length in older ones', () => {
    expect(makeSong({ src: 'C4', meter: '6/8' })).toMatchObject({ beatsPerBar: 3, meter: '6/8' });
    expect(makeSong({ src: 'C4', beatsPerBar: 3 })).toMatchObject({ beatsPerBar: 3, meter: '3/4' });
    expect(makeSong({ src: 'C4' }).meter).toBe('4/4');
    expect(makeSong({ src: 'meter: 6/8\nC4' })).toMatchObject({ beatsPerBar: 3, meter: '6/8' });
    expect(parseNotation('beats: 3\nC4').meta.beatsPerBar).toBe(3);
    expect(toNotation(makeSong({ title: 'x', src: 'C4', meter: '6/8' }))).toContain('meter: 6/8');
  });
  it('clicks three eighths at a time in 6/8', () => {
    expect(['4/4', '3/4', '2/2', '3/8', '6/8', '12/8'].map(meter => pulseOf({ meter }))).toEqual([
      1, 1, 2, 0.5, 1.5, 1.5,
    ]);
    expect(meterOf({ beatsPerBar: 1.5 })).toMatchObject({ n: 3, d: 8 });
  });
});
describe('bars add up', () => {
  it('in every built-in song and drill, for each hand', () => {
    for (const s of BUILTIN) {
      if (s.gen && s.gen.type === 'ear') continue; // never shown on a staff
      const notes = s.gen ? genNotes(s.gen) : s.notes;
      const bars = Math.ceil(Math.max(...notes.map(n => n.t + n.d)) / s.beatsPerBar - 1e-6);
      for (const h of ['R', 'L']) {
        const ns = notes.filter(n => n.h === h);
        if (ns.length)
          expect(barSums(ns, s.beatsPerBar, bars), `${s.id} ${h}`).toEqual(Array(bars).fill(s.beatsPerBar));
      }
    }
  });
  it('and the bar lines in the song texts are where the bars end', () => {
    for (const s of BUILTIN.filter(s => s.src)) {
      expect(s.errors, s.id).toEqual([]);
      for (const bar of s.src.replace(/[RL]H:/g, '').split(/[|\n]/)) {
        if (!bar.trim()) continue;
        const len = bar
          .trim()
          .split(/\s+/)
          .reduce((a, tok) => {
            const [x, y = 1] = (tok.split(':')[1] || '1').split('/');
            return a + x / y;
          }, 0);
        expect(len, `${s.id}: ${bar}`).toBeCloseTo(s.beatsPerBar);
      }
    }
  });
  it('starts songs with an upbeat late in the first bar', () => {
    expect(BUILTIN.find(s => s.id === 's_birthday').notes[0].t).toBe(2);
    expect(BUILTIN.find(s => s.id === 's_elise').notes[0].t).toBe(2);
  });
  it('ties notes over bar lines and splits lengths no single note has', () => {
    expect(noteParts(3, 2, 4)).toEqual([
      { t: 3, d: 1 },
      { t: 4, d: 1 },
    ]);
    expect(noteParts(0, 2.5, 4).map(p => p.d)).toEqual([2, 0.5]);
    expect(noteParts(0, 8, 4).map(p => p.d)).toEqual([4, 4]);
    expect(noteParts(0, 23 / 24, 4).map(p => p.d)).toEqual([1]); // MIDI: slightly short quarter note
    expect(noteParts(3, 25 / 24, 4)).toHaveLength(1);
    expect(noteParts(0, 1 / 3, 4).map(p => p.d)).toEqual([1 / 3]);
  });
  it('fills gaps with rests', () => {
    expect(restsFor([{ t: 0, d: 1 }], 4, 0, 8)).toEqual([
      { t: 1, d: 1 },
      { t: 2, d: 2 },
      { t: 4, d: 4, bar: true },
    ]);
  });
});
