// On-screen keyboard (pointer) and computer keyboard input.
import { Mic } from '../audio/mic.js';
import { G, noteOff, noteOn, pause, togglePlay } from '../engine/engine.js';
import { nm } from '../music/notes.js';
import { KB, LAY, cv } from '../render/canvas.js';
import { persistStorage } from '../state/persist.js';
import { settings } from '../state/store.js';
import { closeSheets, toast } from '../ui/core.js';
import { clamp } from '../util.js';

export function keyAt(x, y) {
  if (!KB || y < LAY.kbTop) return null;
  if (y < LAY.kbTop + LAY.kbH * 0.62)
    for (let m = G.kbLo; m <= G.kbHi; m++) {
      const g = KB.geo[m];
      if (g && g.black && x >= g.x && x < g.x + g.w) return m;
    }
  const i = Math.floor(x / KB.ww);
  return KB.whites[clamp(i, 0, KB.whites.length - 1)];
}
export const ptrs = new Map();
cv.addEventListener('pointerdown', e => {
  const r = cv.getBoundingClientRect(),
    m = keyAt(e.clientX - r.left, e.clientY - r.top);
  if (m == null) return;
  e.preventDefault();
  try {
    cv.setPointerCapture(e.pointerId);
  } catch (_) {}
  ptrs.set(e.pointerId, m);
  noteOn(m, 'touch');
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const r = cv.getBoundingClientRect(),
    m = keyAt(e.clientX - r.left, e.clientY - r.top),
    old = ptrs.get(e.pointerId);
  if (m != null && m !== old) {
    noteOff(old, 'touch');
    ptrs.set(e.pointerId, m);
    noteOn(m, 'touch');
  }
});
export function ptrUp(e) {
  if (!ptrs.has(e.pointerId)) return;
  noteOff(ptrs.get(e.pointerId), 'touch');
  ptrs.delete(e.pointerId);
}
cv.addEventListener('pointerup', ptrUp);
cv.addEventListener('pointercancel', ptrUp);
export const KEYS = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
};
export const heldKeys = new Map();
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea,select')) return;
  if (e.key === 'Escape') {
    closeSheets();
    return;
  }
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePlay();
    return;
  }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    G.kbBase = clamp(G.kbBase + (e.code === 'ArrowLeft' ? -12 : 12), 24, 96);
    toast('Computer keys: A = ' + nm(G.kbBase), 1200);
    return;
  }
  const k = KEYS[e.code];
  if (k === undefined) return;
  e.preventDefault();
  const m = G.kbBase + k;
  heldKeys.set(e.code, m);
  noteOn(m, 'key');
});
addEventListener('keyup', e => {
  const m = heldKeys.get(e.code);
  if (m !== undefined) {
    heldKeys.delete(e.code);
    noteOff(m, 'key');
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.playing) pause();
});
document.addEventListener(
  'pointerdown',
  () => {
    persistStorage(true);
    if (settings.micOn && !Mic.on && !Mic.starting) {
      Mic.starting = true;
      Mic.start().finally(() => (Mic.starting = false));
    }
  },
  { once: true },
);
