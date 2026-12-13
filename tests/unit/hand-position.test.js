import { describe, it, expect } from 'vitest';
import { BUILTIN } from '../../src/content/songs.js';
import { describeHandPositions, handPositions, songHandPositions } from '../../src/music/hand-position.js';

const song = id => BUILTIN.find(s => s.id === id);
const withHands = s => s.notes.map(n => ({ ...n, h: n.h || (n.m < 60 ? 'L' : 'R') }));
const pos = (id, hand = 'both') => songHandPositions(song(id), withHands(song(id)), hand);

describe('hand positions', () => {
  it('s_mary: right thumb on middle C, five keys up to G4', () => {
    const p = pos('s_mary');
    expect(p.R.base).toBe(60);
    expect(p.R.fingers.map(x => x.m)).toEqual([60, 62, 64, 65, 67]);
    expect(p.L).toBeUndefined();
  });
  it('l4: left pinky on C3, thumb on G3', () => {
    const p = pos('l4');
    expect(p.L.base).toBe(48);
    expect(p.L.fingers.map(x => x.m)).toEqual([55, 53, 52, 50, 48]);
    expect(p.R).toBeUndefined();
  });
  it('s_ode2: both hands', () => {
    const p = pos('s_ode2');
    expect(p.R).toBeDefined();
    expect(p.L).toBeDefined();
  });
  it('respects the practised hand', () => {
    const p = pos('s_ode2', 'L');
    expect(p.R).toBeUndefined();
    expect(p.L).toBeDefined();
  });
  it('uses explicit fingering', () => {
    const p = handPositions([{ m: 64, h: 'R', f: 3, t: 0 }]);
    expect(p.R.base).toBe(60);
    const q = handPositions([{ m: 48, h: 'L', f: 4, t: 0 }]);
    expect(q.L.base).toBe(47);
  });
  it('without fingering, fits the first notes', () => {
    const p = handPositions([
      { m: 67, h: 'R', t: 0 },
      { m: 72, h: 'R', t: 1 },
      { m: 79, h: 'R', t: 2 },
    ]);
    expect(p.R.base).toBe(67);
    const q = handPositions([
      { m: 48, h: 'L', t: 0 },
      { m: 52, h: 'L', t: 1 },
    ]);
    expect(q.L.base).toBe(48);
  });
  it('skips generated drills', () => {
    expect(songHandPositions({ gen: {} }, [{ m: 60, h: 'R', t: 0 }], 'both')).toEqual({});
  });
  it('describes the position', () => {
    const nm = m => ({ 60: 'C4', 67: 'G4', 48: 'C3', 55: 'G3' })[m];
    expect(describeHandPositions(pos('s_mary'), nm)).toBe(
      'Right hand: thumb on middle C (C4), one finger per key up to G4.',
    );
    expect(describeHandPositions(pos('l4'), nm)).toContain('Left hand: pinky on C3');
  });
});
