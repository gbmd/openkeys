// Song lookup, custom songs, streaks, course progress and badges.
import { BADGES, COURSE } from '../content/course.js';
import { BUILTIN, makeSong } from '../content/songs.js';
import { loadSong } from '../engine/engine.js';
import { parseMeter } from '../music/meter.js';
import { dayKeyAgo, save, state, today } from './store.js';
import { toast } from '../ui/core.js';
import { clamp } from '../util.js';

export function customSong(c) {
  return makeSong({ ...c, cat: 'My songs', custom: true, notes: undefined });
}
export function allSongs() {
  return [...BUILTIN, ...state.custom.map(customSong)];
}
export function findSong(id) {
  return (
    BUILTIN.find(s => s.id === id) ||
    (state.custom.find(c => c.id === id) && customSong(state.custom.find(c => c.id === id)))
  );
}
export function addCustom(o, load = true) {
  const c = {
    id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4),
    title: o.title || 'My song',
    bpm: clamp(Math.round(+o.bpm || 90), 20, 300),
    beatsPerBar: +o.beatsPerBar || 4,
    ...(parseMeter(o.meter) ? { meter: o.meter } : {}),
    src: o.src,
  };
  state.custom.push(c);
  save();
  checkBadges({});
  if (load) loadSong(customSong(c));
  return c.id;
}
export function markDay() {
  const k = today();
  if (!state.stats.days.includes(k)) {
    state.stats.days.push(k);
    state.stats.days = state.stats.days.slice(-500);
  }
}
export function dayStreak() {
  const set = new Set(state.stats.days);
  let i = set.has(today()) ? 0 : 1,
    n = 0;
  while (set.has(dayKeyAgo(i))) {
    n++;
    i++;
  }
  return n;
}
export function starsOf(id) {
  return (state.progress[id] && state.progress[id].stars) || 0;
}
export function courseNext() {
  return COURSE.find(id => !starsOf(id));
}
export function checkBadges(c) {
  const B = state.badges,
    got = [];
  const give = id => {
    if (!B[id]) {
      B[id] = Date.now();
      got.push(id);
    }
  };
  if (c.acc != null) give('first');
  if (c.stars === 3) give('three');
  if (c.twoHands && c.stars >= 2) give('hands');
  if (c.mode === 'play' && c.acc >= 90) give('tempo');
  if (c.reading && c.acc >= 90) give('reader');
  if (c.ear && c.acc >= 80) give('ear');
  if (state.adaptive.sight >= 4) give('sight');
  if (c.loops >= 5) give('loop');
  const st = dayStreak();
  if (st >= 3) give('streak3');
  if (st >= 7) give('streak7');
  if (state.stats.goalDay) give('goal');
  if (state.stats.practiceSec >= 3600) give('hour');
  if (Object.values(state.progress).filter(p => p.stars > 0).length >= 10) give('ten');
  if (state.custom.length) give('composer');
  if (COURSE.every(id => starsOf(id) > 0)) give('course');
  if (got.length) {
    save();
    setTimeout(
      () =>
        toast(
          '🏅 New badge: ' +
            got
              .map(id => {
                const b = BADGES.find(x => x[0] === id);
                return b[1] + ' ' + b[2];
              })
              .join(', '),
          3500,
        ),
      900,
    );
  }
}
