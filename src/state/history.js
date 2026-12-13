// Per-piece run history (what the AI coach sees as "how did the last runs go"). Pure helpers on a state object.
export const HIST_PER_PIECE = 8;
export const HIST_TOTAL = 200;

/** Keeps the newest HIST_PER_PIECE runs per piece and the newest HIST_TOTAL overall. */
export function trimHistory(state) {
  const h = state.history;
  for (const id of Object.keys(h)) {
    h[id] = h[id].filter(e => e && typeof e === 'object').slice(-HIST_PER_PIECE);
    if (!h[id].length) delete h[id];
  }
  let all = Object.entries(h).flatMap(([id, list]) => list.map(e => [id, e]));
  if (all.length > HIST_TOTAL) {
    all.sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0));
    for (const [id, e] of all.slice(0, all.length - HIST_TOTAL)) h[id] = h[id].filter(x => x !== e);
    for (const id of Object.keys(h)) if (!h[id].length) delete h[id];
  }
}
/** entry: { ts, d (YYYY-MM-DD), acc, mode, speed, hand, loop: [a,b]|null, wrong, missed } */
export function recordRun(state, songId, entry) {
  if (!state.history) state.history = {};
  (state.history[songId] = state.history[songId] || []).push(entry);
  trimHistory(state);
}
/** Merges a history object from a save file (union by timestamp). */
export function mergeHistory(state, other) {
  if (!state.history) state.history = {};
  if (!other || typeof other !== 'object') return;
  for (const [id, list] of Object.entries(other)) {
    if (!Array.isArray(list)) continue;
    const cur = (state.history[id] = state.history[id] || []);
    for (const e of list)
      if (e && typeof e === 'object' && typeof e.acc === 'number' && !cur.some(x => x.ts === e.ts))
        cur.push({
          ts: +e.ts || 0,
          d: String(e.d || ''),
          acc: e.acc,
          mode: e.mode === 'play' ? 'play' : 'wait',
          speed: +e.speed || 1,
          hand: e.hand || 'both',
          loop: Array.isArray(e.loop) ? e.loop : null,
          wrong: +e.wrong || 0,
          missed: +e.missed || 0,
        });
    cur.sort((a, b) => a.ts - b.ts);
  }
  trimHistory(state);
}
