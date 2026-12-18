// Practice engine: song preparation, timing (wait / keep tempo), judging, scoring, loops, latency model.
import { Mic } from '../audio/mic.js';
import { AC, click, ensureAudio, stopPreview, tone } from '../audio/sound.js';
import { pulseOf } from '../music/meter.js';
import { COURSE } from '../content/course.js';
import { genNotes } from '../content/songs.js';
import { keepAwake } from './wakelock.js';
import { COL, hintsVisible } from '../render/canvas.js';
import { recordRun } from '../state/history.js';
import { persistStorage } from '../state/persist.js';
import { checkBadges, markDay } from '../state/progress.js';
import { save, settings, state, today } from '../state/store.js';
import { closeSheets, hideMsg, openSheet, showPauseMsg, showStartMsg, syncUI, toast } from '../ui/core.js';
import { TOUR, tourOnNote } from '../ui/tour.js';
import { armChoices, choiceNote } from '../ui/key-choice.js';
import { $, clamp, now } from '../util.js';

/** Optional callbacks for tests and debugging, e.g. hooks.onNote = (midi, source, result) => {} */
export const hooks = {};
export const G = {
  song: null,
  notes: [],
  steps: [],
  stepIdx: 0,
  beat: 0,
  playing: false,
  demo: false,
  finished: false,
  hits: 0,
  wrong: 0,
  missed: 0,
  streak: 0,
  best: 0,
  endBeat: 0,
  fullEnd: 0,
  bars: 1,
  waitSince: 0,
  lastAdvance: 0,
  stepWrong: 0,
  kbLo: 48,
  kbHi: 83,
  pressed: new Map(),
  lastHit: new Map(),
  started: false,
  loop: null,
  loopPass: 0,
  loopStart: 0,
  genCache: null,
  fx: [],
  rec: [],
  take: null,
  barErr: new Map(),
  timing: null,
  earFor: -1,
  dayKey: '',
  kbBase: 60,
  // richer run data for the AI coach (reset with every run)
  wrongs: [],
  waits: [],
  missList: [],
  srcs: {},
  lastRun: null,
};
const RUN_LOG_MAX = 400;
export const EARLY = 0.25;
export const LATE = 0.32;
export function audLat() {
  return AC ? clamp((AC.outputLatency || 0) + (AC.baseLatency || 0), 0, 0.3) : 0;
}
export const LAT_DEF = { mic: 0.12, touch: 0.03, key: 0.01, midi: 0.01 };
export const SRC_NAME = {
  mic: 'Microphone',
  touch: 'Screen',
  key: 'Computer keyboard',
  midi: 'MIDI keyboard',
};
export function inLat(src) {
  return typeof state.lat[src] === 'number' ? state.lat[src] : LAT_DEF[src] || 0;
}
export function visComp() {
  return G.song && (G.demo || effMode() === 'play') ? audLat() : 0;
}
export function vBeat() {
  return G.beat - visComp() * bpsNow();
}
export function maxInLat() {
  return Math.max(inLat('touch'), inLat('key'), inLat('midi'), Mic.on ? inLat('mic') : 0);
}
export function isEar() {
  return !!(G.song && G.song.gen && G.song.gen.type === 'ear');
}
export function effMode() {
  return G.song && G.song.drill ? 'wait' : settings.mode;
}
export function bpsNow() {
  return (G.song.bpm / 60) * settings.speed;
}
export function loadSong(s) {
  if (!s) return;
  stopPreview();
  G.playing = false;
  G.demo = false;
  G.pressed.clear();
  G.loop = null;
  G.loopPass = 0;
  G.song = s;
  settings.lastSong = s.id;
  save();
  prepare(true);
  syncUI();
  showStartMsg();
}
export function prepare(regen = true) {
  const s = G.song;
  if (s.gen && (regen || !G.genCache)) G.genCache = genNotes(s.gen);
  let all = (s.gen ? G.genCache : s.notes).map(n => ({
    ...n,
    h: n.h || (n.m < 60 ? 'L' : 'R'),
    st: 0,
    req: true,
  }));
  const hand = s.drill || s.sheet ? 'both' : settings.hand;
  if (hand !== 'both') {
    let any = false;
    for (const n of all) {
      n.req = n.h === hand;
      any = any || n.req;
    }
    if (!any) all.forEach(n => (n.req = true));
  }
  all.sort((a, b) => a.t - b.t || a.m - b.m);
  G.fullEnd = all.reduce((a, n) => Math.max(a, n.t + n.d), 0);
  G.bars = Math.max(1, Math.ceil(G.fullEnd / s.beatsPerBar - 1e-6));
  let lo = 108,
    hi = 21;
  for (const n of all) {
    lo = Math.min(lo, n.m);
    hi = Math.max(hi, n.m);
  }
  if (!all.length) {
    lo = 60;
    hi = 71;
  }
  lo = Math.floor(lo / 12) * 12;
  hi = Math.floor(hi / 12) * 12 + 11;
  while (hi - lo + 1 < 24) {
    if (60 - lo <= hi - 59 && lo > 24) lo -= 12;
    else if (hi < 107) hi += 12;
    else lo -= 12;
  }
  G.kbLo = Math.max(24, lo);
  G.kbHi = Math.min(107, hi);
  G.kbBase = G.kbLo <= 60 && G.kbHi >= 76 ? 60 : G.kbLo + (G.kbHi - G.kbLo >= 36 ? 12 : 0);
  if (G.loop) {
    G.loop.a = clamp(G.loop.a, 1, G.bars);
    G.loop.b = clamp(G.loop.b, G.loop.a, G.bars);
    const a = (G.loop.a - 1) * s.beatsPerBar,
      b = G.loop.b * s.beatsPerBar;
    all = all.filter(n => n.t >= a - 1e-6 && n.t < b - 1e-6);
    G.loopStart = a;
    G.endBeat = b;
  } else {
    G.loopStart = 0;
    G.endBeat = G.fullEnd;
  }
  G.notes = all;
  G.steps = [];
  for (const n of all) {
    if (!n.req) continue;
    const l = G.steps[G.steps.length - 1];
    if (l && Math.abs(l.t - n.t) < 1e-3) l.notes.push(n);
    else G.steps.push({ t: n.t, notes: [n] });
  }
  resetRun();
}
export function resetRun() {
  for (const n of G.notes) {
    n.st = 0;
    delete n.dt;
    delete n.loose;
  }
  G.stepIdx = 0;
  G.hits = G.wrong = G.missed = G.streak = G.best = 0;
  G.finished = false;
  G.waitSince = 0;
  G.stepWrong = 0;
  G.started = false;
  G.lastHit.clear();
  G.fx = [];
  G.rec = [];
  G.barErr = new Map();
  G.wrongs = [];
  G.waits = [];
  G.missList = [];
  G.srcs = {};
  G.timing = { perfect: 0, good: 0, early: 0, late: 0, sum: 0, n: 0 };
  G.earFor = -1;
  // an upbeat starts late in its bar: do not wait through the rests before it
  G.firstBeat = G.notes.length ? Math.max(G.loopStart, G.notes[0].t) : G.loopStart;
  G.beat = effMode() === 'play' && !G.demo ? G.loopStart - G.song.beatsPerBar : G.firstBeat - 1;
}
export function start() {
  if (!G.song) return;
  ensureAudio();
  stopPreview();
  if (G.demo) {
    G.demo = false;
    resetRun();
  }
  if (G.finished) prepare(!G.loop);
  hideMsg();
  closeSheets();
  const fresh = !G.started;
  G.playing = true;
  G.started = true;
  keepAwake(true);
  if (settings.micOn && !Mic.on) Mic.start();
  Mic.keepStart(fresh);
}
export function pause() {
  if (!G.playing) return;
  G.playing = false;
  keepAwake(false);
  Mic.keepStop();
  if (G.demo) {
    G.demo = false;
    resetRun();
    showStartMsg();
    return;
  }
  showPauseMsg();
}
export function togglePlay() {
  if (G.playing) pause();
  else start();
}
export function restart() {
  if (!G.song) return;
  G.demo = false;
  prepare(!G.loop);
  start();
}
export function listen() {
  if (!G.song) return;
  ensureAudio();
  if (isEar()) {
    if (G.playing) replayEar();
    else start();
    return;
  }
  G.demo = true;
  resetRun();
  hideMsg();
  G.playing = true;
  G.started = true;
}
export function replayEar() {
  const st = G.steps[G.stepIdx];
  if (st) {
    ensureAudio();
    for (const n of st.notes) tone(n.m, 0.9, 0.02, 0.85);
  }
}
export let dayCheck = 0;
export function advance(dt, t) {
  const s = G.song,
    bps = bpsNow(),
    prev = G.beat,
    mode = G.demo ? 'play' : effMode();
  if (mode === 'play') G.beat += dt * bps;
  else {
    const st = G.steps[G.stepIdx],
      target = st ? st.t : G.endBeat;
    if (G.beat < target) G.beat = Math.min(target, G.beat + dt * bps);
    if (st && G.beat >= target - 1e-6) {
      if (!G.waitSince) G.waitSince = t;
    } else G.waitSince = 0;
  }
  if (isEar() && !G.demo) {
    const st = G.steps[G.stepIdx];
    if (st && G.earFor !== G.stepIdx && G.beat >= st.t - 0.3) {
      G.earFor = G.stepIdx;
      for (const n of st.notes) tone(n.m, 0.9, 0.05, 0.85);
    }
  }
  const pulse = pulseOf(s),
    perBar = Math.round(s.beatsPerBar / pulse),
    k0 = Math.floor(prev / pulse),
    k1 = Math.floor(G.beat / pulse);
  for (let k = k0 + 1; k <= k1; k++) {
    const b = k * pulse,
      acc = k % perBar === 0;
    if (
      (b < G.firstBeat - 1e-6 && mode === 'play' && !G.demo) ||
      (settings.metronome && b >= G.loopStart && b < G.endBeat)
    )
      click(acc);
  }
  for (const n of G.notes) {
    if (n.t > G.beat + 1e-4) break;
    if (n.st !== 0) continue;
    if (G.demo || !n.req) {
      n.st = 3;
      const sec = n.d / bps;
      if (settings.sound && (G.demo || !Mic.on)) tone(n.m, sec * 0.95, 0, 0.7);
      G.pressed.set(n.m, { kind: 'auto', until: t + Math.max(150, sec * 1000 - 40), src: 'auto', h: n.h });
    } else if (mode === 'play' && n.t < G.beat - (LATE + visComp() + maxInLat()) * bps) {
      n.st = 2;
      G.missed++;
      G.streak = 0;
      errAt(n.t);
      if (G.missList.length < RUN_LOG_MAX) G.missList.push({ beat: n.t, m: n.m });
    }
  }
  if (mode === 'play')
    while (G.steps[G.stepIdx] && G.steps[G.stepIdx].notes.every(n => n.st !== 0)) G.stepIdx++;
  if (G.demo) {
    if (G.beat > G.endBeat + 0.5) {
      G.demo = false;
      G.playing = false;
      resetRun();
      showStartMsg();
    }
    return;
  }
  state.stats.practiceSec += dt;
  if (!G.dayKey || t - dayCheck > 2000) {
    dayCheck = t;
    G.dayKey = today();
    save();
    if ((state.stats.daily[G.dayKey] || 0) >= settings.dailyGoal * 60 && state.stats.goalDay !== G.dayKey) {
      state.stats.goalDay = G.dayKey;
      markDay();
      toast(`🎯 Daily goal reached: ${settings.dailyGoal} minutes today!`, 3000);
      checkBadges({});
    }
  }
  state.stats.daily[G.dayKey] = (state.stats.daily[G.dayKey] || 0) + dt;
  if (mode === 'play') {
    if (G.beat > G.endBeat + 0.6 + (LATE + visComp() + maxInLat()) * bps) done();
  } else if (G.stepIdx >= G.steps.length) {
    const lt = G.steps.length ? G.steps[G.steps.length - 1].t : 0;
    if (G.beat >= Math.min(G.endBeat, lt + 1.5) - 1e-6) done();
  }
}
export function done() {
  return G.loop ? loopPass() : finish();
}
export function noteOn(m, src, vel = 0.8) {
  const t = now();
  if (src === 'touch' || src === 'key') {
    ensureAudio();
    if (settings.sound) tone(m, 0.9, 0, vel);
  }
  if (src !== 'mic') Mic.mark(t, m);
  if (G.calib) {
    if (!(src === 'mic' && m >= 84)) {
      G.calib.taps.push({ t, src });
      G.pressed.set(m, { kind: 'neutral', until: src === 'mic' ? t + 300 : Infinity, src });
    }
    return;
  }
  if (TOUR.on) {
    G.pressed.set(m, { kind: 'neutral', until: src === 'mic' ? t + 300 : Infinity, src });
    tourOnNote(m, src, t);
    return;
  }
  if ((!G.playing || G.demo) && choiceNote(m, src, src === 'mic' ? Mic.lastVia : null)) {
    G.pressed.set(m, { kind: 'ok', until: t + 400, src });
    return;
  }
  let res = 'neutral';
  if (G.playing && !G.demo && !G.finished) {
    G.rec.push({ t, m, on: true, v: vel, s: src });
    res = judge(m, src, t);
    if (res !== 'neutral') G.srcs[src] = (G.srcs[src] || 0) + 1;
  }
  G.pressed.set(m, { kind: res, until: src === 'mic' ? t + 350 : Infinity, src });
  if (hooks.onNote) hooks.onNote(m, src, res);
}
export function noteOff(m, src) {
  const p = G.pressed.get(m);
  if (p && p.src === src && p.until === Infinity) p.until = now() + 100;
  if (G.playing && !G.demo) G.rec.push({ t: now(), m, on: false });
}
export function errAt(beat) {
  const b = Math.floor(Math.max(0, beat) / G.song.beatsPerBar);
  G.barErr.set(b, (G.barErr.get(b) || 0) + 1);
}
export function judge(m, src, t) {
  const tolOct = src === 'mic' && settings.octTol;
  const match = n => n.m === m || (tolOct && (n.m - m) % 12 === 0);
  if (effMode() === 'wait') {
    const st = G.steps[G.stepIdx];
    if (!st) return 'neutral';
    const n = st.notes.find(x => x.st === 0 && match(x));
    if (n) {
      hit(n, t);
      stepCheck(st, src, t);
      return 'ok';
    }
    if (st.notes.some(x => x.st === 1 && match(x))) return 'ok';
    if (src === 'mic') {
      const pv = G.steps[G.stepIdx - 1];
      if (pv && pv.notes.some(match) && t - G.lastAdvance < 700) return 'neutral';
    }
    G.wrong++;
    G.streak = 0;
    G.stepWrong++;
    errAt(st.t);
    logWrong(
      st.t,
      st.notes.filter(x => x.st === 0).map(x => x.m),
      m,
    );
    return 'bad';
  }
  const bps = bpsNow(),
    jb = vBeat() - inLat(src) * bps,
    early = EARLY * bps,
    late = LATE * bps;
  let best = null,
    bd = 1e9;
  for (const n of G.notes) {
    if (n.t > jb + early) break;
    if (n.st !== 0 || !n.req || !match(n)) continue;
    const d = jb - n.t;
    if (d >= -early && d <= late && Math.abs(d) < bd) {
      bd = Math.abs(d);
      best = n;
    }
  }
  if (best) {
    hit(best, t);
    timingFx(best, src, t, jb);
    const st = G.steps.find(s => s.notes.includes(best));
    if (st) stepCheck(st, src, t);
    return 'ok';
  }
  const lh = G.lastHit.get(((m % 12) + 12) % 12);
  if (lh && t - lh < 400) return 'neutral';
  G.wrong++;
  G.streak = 0;
  errAt(jb);
  {
    // what was the player probably aiming for: the closest note still waiting near this moment
    let near = null;
    for (const n of G.notes) {
      if (n.t > jb + 1) break;
      if (
        n.st === 0 &&
        n.req &&
        Math.abs(n.t - jb) <= 1 &&
        (!near || Math.abs(n.t - jb) < Math.abs(near.t - jb))
      )
        near = n;
    }
    if (near)
      logWrong(
        near.t,
        G.notes.filter(n => n.st === 0 && n.req && Math.abs(n.t - near.t) < 1e-3).map(n => n.m),
        m,
      );
    else logWrong(Math.max(G.loopStart, jb), [], m);
  }
  G.fx.push({ txt: '✗', col: COL.bad, m, t0: t });
  return 'bad';
}
export function logWrong(beat, expected, played) {
  if (G.wrongs.length < RUN_LOG_MAX) G.wrongs.push({ beat, expected, played });
}
export function timingFx(n, src, t, jb) {
  const dt = (jb - n.t) / bpsNow();
  n.dt = dt;
  if (settings.latAuto && Math.abs(dt) < 0.2 && SRC_NAME[src])
    state.lat[src] = clamp(inLat(src) + 0.08 * dt, -0.05, 0.4);
  const T = G.timing,
    a = Math.abs(dt);
  T.n++;
  T.sum += dt;
  let txt, col;
  if (a < 0.07) {
    T.perfect++;
    txt = 'Perfect';
    col = COL.ok;
  } else if (a < 0.16) {
    T.good++;
    txt = 'Good';
    col = '#9be7b0';
  } else if (dt < 0) {
    T.early++;
    txt = 'Early';
    col = '#ffd166';
  } else {
    T.late++;
    txt = 'Late';
    col = '#ffb35c';
  }
  G.fx.push({ txt, col, m: n.m, t0: t });
}
export function hit(n, t) {
  n.st = 1;
  n.hitAt = t;
  G.hits++;
  G.streak++;
  G.best = Math.max(G.best, G.streak);
  G.lastHit.set(n.m % 12, t);
}
export function stepCheck(st, src, t) {
  const pend = st.notes.filter(n => n.st === 0);
  if (
    pend.length &&
    src === 'mic' &&
    st.notes.length > 1 &&
    st.notes.length - pend.length >= Math.ceil(st.notes.length / 2)
  )
    for (const n of pend) {
      n.st = 1;
      n.loose = true;
      G.hits++;
    }
  if (effMode() === 'wait' && st === G.steps[G.stepIdx] && st.notes.every(n => n.st !== 0)) {
    if (G.waitSince > 0 && G.waits.length < RUN_LOG_MAX)
      G.waits.push({
        beat: st.t,
        expected: st.notes.map(n => n.m),
        wait_ms: Math.round(Math.min(20000, Math.max(0, t - G.waitSince))),
        hint: hintsVisible(t),
        wrong: G.stepWrong,
      });
    G.stepIdx++;
    G.lastAdvance = t;
    G.waitSince = 0;
    G.stepWrong = 0;
  }
}
export function scoreNow() {
  const tot = G.steps.reduce((a, s) => a + s.notes.length, 0);
  if (!tot) return 0;
  const den = effMode() === 'wait' ? G.hits + G.wrong : tot + G.wrong * 0.5;
  return den ? Math.min(100, Math.round((100 * G.hits) / den)) : 0;
}
/** Plain-data copy of the run that just ended, for the AI coach (see src/coach/report.js). */
export function snapshotRun(acc) {
  const s = G.song,
    on = new Map(),
    open = new Map();
  for (const e of G.rec) {
    if (e.on) {
      const o = { t: e.t, m: e.m, off: null, v: e.v };
      if (!on.has(e.t)) on.set(e.t, o);
      open.set(e.m, o);
    } else if (open.has(e.m)) {
      open.get(e.m).off = e.t;
      open.delete(e.m);
    }
  }
  const bps = bpsNow(),
    src = Object.entries(G.srcs).sort((a, b) => b[1] - a[1])[0];
  return {
    at: Date.now(),
    songId: s.id,
    title: s.title,
    bpm: s.bpm,
    beatsPerBar: s.beatsPerBar,
    pieceNotes: (s.gen ? G.genCache || [] : s.notes).map(n => ({
      t: n.t,
      d: n.d,
      m: n.m,
      h: n.h || (n.m < 60 ? 'L' : 'R'),
    })),
    mode: effMode(),
    speed: settings.speed,
    hand: settings.hand,
    hint: settings.hint,
    bps,
    loop: G.loop ? [G.loop.a, G.loop.b] : null,
    bars: G.bars,
    acc: acc == null ? scoreNow() : acc,
    hits: G.hits,
    wrong: G.wrong,
    missed: G.missed,
    best: G.best,
    timing: { ...G.timing },
    barErr: [...G.barErr.entries()],
    input: src ? src[0] : null,
    wrongs: G.wrongs.slice(),
    waits: G.waits.slice(),
    missList: G.missList.slice(),
    notes: G.notes
      .filter(n => n.req)
      .map(n => {
        const o = n.hitAt != null ? on.get(n.hitAt) : null;
        return {
          t: n.t,
          d: n.d,
          m: n.m,
          h: n.h,
          st: n.st,
          dt: n.dt == null ? null : n.dt,
          held: o && o.off != null ? Math.round(((o.off - o.t) / 1000) * 1000) / 1000 : null,
        };
      }),
  };
}
export function tempoTrainer(acc) {
  if (!settings.autoSpeed || acc < 90 || settings.speed >= 1 - 1e-6) return '';
  settings.speed = Math.min(1, Math.round((settings.speed + 0.05) * 100) / 100);
  save();
  syncUI();
  return `Tempo trainer: now ${Math.round(settings.speed * 100)}% speed`;
}
export function loopPass() {
  const acc = scoreNow();
  G.loopPass++;
  G.take = G.rec.slice();
  G.lastRun = snapshotRun(acc);
  markDay();
  const sp = tempoTrainer(acc);
  toast(`🔁 Pass ${G.loopPass}: ${acc}%` + (sp ? ' · ' + sp : ''), 2400);
  checkBadges({ loops: G.loopPass });
  resetRun();
  G.started = true;
  save();
}
export function setLoop(a, b, go = true) {
  if (b < a) [a, b] = [b, a];
  G.loop = { a, b };
  G.loopPass = 0;
  closeSheets();
  prepare(false);
  if (!G.steps.length) {
    G.loop = null;
    prepare(false);
    toast('No notes to play in those bars.');
  }
  syncUI();
  if (go && G.loop) start();
  else showStartMsg();
}
export function clearLoop() {
  G.loop = null;
  G.loopPass = 0;
  closeSheets();
  prepare(false);
  syncUI();
  showStartMsg();
}
export function finish() {
  G.playing = false;
  G.finished = true;
  keepAwake(false);
  Mic.keepStop();
  G.take = G.rec.slice();
  const s = G.song,
    mode = effMode(),
    acc = scoreNow(),
    stars = acc >= 95 ? 3 : acc >= 80 ? 2 : acc >= 60 ? 1 : 0;
  const p = state.progress[s.id] || { best: 0, stars: 0, plays: 0 },
    isBest = p.plays > 0 && acc > p.best;
  p.plays++;
  p.best = Math.max(p.best, acc);
  p.stars = Math.max(p.stars, stars);
  p.last = Date.now();
  state.progress[s.id] = p;
  G.lastRun = snapshotRun(acc);
  recordRun(state, s.id, {
    ts: G.lastRun.at,
    d: today(),
    acc,
    mode,
    speed: settings.speed,
    hand: settings.hand,
    loop: G.lastRun.loop,
    wrong: G.wrong,
    missed: G.missed,
  });
  markDay();
  persistStorage(true);
  const notes = [];
  if (isBest) notes.push('New personal best!');
  if (s.gen && s.gen.type === 'sight') {
    const L = state.adaptive.sight || 1;
    if (acc >= 90 && L < 5) {
      state.adaptive.sight = L + 1;
      notes.push(`Level up! Sight-reading level ${L + 1}.`);
    } else if (acc < 60 && L > 1) {
      state.adaptive.sight = L - 1;
      notes.push(`Back to level ${L - 1} for now.`);
    }
  }
  const sp = tempoTrainer(acc);
  if (sp) notes.push(sp);
  if (!isBest && !sp) {
    if (stars < 2 && mode === 'play') notes.push('Tip: try "Wait for me" mode or a slower speed.');
    else if (stars === 3 && mode === 'wait' && !s.drill) notes.push('Ready for "Keep tempo" mode?');
  }
  save();
  $('#rTitle').textContent =
    stars === 3 ? 'Perfect! 🎉' : stars === 2 ? 'Great job!' : stars === 1 ? 'Nice!' : 'Keep going!';
  $('#rStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('#rAcc').textContent = acc + '%';
  $('#rHits').textContent = G.hits;
  $('#rWrong').textContent = G.wrong + (G.missed ? ` +${G.missed}` : '');
  $('#rStreak').textContent = G.best;
  const T = G.timing;
  if (mode === 'play' && T.n) {
    const avg = Math.round((T.sum / T.n) * 1000);
    $('#rTiming').textContent =
      `Timing: ${Math.round((100 * T.perfect) / T.n)}% perfect · ${T.early} early · ${T.late} late · on average ${Math.abs(avg)} ms ${avg >= 0 ? 'late' : 'early'}${G.missed ? ` · ${G.missed} missed` : ''}`;
  } else $('#rTiming').textContent = '';
  const heat = $('#rHeat');
  heat.innerHTML = '';
  let worst = -1,
    wc = 0;
  const showHeat = !s.gen && G.bars > 1 && G.bars <= 80;
  if (showHeat)
    for (let b = 0; b < G.bars; b++) {
      const c = G.barErr.get(b) || 0;
      if (c > wc) {
        wc = c;
        worst = b;
      }
      const i = document.createElement('i');
      i.style.background = c === 0 ? '#2f6b4a' : c === 1 ? '#b08a2e' : '#c0392b';
      i.title = `Bar ${b + 1}: ${c} mistake${c === 1 ? '' : 's'}`;
      heat.appendChild(i);
    }
  $('#rTrouble').hidden = !showHeat;
  const rl = $('#rLoop');
  if (showHeat && worst >= 0) {
    const a = worst + 1,
      b = Math.min(G.bars, worst + 2);
    rl.textContent = a === b ? `🔁 Practise bar ${a}` : `🔁 Practise bars ${a}–${b}`;
    rl.hidden = false;
    rl.onclick = () => setLoop(a, b, true);
  } else rl.hidden = true;
  $('#rNote').textContent = notes.join(' ');
  $('#rTake').hidden = $('#rMidi').hidden = !(G.take && G.take.length);
  const ci = COURSE.indexOf(s.id);
  $('#rNext').textContent = ci >= 0 ? 'Next in course ›' : 'Next ›';
  openSheet('sRes');
  armChoices([$('#rRetry'), $('#rNext'), $('#rLoop')], 'sheet');
  checkBadges({
    acc,
    stars,
    mode,
    twoHands: settings.hand === 'both' && s.notes.some(n => n.h === 'L') && s.notes.some(n => n.h === 'R'),
    reading: !!(s.drill && !isEar()),
    ear: isEar(),
  });
  syncUI();
}
