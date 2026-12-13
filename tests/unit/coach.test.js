import { describe, it, expect } from 'vitest';
import { buildCheckinReport, buildRunReport, notationFor } from '../../src/coach/report.js';
import { validateAction, validateCoach } from '../../src/coach/validate.js';
import {
  FOLLOWUP_PROMPT,
  MAX_FOLLOWUPS,
  SYSTEM_PROMPT,
  buildBody,
  buildFollowupBody,
  buildFollowupMessages,
  extractAction,
  extractJson,
  httpError,
} from '../../src/coach/openrouter.js';
import { mergeHistory, recordRun } from '../../src/state/history.js';
import { parseNotation } from '../../src/music/notation.js';

// Ode to Joy style piece: 4/4, E4 E4 F4 G4 | G4 F4 E4 D4 | ...
const NOTES = 'E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:3/2 D4:1/2 D4:2'
  .replace(/\|/g, '')
  .split(/\s+/)
  .reduce(
    (a, tok) => {
      const [name, d] = tok.split(':');
      const dur = d ? (d.includes('/') ? +d.split('/')[0] / +d.split('/')[1] : +d) : 1;
      const m = { C4: 60, D4: 62, E4: 64, F4: 65, G4: 67 }[name];
      a.notes.push({ t: a.t, d: dur, m, h: 'R' });
      a.t += dur;
      return a;
    },
    { t: 0, notes: [] },
  ).notes;

function run(over = {}) {
  return {
    at: 1000,
    songId: 's_test',
    title: 'Test piece',
    bpm: 96,
    beatsPerBar: 4,
    pieceNotes: NOTES,
    mode: 'play',
    speed: 0.75,
    hand: 'both',
    hint: 'always',
    bps: 1.2,
    loop: null,
    bars: 4,
    acc: 86,
    hits: 26,
    wrong: 2,
    missed: 1,
    best: 12,
    timing: { perfect: 10, good: 8, early: 2, late: 6, sum: 0, n: 26 },
    barErr: [
      [1, 2],
      [2, 1],
    ],
    input: 'midi',
    wrongs: [
      { beat: 5.5, expected: [65], played: 64 },
      { beat: 6, expected: [64], played: 76 },
    ],
    waits: [],
    missList: [{ beat: 9, m: 60 }],
    notes: NOTES.map((n, i) => ({ ...n, st: 1, dt: i === 6 ? 0.14 : i === 3 ? -0.02 : 0.01, held: null })),
    ...over,
  };
}
const player = { courseDone: 12, courseTotal: 34, streakDays: 3, minutesTotal: 95 };
const catalog = [{ id: 'l5', title: '5 · Black keys' }];

describe('run report', () => {
  const r = buildRunReport({
    run: run(),
    player,
    labels: 'german',
    history: [
      { ts: 500, d: '2026-12-12', acc: 71, mode: 'wait', speed: 0.6 },
      { ts: 1000, d: '2026-12-13', acc: 86, mode: 'play', speed: 0.75 },
    ],
    catalog,
  });
  it('follows the plan schema', () => {
    expect(r).toMatchObject({
      app: 'OpenKeys',
      version: 1,
      player: {
        level_hint: 'advancing beginner',
        course_step: '12/34',
        streak_days: 3,
        minutes_total: 95,
        input: 'midi',
        note_names: 'german',
      },
      piece: { id: 's_test', bpm: 96, beats_per_bar: 4, hands: 'R' },
      run: {
        mode: 'play',
        speed: 0.75,
        loop_bars: null,
        hand: 'both',
        accuracy: 86,
        hits: 26,
        wrong: 2,
        missed: 1,
        best_streak: 12,
      },
    });
    expect(r.piece.notation).toBe('E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:3/2 D4:1/2 D4:2');
    expect(r.catalog).toEqual(catalog);
  });
  it('lists wrong notes with expected/played/bar/beat', () => {
    const w = r.run.events.filter(e => e.kind === 'wrong');
    expect(w).toEqual([
      { bar: 2, beat: 2.5, expected: ['F4'], played: 'E4', kind: 'wrong', off_by: -1 },
      { bar: 2, beat: 3, expected: ['E4'], played: 'E5', kind: 'wrong', off_by: 12 },
    ]);
    expect(r.run.events.find(e => e.kind === 'missed')).toMatchObject({ bar: 3, beat: 2, expected: ['C4'] });
  });
  it('reports late notes and timing statistics, only informative bars', () => {
    expect(r.run.events.find(e => e.kind === 'late')).toMatchObject({ bar: 2, beat: 3, ms: 140 });
    expect(r.run.timing_ms).toMatchObject({ early: 2, late: 6 });
    expect(r.run.bars.map(b => b.bar)).toEqual([2, 3]);
  });
  it('excludes the current run from the history', () => {
    expect(r.history).toEqual([{ date: '2026-12-12', accuracy: 71, mode: 'wait', speed: 0.6 }]);
  });
  it('contains no audio fields', () => {
    const txt = JSON.stringify(r);
    expect(txt).not.toMatch(/audio|samples|wav|fft|spectrum/i);
  });
  it('caps events and keeps the most informative first', () => {
    const wrongs = Array.from({ length: 150 }, (_, i) => ({ beat: i % 16, expected: [60], played: 61 }));
    const big = buildRunReport({
      run: run({ wrongs, missList: [], notes: [] }),
      player,
      labels: 'letters',
      catalog,
    });
    expect(big.run.events.length).toBe(80);
    expect(big.run.events_truncated).toBe(true);
    expect(big.run.event_counts.wrong).toBe(150);
  });
  it('reports hesitations in Wait mode with the hint flag', () => {
    const w = buildRunReport({
      run: run({
        mode: 'wait',
        notes: [],
        wrongs: [],
        missList: [],
        waits: [
          { beat: 6, expected: [65], wait_ms: 3200, hint: true, wrong: 1 },
          { beat: 7, expected: [64], wait_ms: 300, hint: false, wrong: 0 },
        ],
      }),
      player,
      labels: 'letters',
    });
    expect(w.run.events).toEqual([
      {
        bar: 2,
        beat: 3,
        expected: ['F4'],
        kind: 'hesitation',
        wait_ms: 3200,
        hint_shown: true,
        wrong_before: 1,
      },
    ]);
    expect(w.run.timing_ms).toBeUndefined();
    expect(w.run.wait_ms).toMatchObject({ max: 3200, steps: 2 });
  });
  it('cuts long notation after a whole bar', () => {
    const long = Array.from({ length: 400 }, (_, i) => ({ t: i, d: 1, m: 60 + (i % 7), h: 'R' }));
    const n = notationFor(long, 4, null);
    expect(n.text.length).toBeLessThanOrEqual(1500);
    expect(n.bars).toBeGreaterThan(10);
    expect(n.total).toBe(100);
    expect(parseNotation(n.text).errors).toEqual([]);
  });
});

describe('check-in report', () => {
  it('summarises recent runs across pieces', () => {
    const r = buildCheckinReport({
      player,
      labels: 'letters',
      history: {
        a: [{ ts: 1, d: '2026-12-10', acc: 60, mode: 'wait', speed: 1, wrong: 5, missed: 0 }],
        b: [
          { ts: 2, d: '2026-12-11', acc: 80, mode: 'play', speed: 0.8, wrong: 2, missed: 1 },
          { ts: 3, d: '2026-12-12', acc: 90, mode: 'play', speed: 0.8, wrong: 1, missed: 0 },
        ],
      },
      progress: { a: { best: 60, stars: 1, plays: 1 }, b: { best: 90, stars: 2, plays: 2 } },
      titles: { a: 'A', b: 'B' },
      week: [0, 0, 5, 10, 0, 12.4, 3],
      goal: 10,
      next: { id: 'l9', title: 'Next' },
      catalog,
    });
    expect(r.task).toBe('checkin');
    expect(r.recent.map(x => x.piece)).toEqual(['a', 'b', 'b']);
    expect(r.pieces.map(p => p.id)).toEqual(['b', 'a']);
    expect(r.pieces[0].recent_accuracy).toEqual([80, 90]);
    expect(r.week.minutes).toEqual([0, 0, 5, 10, 0, 12, 3]);
  });
});

describe('validation', () => {
  const ctx = {
    hasSong: id => ['sc_c', 's_ode'].includes(id),
    barsOf: id => (id === 's_ode' ? 16 : 8),
    currentId: 's_ode',
  };
  const good = {
    summary: 'Nice run!',
    strengths: ['steady'],
    focus: [{ title: 'Bar 3', why: 'w', how: 'h' }],
    actions: [
      { type: 'loop', bars: [3, 4], speed: 0.6, mode: 'wait', label: 'Loop 3-4' },
      { type: 'song', id: 'sc_c', label: 'Scale' },
      {
        type: 'exercise',
        title: 'Drill',
        bpm: 60,
        notation: 'C4@1 D4@2 E4@3 F4@1 | C4:4',
        label: 'Practise',
      },
    ],
    encouragement: 'Go!',
  };
  it('keeps valid actions', () => {
    const { data, dropped } = validateCoach(good, ctx);
    expect(dropped).toBe(0);
    expect(data.actions.map(a => a.type)).toEqual(['loop', 'song', 'exercise']);
    expect(data.actions[0]).toMatchObject({ id: 's_ode', bars: [3, 4], speed: 0.6, mode: 'wait' });
    expect(validateAction({ type: 'settings', mode: 'play', speed: 0.75 }, ctx).label).toBe(
      'Keep tempo at 75% speed',
    );
  });
  it('drops bad song ids, out-of-range bars, bad speed and mode', () => {
    const bad = [
      { type: 'song', id: 'nope' },
      { type: 'loop', bars: [10, 20] },
      { type: 'loop', bars: [0, 2] },
      { type: 'loop', bars: [2] },
      { type: 'loop', bars: [1.5, 2] },
      { type: 'loop', bars: [1, 2], speed: 3 },
      { type: 'loop', bars: [1, 2], mode: 'fast' },
      { type: 'loop', id: 'ghost', bars: [1, 2] },
      { type: 'settings', speed: 0.1 },
      { type: 'settings' },
      { type: 'teleport' },
      null,
      'x',
    ];
    const { data, dropped } = validateCoach({ ...good, actions: bad }, ctx);
    expect(data.actions).toEqual([]);
    expect(dropped).toBe(bad.length);
  });
  it('drops exercises that do not parse, are too long or out of range', () => {
    const ex = n => ({ type: 'exercise', title: 't', bpm: 60, notation: n });
    const many = Array(65).fill('C4').join(' ');
    const { data } = validateCoach(
      {
        ...good,
        actions: [
          ex('C4 X9 D4'),
          ex(''),
          ex(many),
          ex('C9'),
          ex('C4 D4 E4'),
          { type: 'exercise', notation: 42 },
        ],
      },
      ctx,
    );
    expect(data.actions.map(a => a.src)).toEqual(['C4 D4 E4']);
  });
  it('accepts exactly 64 notes, strips header lines and clamps bpm', () => {
    const { data } = validateCoach(
      {
        ...good,
        actions: [
          {
            type: 'exercise',
            title: 'x',
            bpm: 900,
            notation: 'title: hi\nbpm: 5\n' + Array(64).fill('A4').join(' '),
          },
        ],
      },
      ctx,
    );
    expect(data.actions[0].bpm).toBe(60);
    expect(parseNotation(data.actions[0].src).notes.length).toBe(64);
  });
  it('clamps text, limits focus to 2, rejects nonsense', () => {
    const long = 'x'.repeat(1000);
    const { data } = validateCoach(
      { summary: long, focus: Array(5).fill({ title: 'T', why: long, how: 'h' }), actions: [] },
      ctx,
    );
    expect(data.summary.length).toBeLessThanOrEqual(220);
    expect(data.focus.length).toBe(2);
    expect(data.focus[0].why.length).toBeLessThanOrEqual(160);
    expect(data.focus[0].how.length).toBeLessThanOrEqual(160);
    expect(validateCoach('hello', ctx).data).toBeNull();
    expect(validateCoach({ foo: 1 }, ctx).data).toBeNull();
  });
});

describe('brevity limits', () => {
  const ctx = { hasSong: () => true, barsOf: () => 8, currentId: 's_ode' };
  it('clamps counts: strengths 2, focus 2, actions 3', () => {
    const song = i => ({ type: 'song', id: 'a' + i, label: 'L' + i });
    const { data, dropped } = validateCoach(
      {
        summary: 's',
        strengths: ['a', 'b', 'c', 'd'],
        focus: [1, 2, 3].map(i => ({ title: 'T' + i, why: 'w', how: 'h' })),
        actions: [1, 2, 3, 4, 5].map(song),
        encouragement: 'x'.repeat(500),
      },
      ctx,
    );
    expect(data.strengths).toEqual(['a', 'b']);
    expect(data.focus.map(f => f.title)).toEqual(['T1', 'T2']);
    expect(data.actions.length).toBe(3);
    expect(dropped).toBe(2);
    expect(data.encouragement.length).toBeLessThanOrEqual(120);
  });
  it('accepts an answer with only a summary (strengths and encouragement are optional)', () => {
    const { data } = validateCoach({ summary: 'Clean run, well done.' }, ctx);
    expect(data).toMatchObject({ summary: 'Clean run, well done.', strengths: [], focus: [], actions: [] });
    expect(data.encouragement).toBe('');
  });
  it('the prompt asks for brevity', () => {
    expect(SYSTEM_PROMPT).toMatch(/ONE short sentence/);
    expect(SYSTEM_PROMPT).toMatch(/at most 6 words/);
    expect(SYSTEM_PROMPT).toMatch(/at most 2 focus points/);
  });
});

describe('follow-up chat', () => {
  const report = { piece: { id: 's_ode' } };
  const first = { summary: 'Nice.' };
  it('builds system+report, first answer, follow-up instruction, then the turns', () => {
    const m = buildFollowupMessages(report, first, [{ role: 'user', content: 'Why?' }]);
    expect(m.map(x => x.role)).toEqual(['system', 'user', 'assistant', 'system', 'user']);
    expect(m[0].content).toBe(SYSTEM_PROMPT);
    expect(m[1].content).toBe(JSON.stringify(report));
    expect(m[2].content).toBe('{"summary":"Nice."}');
    expect(m[3].content).toBe(FOLLOWUP_PROMPT);
    expect(m[4]).toEqual({ role: 'user', content: 'Why?' });
  });
  it('keeps earlier turns in order and trims long histories to the recent ones', () => {
    const turns = [];
    for (let i = 0; i < 12; i++) {
      turns.push({ role: 'user', content: 'q' + i }, { role: 'assistant', content: 'a' + i });
    }
    turns.push({ role: 'user', content: 'last' });
    const m = buildFollowupMessages(report, first, turns);
    const t = m.slice(4);
    expect(t.length).toBeLessThanOrEqual(MAX_FOLLOWUPS * 2 - 1);
    expect(t[0].role).toBe('user');
    expect(t[t.length - 1].content).toBe('last');
  });
  it('follow-up request: plain text, no response_format, enough tokens for reasoning models', () => {
    const b = buildFollowupBody('', [{ role: 'user', content: 'x' }]);
    expect(b.response_format).toBeUndefined();
    expect(b.max_tokens).toBeGreaterThanOrEqual(1000);
    expect(b.reasoning).toEqual({ effort: 'low', exclude: true });
    expect(buildBody('', {}).max_tokens).toBeGreaterThanOrEqual(1500);
  });
  it('extracts text and an action from a ```json block', () => {
    const r = extractAction(
      'Try it slower.\n\n```json\n{"type":"loop","bars":[2,3],"speed":0.6,"label":"Loop 2-3"}\n```',
    );
    expect(r.text).toBe('Try it slower.');
    expect(r.action).toMatchObject({ type: 'loop', bars: [2, 3] });
    const ctx = { hasSong: () => true, barsOf: () => 8, currentId: 's_ode' };
    expect(validateAction(r.action, ctx)).toMatchObject({ type: 'loop', id: 's_ode', speed: 0.6 });
    expect(validateAction({ type: 'loop', bars: [9, 12] }, ctx)).toBeNull();
  });
  it('accepts {"action": {...}}, ignores broken or non-action blocks, keeps plain text', () => {
    expect(extractAction('Hi\n```json\n{"action":{"type":"song","id":"sc_c"}}\n```').action).toEqual({
      type: 'song',
      id: 'sc_c',
    });
    const bad = extractAction('Just text ```json\n{oops\n```');
    expect(bad.action).toBeNull();
    expect(bad.text).toBe('Just text');
    expect(extractAction('```json\n{"a":1}\n```').action).toBeNull();
    expect(extractAction('Plain answer.')).toEqual({ text: 'Plain answer.', action: null });
  });
});

describe('openrouter helpers', () => {
  it('extracts JSON from plain text, fences and chatter', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Sure! Here: {"a":{"b":"}"}} hope that helps')).toEqual({ a: { b: '}' } });
    expect(extractJson('no json')).toBeNull();
    expect(extractJson('[1,2]')).toBeNull();
  });
  it('builds the request as planned', () => {
    const b = buildBody('', { x: 1 });
    expect(b).toMatchObject({
      model: 'openai/gpt-4o-mini',
      max_tokens: 1600,
      temperature: 0.4,
      response_format: { type: 'json_object' },
    });
    expect(b.messages[1].content).toBe('{"x":1}');
    expect(b.messages[0].content).toMatch(/C4 D4 E4/);
  });
  it('explains HTTP errors', () => {
    expect(httpError(401).message).toMatch(/key/);
    expect(httpError(402).message).toMatch(/credit/);
    expect(httpError(429).message).toMatch(/Too many/);
  });
});

describe('history', () => {
  const e = (ts, acc = 80) => ({
    ts,
    d: 'x',
    acc,
    mode: 'wait',
    speed: 1,
    hand: 'both',
    loop: null,
    wrong: 0,
    missed: 0,
  });
  it('caps 8 per piece and 200 in total', () => {
    const st = { history: {} };
    for (let i = 0; i < 12; i++) recordRun(st, 'a', e(i));
    expect(st.history.a.map(x => x.ts)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    for (let p = 0; p < 40; p++) for (let i = 0; i < 8; i++) recordRun(st, 'p' + p, e(100 + p * 10 + i));
    const total = Object.values(st.history).reduce((a, l) => a + l.length, 0);
    expect(total).toBe(200);
    expect(st.history.a).toBeUndefined();
  });
  it('merges save files without duplicates', () => {
    const st = { history: { a: [e(1)] } };
    mergeHistory(st, { a: [e(1), e(2)], b: [e(3), { junk: 1 }] });
    expect(st.history.a.map(x => x.ts)).toEqual([1, 2]);
    expect(st.history.b.length).toBe(1);
  });
});
