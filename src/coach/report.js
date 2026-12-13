// Builds the "performance report" the AI coach gets: notes and timings, never audio. Pure functions:
// everything comes in as plain data (the run snapshot from engine.snapshotRun, history, progress ...).
import { toNotation } from '../music/notation.js';
import { nm } from '../music/notes.js';

export const REPORT_VERSION = 1;
export const MAX_EVENTS = 80;
export const MAX_BARS = 24;
export const NOTATION_SOFT = 1500; // characters; longer pieces are cut after the last bar that fits
export const NOTATION_HARD = 3000; // ... unless the loop being practised needs more
export const HIST_IN_REPORT = 8;

const r2 = x => Math.round(x * 100) / 100;
const style = labels => (labels === 'german' || labels === 'solfege' ? labels : 'letters');

/** Note name in the player's naming style, e.g. "H3" for German B. */
export function noteName(m, labels) {
  return nm(m, { style: style(labels) });
}
export function levelHint(done, total) {
  const f = total ? done / total : 0;
  return f < 0.35 ? 'beginner' : f < 0.75 ? 'advancing beginner' : 'intermediate';
}
export function inputName(src) {
  return src === 'mic' ? 'mic' : src === 'midi' ? 'midi' : src ? 'screen' : null;
}
/** The piece in our text format, cut after the last whole bar that fits the size budget. */
export function notationFor(notes, beatsPerBar, loop) {
  const song = { title: '', bpm: 0, beatsPerBar, notes };
  const full = toNotation(song, true);
  const end = notes.reduce((a, n) => Math.max(a, n.t + n.d), 0);
  const total = Math.max(1, Math.ceil(end / beatsPerBar - 1e-6));
  if (full.length <= NOTATION_SOFT) return { text: full, bars: null, total };
  const cut = k => toNotation({ ...song, notes: notes.filter(n => n.t < k * beatsPerBar - 1e-6) }, true);
  let lo = 1,
    hi = total - 1,
    best = 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cut(mid).length <= NOTATION_SOFT) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  let text = cut(best);
  if (loop && loop[1] > best) {
    const t2 = cut(Math.min(total, loop[1]));
    if (t2.length <= NOTATION_HARD) {
      best = Math.min(total, loop[1]);
      text = t2;
    }
  }
  return { text, bars: best >= total ? null : best, total };
}
function stats(run) {
  const ds = run.notes.filter(n => n.dt != null).map(n => n.dt * 1000);
  if (!ds.length) return null;
  const mean = ds.reduce((a, b) => a + b, 0) / ds.length;
  const sd = Math.sqrt(ds.reduce((a, b) => a + (b - mean) ** 2, 0) / ds.length);
  return {
    mean: Math.round(mean),
    sd: Math.round(sd),
    early: run.timing.early || 0,
    late: run.timing.late || 0,
  };
}
/** Most informative events first, capped at MAX_EVENTS, then in playing order. */
export function buildEvents(run, labels) {
  const bpb = run.beatsPerBar || 4;
  const at = beat => ({
    bar: Math.floor(beat / bpb + 1e-6) + 1,
    beat: r2((((beat % bpb) + bpb) % bpb) + 1),
  });
  const nmz = m => noteName(m, labels);
  const ev = [];
  for (const w of run.wrongs) {
    const e = {
      ...at(w.beat),
      expected: w.expected.map(nmz),
      played: nmz(w.played),
      kind: w.expected.length ? 'wrong' : 'extra',
    };
    if (w.expected.length === 1) e.off_by = w.played - w.expected[0];
    ev.push({ e, pri: 100 });
  }
  for (const x of run.missList || [])
    ev.push({ e: { ...at(x.beat), expected: [nmz(x.m)], kind: 'missed' }, pri: 90 });
  for (const w of run.waits || [])
    if (w.wait_ms >= 1500) {
      const e = { ...at(w.beat), expected: w.expected.map(nmz), kind: 'hesitation', wait_ms: w.wait_ms };
      e.hint_shown = !!w.hint;
      if (w.wrong) e.wrong_before = w.wrong;
      ev.push({ e, pri: 50 + Math.min(40, w.wait_ms / 200) });
    }
  const bps = run.bps || 1;
  for (const n of run.notes) {
    if (n.dt != null && Math.abs(n.dt) >= 0.1) {
      const ms = Math.round(n.dt * 1000);
      ev.push({
        e: { ...at(n.t), expected: [nmz(n.m)], kind: ms > 0 ? 'late' : 'early', ms: Math.abs(ms) },
        pri: 30 + Math.min(40, Math.abs(ms) / 10),
      });
    }
    if (n.held != null && n.d >= 1.5) {
      const hb = n.held * bps;
      if (hb < n.d * 0.6)
        ev.push({
          e: {
            ...at(n.t),
            expected: [nmz(n.m)],
            kind: 'short_hold',
            held_beats: r2(hb),
            written_beats: r2(n.d),
          },
          pri: 25,
        });
    }
  }
  const total = {};
  for (const x of ev) total[x.e.kind] = (total[x.e.kind] || 0) + 1;
  const kept = ev
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => b.pri - a.pri || a.i - b.i)
    .slice(0, MAX_EVENTS)
    .map(x => x.e)
    .sort((a, b) => a.bar - b.bar || a.beat - b.beat);
  return { events: kept, counts: total, truncated: ev.length > MAX_EVENTS };
}
/** Only bars with something to say: mistakes, or clearly early / late on average. */
export function buildBars(run) {
  const bpb = run.beatsPerBar || 4,
    err = new Map(run.barErr),
    dts = new Map();
  for (const n of run.notes)
    if (n.dt != null) {
      const b = Math.floor(n.t / bpb + 1e-6);
      (dts.get(b) || dts.set(b, []).get(b)).push(n.dt * 1000);
    }
  const out = [];
  for (let b = 0; b < run.bars; b++) {
    const errors = err.get(b) || 0,
      d = dts.get(b),
      mean = d ? d.reduce((a, c) => a + c, 0) / d.length : null;
    if (errors > 0 || (mean != null && d.length >= 2 && Math.abs(mean) >= 60)) {
      const o = { bar: b + 1, errors };
      if (mean != null) o.mean_ms = Math.round(mean);
      out.push(o);
    }
  }
  return out
    .sort((a, b) => b.errors - a.errors || a.bar - b.bar)
    .slice(0, MAX_BARS)
    .sort((a, b) => a.bar - b.bar);
}
export function buildPlayer(p, labels, input) {
  const o = {
    level_hint: levelHint(p.courseDone, p.courseTotal),
    course_step: `${p.courseDone}/${p.courseTotal}`,
    streak_days: p.streakDays,
    minutes_total: p.minutesTotal,
  };
  if (input) o.input = input;
  o.note_names = style(labels);
  return o;
}
export function buildCatalog(songs) {
  return songs.map(s => ({ id: s.id, title: s.title }));
}
/**
 * @param {object} a
 * @param {object} a.run         engine.snapshotRun() result
 * @param {object} a.player      { courseDone, courseTotal, streakDays, minutesTotal }
 * @param {string} a.labels      settings.labels
 * @param {Array}  a.history     state.history[songId] (newest last; may include this run)
 * @param {Array}  a.catalog     [{ id, title }]
 */
export function buildRunReport({ run, player, labels, history = [], catalog = [] }) {
  const bpb = run.beatsPerBar || 4;
  const hands = ['R', 'L'].filter(h => run.pieceNotes.some(n => n.h === h)).join('');
  const nt = notationFor(run.pieceNotes, bpb, run.loop);
  const piece = {
    id: run.songId,
    title: run.title,
    bpm: run.bpm,
    beats_per_bar: bpb,
    hands: hands.length === 2 ? 'both' : hands || 'R',
    bars: nt.total,
    notation: nt.text,
  };
  if (nt.bars) piece.notation_bars = `1-${nt.bars} of ${nt.total}`;
  const runO = {
    mode: run.mode,
    speed: run.speed,
    loop_bars: run.loop,
    hand: run.hand,
    hint_setting: run.hint,
    accuracy: run.acc,
    hits: run.hits,
    wrong: run.wrong,
    missed: run.missed,
    best_streak: run.best,
  };
  if (run.mode === 'play') {
    const t = stats(run);
    if (t) runO.timing_ms = t;
  } else if (run.waits && run.waits.length) {
    const w = run.waits.map(x => x.wait_ms);
    runO.wait_ms = {
      mean: Math.round(w.reduce((a, b) => a + b, 0) / w.length),
      max: Math.max(...w),
      steps: w.length,
    };
  }
  runO.bars = buildBars(run);
  const ev = buildEvents(run, labels);
  runO.events = ev.events;
  runO.event_counts = ev.counts;
  if (ev.truncated) runO.events_truncated = true;
  return {
    app: 'OpenKeys',
    version: REPORT_VERSION,
    task: 'run',
    player: buildPlayer(player, labels, inputName(run.input)),
    piece,
    run: runO,
    history: history
      .filter(h => h.ts !== run.at)
      .slice(-HIST_IN_REPORT)
      .map(h => {
        const o = { date: h.d, accuracy: h.acc, mode: h.mode, speed: h.speed };
        if (h.loop) o.loop_bars = h.loop;
        return o;
      }),
    catalog,
  };
}
/**
 * Check-in across pieces.
 * @param {object} a
 * @param {object} a.history   state.history (id -> runs)
 * @param {object} a.progress  state.progress
 * @param {object} a.titles    id -> title
 * @param {Array}  a.week      minutes practised on each of the last 7 days (oldest first)
 * @param {number} a.goal      daily goal in minutes
 * @param {object|null} a.next next course step { id, title }
 */
export function buildCheckinReport({
  player,
  labels,
  history = {},
  progress = {},
  titles = {},
  week = [],
  goal = 10,
  next = null,
  catalog = [],
}) {
  const runs = Object.entries(history)
    .flatMap(([id, list]) => list.map(h => ({ id, h })))
    .sort((a, b) => (a.h.ts || 0) - (b.h.ts || 0));
  const recent = runs.slice(-20).map(({ id, h }) => ({
    date: h.d,
    piece: id,
    title: titles[id] || id,
    accuracy: h.acc,
    mode: h.mode,
    speed: h.speed,
    wrong: h.wrong,
    missed: h.missed,
  }));
  const seen = [];
  for (const { id } of runs.slice().reverse()) if (!seen.includes(id)) seen.push(id);
  const pieces = seen.slice(0, 12).map(id => {
    const p = progress[id] || {},
      accs = (history[id] || []).map(h => h.acc);
    return {
      id,
      title: titles[id] || id,
      plays: p.plays || accs.length,
      best: p.best || 0,
      stars: p.stars || 0,
      recent_accuracy: accs.slice(-4),
    };
  });
  return {
    app: 'OpenKeys',
    version: REPORT_VERSION,
    task: 'checkin',
    player: buildPlayer(player, labels, null),
    week: { minutes: week.map(x => Math.round(x)), daily_goal_minutes: goal },
    recent,
    pieces,
    next_in_course: next,
    catalog,
  };
}
