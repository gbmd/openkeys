// Persistent app state (localStorage): settings, progress, stats, calibration.
export const STORE = 'openkeys.v1';
export const DEF = {
  mode: 'wait',
  speed: 1,
  labels: 'letters',
  view: 'both',
  hint: 'always',
  metronome: false,
  sound: true,
  piano: 'real',
  micSens: 0.6,
  octTol: true,
  hand: 'both',
  lastSong: 'l1',
  seenHelp: false,
  micOn: false,
  midi: false,
  dailyGoal: 10,
  autoSpeed: false,
  keyChoices: true,
  latAuto: true,
  aiKey: '',
  aiModel: 'openai/gpt-4o-mini',
};
export function freshState() {
  return {
    v: 1,
    settings: { ...DEF },
    progress: {},
    custom: [],
    stats: { practiceSec: 0, days: [], daily: {}, goalDay: '' },
    badges: {},
    adaptive: { sight: 1 },
    lat: {},
    piano: { done: false, tune: 0 },
    history: {},
  };
}
export function loadState() {
  const f = freshState();
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.v === 1) {
      const st = {
        v: 1,
        settings: { ...f.settings, ...s.settings },
        progress: s.progress || {},
        custom: Array.isArray(s.custom) ? s.custom : [],
        stats: { ...f.stats, ...(s.stats || {}) },
        badges: s.badges || {},
        adaptive: { ...f.adaptive, ...(s.adaptive || {}) },
        lat: s.lat || {},
        piano: { ...f.piano, ...(s.piano || {}) },
        history: s.history && typeof s.history === 'object' && !Array.isArray(s.history) ? s.history : {},
      };
      if (s.settings && s.settings.showStaff === false && !s.settings.view) st.settings.view = 'falling';
      delete st.settings.showStaff;
      return st;
    }
  } catch (e) {}
  return f;
}
export const state = loadState();
export const settings = state.settings;
export let saveTimer = 0;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch (e) {}
  }, 250);
}
export function today() {
  return new Date().toLocaleDateString('sv');
}
export function dayKeyAgo(i) {
  const d = new Date();
  d.setDate(d.getDate() - i);
  return d.toLocaleDateString('sv');
}
