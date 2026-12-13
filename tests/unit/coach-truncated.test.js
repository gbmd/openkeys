import { describe, it, expect } from 'vitest';
import { extractJson, repairTruncatedJson, buildBody } from '../../src/coach/openrouter.js';

// A real answer that hit the token limit (finish_reason "length"): the last string is cut off.
const CUT =
  '{"summary":"Clean run: 4 of 4 notes right, no wrong or missed notes, accuracy 100% \u2014 middle C is clearly findable for you. The only thing to polish is holding that first C for its full length.","strengths":["100% accuracy with 4 hits and 0 wrong notes","Best streak of 4 \u2014 the whole piece without a slip","You found middle C every time in Wait mode"],"focus":[{"title":"Hold the long C for its full value","why":"At bar 1, beat 1 you held C for only 0.12 of its 2 written beats (short_hold), and bar 4 asks for a full 4 beats.","how":"Count out loud \\"1 \u2013 2\\" (and \\"1 \u2013 2 \u2013 3 \u2013 4\\" in bar 4) and keep the key down until the last count. Let the sound ring rather than tapping and releasing."},{"title":"Settle before you start","why":"Your longest wait before a note was 1457 ms (mean 559 ms), so the first note takes a moment to find.","how":"Before pressing start, rest your right hand so the thumb sits on middle C. Then play on the count instead of searching."}],"actions":[{"type":"loop","bars":[1,4],"speed":1,"mode":"wait","label":"Loop the piece, hold each C long"},{"type":"exercise","title":"Long holds on middle C","notation":"RH: C4:4 | R:4 | C4:2 R:2 | C4:4","label":"Exercise: hold C for 4 beats"},{"type":"song","id":"l2","label":"Next: C, D and E"}],"encouragement":"Nice, steady start \u2014 keep that';

describe('coach answers cut off by the token limit', () => {
  it('still yields summary, focus and actions', () => {
    const v = extractJson(CUT);
    expect(v.summary).toMatch(/Clean run/);
    expect(v.focus).toHaveLength(2);
    expect(v.actions.map(a => a.type)).toEqual(['loop', 'exercise', 'song']);
    expect(v.encouragement).toMatch(/^Nice, steady start/);
  });
  it('drops a dangling key and closes nested structures', () => {
    expect(repairTruncatedJson('{"a":[1,2,{"b":"x"}],"c":')).toEqual({ a: [1, 2, { b: 'x' }] });
    expect(repairTruncatedJson('{"a":{"b":[1,2')).toEqual({ a: { b: [1, 2] } });
    expect(repairTruncatedJson('no json here')).toBeNull();
  });
  it('asks reasoning models to keep their thinking short', () => {
    const b = buildBody('x/y', { a: 1 });
    expect(b.max_tokens).toBeGreaterThanOrEqual(2000);
    expect(b.reasoning).toEqual({ effort: 'low', exclude: true });
  });
});
