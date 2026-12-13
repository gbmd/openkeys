import { describe, it, expect } from 'vitest';
import {
  audioPart,
  describeMedia,
  downsampleInt16,
  encodeWav,
  fullNotation,
  imagePart,
  keyPresses,
  moreHistory,
  rollData,
  setupInfo,
  textOfContent,
  toBase64,
  turnContent,
} from '../../src/coach/attach.js';
import { buildFollowupMessages, mediaError, mediaKinds } from '../../src/coach/openrouter.js';

const nm = m => 'N' + m;
const run = {
  beatsPerBar: 4,
  bps: 2,
  pieceNotes: [
    { t: 0, d: 1, m: 60, h: 'R' },
    { t: 1, d: 1, m: 62, h: 'R' },
    { t: 2, d: 1, m: 64, h: 'R' },
    { t: 3, d: 1, m: 65, h: 'R' },
  ],
  notes: [
    { t: 0, m: 60, st: 1, dt: 0.1, held: 0.25 },
    { t: 1, m: 62, st: 2, dt: null, held: null },
    { t: 2, m: 64, st: 1, dt: null, held: null },
  ],
  wrongs: [{ beat: 3, expected: [65], played: 66 }],
};

describe('text attachments', () => {
  it('full piece', () => {
    expect(fullNotation(run).notation).toMatch(/C4/);
  });
  it('key presses: relative ms, caps and flags truncation', () => {
    const rec = [
      { t: 1000, m: 60, on: true, v: 0.8, s: 'mic' },
      { t: 1250.4, m: 60, on: false },
      { t: 1500, m: 62, on: true, v: 1 },
    ];
    const k = keyPresses(rec, nm);
    expect(k.events).toEqual(['0 on N60 0.8 mic', '250 off N60', '500 on N62 1']);
    expect(k.truncated).toBeUndefined();
    const many = Array.from({ length: 700 }, (_, i) => ({ t: i, m: 60, on: i % 2 === 0, v: 0.5 }));
    const c = keyPresses(many, nm);
    expect(c.events.length).toBe(600);
    expect(c).toMatchObject({ truncated: true, total_events: 700 });
    expect(keyPresses([], nm)).toBeNull();
  });
  it('30-day history and minutes per day', () => {
    const h = moreHistory({
      history: {
        a: [
          { ts: 2, d: '2026-12-02', acc: 90, mode: 'wait', speed: 1, wrong: 1, missed: 0 },
          { ts: 1, d: '2026-11-01', acc: 50, mode: 'wait', speed: 1 },
        ],
      },
      titles: { a: 'Ode' },
      daily: { '2026-12-02': 600, '2026-12-03': 0 },
      dayKeys: ['2026-12-01', '2026-12-02', '2026-12-03'],
    });
    expect(h.runs).toEqual([
      { date: '2026-12-02', piece: 'Ode', accuracy: 90, mode: 'wait', speed: 1, wrong: 1, missed: 0 },
    ]);
    expect(h.minutes_per_day).toEqual({ '2026-12-02': 10 });
  });
  it('setup info drops undefined values', () => {
    const s = setupInfo({
      piano: { done: true, tune: -12, noiseDb: -50.123 },
      lat: { mic: 0.12, key: 'x' },
      settings: { mode: 'wait', speed: 1 },
      micOn: true,
      input: 'mic',
    });
    expect(s.calibration).toEqual({ done: true, tune_cents: -12, noise_db: -50.1 });
    expect(s.latency_ms).toEqual({ mic: 120 });
    expect(s.settings).toEqual({ mode: 'wait', speed: 1 });
  });
});

describe('piano roll data', () => {
  it('maps hits, misses and wrong notes', () => {
    const d = rollData(run);
    expect(d.written.length).toBe(4);
    const ok = d.played.filter(n => n.kind === 'ok');
    expect(ok[0]).toMatchObject({ m: 60, t: 0.2 }); // 0.1 s late at 2 beats/s
    expect(ok[0].d).toBeCloseTo(0.5); // held 0.25 s
    expect(d.played.find(n => n.kind === 'miss')).toMatchObject({ m: 62, t: 1 });
    expect(d.played.find(n => n.kind === 'wrong')).toMatchObject({ m: 66, t: 3 });
    expect(d.beats).toBe(4);
    expect(d.hi - d.lo).toBeGreaterThanOrEqual(11);
    expect(d.truncated).toBe(false);
  });
  it('cuts very long pieces', () => {
    const long = {
      ...run,
      pieceNotes: [
        { t: 0, d: 1, m: 60 },
        { t: 200, d: 1, m: 62 },
      ],
    };
    const d = rollData(long, 96);
    expect(d.written.length).toBe(1);
    expect(d.truncated).toBe(true);
  });
});

describe('audio encoding', () => {
  it('downsamples 48 kHz to 16 kHz by averaging', () => {
    const src = new Int16Array(4800).fill(1000);
    const out = downsampleInt16([src.subarray(0, 2000), src.subarray(2000)], 48000, 16000);
    expect(out.length).toBe(1600);
    expect(out[10]).toBe(1000);
    expect(downsampleInt16([new Int16Array(10)], 8000, 16000).length).toBe(10);
  });
  it('writes a valid 16-bit mono WAV header', () => {
    const w = encodeWav(Int16Array.from([1, -2, 3]), 16000);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...w.subarray(8, 12))).toBe('WAVE');
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(6);
    expect(w.length).toBe(50);
    expect(v.getInt16(46, true)).toBe(-2);
  });
  it('base64 of large arrays', () => {
    const b = new Uint8Array(100000).fill(65);
    expect(atob(toBase64(b)).length).toBe(100000);
  });
});

describe('multimodal messages', () => {
  it('turnContent: string without media, parts with media', () => {
    expect(turnContent('Why?', {}, [])).toBe('Why?');
    expect(turnContent('Why?', { my_setup: { a: 1 } }, [])).toBe('Why?\n\n[Attached: my_setup]\n{"a":1}');
    const c = turnContent('Why?', {}, [imagePart('QQ=='), audioPart('AAA')]);
    expect(c[0]).toEqual({ type: 'text', text: 'Why?' });
    expect(c[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,QQ==' } });
    expect(c[2]).toEqual({ type: 'input_audio', input_audio: { data: 'AAA', format: 'wav' } });
  });
  it('media only travels with its own turn; the request lists it', () => {
    const turns = [
      { role: 'user', content: turnContent('Look', {}, [imagePart('QQ==')]) },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'Why?' },
    ];
    const m = buildFollowupMessages({}, {}, turns);
    expect(Array.isArray(m[4].content)).toBe(false);
    expect(m[4].content).toMatch(/^Look/);
    const m2 = buildFollowupMessages({}, {}, turns.slice(0, 1));
    expect(Array.isArray(m2[4].content)).toBe(true);
    expect(mediaKinds(m2)).toEqual(['image']);
    expect(mediaKinds(m)).toEqual([]);
    expect(textOfContent(m2[4].content)).toMatch(/Look/);
  });
  it('describes media briefly for the "What is sent" box and explains rejections', () => {
    const d = describeMedia([{ role: 'user', content: turnContent('x', {}, [audioPart('A'.repeat(4000))]) }]);
    expect(JSON.stringify(d)).not.toContain('AAAA');
    expect(d[0].content[1].note).toMatch(/WAV recording, 3 KB/);
    expect(mediaError(['audio']).message).toMatch(/listen to audio/);
    expect(mediaError(['image']).message).toMatch(/see images/);
  });
});
