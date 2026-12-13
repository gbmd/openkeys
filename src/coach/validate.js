// Checks the coach's answer against what the app can really do. Anything invalid is dropped silently,
// text is clamped. Pure: the app passes in how to look songs up.
import { parseNotation, stripHeader } from '../music/notation.js';

export const LIMITS = { summary: 220, line: 120, title: 50, why: 160, how: 160, label: 50, closing: 120 };
export const MAX_FOCUS = 2;
export const MAX_STRENGTHS = 2;
export const MAX_ACTIONS = 3;
export const MAX_EX_NOTES = 64;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 1.5;

export function clampText(v, max) {
  if (typeof v !== 'string') return '';
  const s = Array.from(v, ch => {
    const c = ch.charCodeAt(0);
    return (c < 32 && c !== 10) || c === 127 ? ' ' : ch;
  })
    .join('')
    .replace(/[ \t]+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}
const isInt = x => Number.isInteger(x);
const speedOf = v => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  if (typeof n !== 'number' || !isFinite(n) || n < MIN_SPEED || n > MAX_SPEED) return null;
  return Math.round(n * 20) / 20;
};
const modeOf = v => (v === 'wait' || v === 'play' ? v : null);

/** Returns the cleaned exercise { title, bpm, src } or null. */
export function validExercise(a) {
  if (typeof a.notation !== 'string' || a.notation.length > 3000) return null;
  const src = stripHeader(a.notation);
  const p = parseNotation(src);
  if (p.errors.length || !p.notes.length || p.notes.length > MAX_EX_NOTES) return null;
  if (p.notes.some(n => n.m < 21 || n.m > 108)) return null;
  const bpm = Math.round(+a.bpm);
  return {
    title: clampText(a.title, LIMITS.title) || 'Coach exercise',
    bpm: isFinite(bpm) && bpm >= 30 && bpm <= 200 ? bpm : 60,
    src,
  };
}
/**
 * @param {object} raw   parsed model answer
 * @param {object} ctx   { hasSong(id)->bool, barsOf(id)->number|null, currentId: string|null }
 * @returns {{data: object|null, dropped: number}}  data is null when nothing usable came back
 */
export function validateCoach(raw, ctx) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { data: null, dropped: 0 };
  let dropped = 0;
  const arr = v => (Array.isArray(v) ? v : []);
  const out = {
    summary: clampText(raw.summary, LIMITS.summary),
    strengths: arr(raw.strengths)
      .map(s => clampText(s, LIMITS.line))
      .filter(Boolean)
      .slice(0, MAX_STRENGTHS),
    focus: arr(raw.focus)
      .filter(f => f && typeof f === 'object')
      .map(f => ({
        title: clampText(f.title, LIMITS.title),
        why: clampText(f.why, LIMITS.why),
        how: clampText(f.how, LIMITS.how),
      }))
      .filter(f => f.title)
      .slice(0, MAX_FOCUS),
    actions: [],
    encouragement: clampText(raw.encouragement, LIMITS.closing),
  };
  for (const a of arr(raw.actions)) {
    const ok = checkAction(a, ctx);
    if (ok) out.actions.push(ok);
    else dropped++;
  }
  if (out.actions.length > MAX_ACTIONS) {
    dropped += out.actions.length - MAX_ACTIONS;
    out.actions.length = MAX_ACTIONS;
  }
  if (!out.summary && !out.focus.length && !out.actions.length) return { data: null, dropped };
  return { data: out, dropped };
}
/** Validates one action (e.g. from a follow-up answer). Returns the cleaned action or null. */
export function validateAction(a, ctx) {
  return checkAction(a, ctx);
}
function checkAction(a, ctx) {
  if (!a || typeof a !== 'object') return null;
  const label = clampText(a.label, LIMITS.label);
  if (a.type === 'loop') {
    const id = typeof a.id === 'string' && a.id ? a.id : ctx.currentId;
    if (!id || !ctx.hasSong(id) || !Array.isArray(a.bars) || a.bars.length !== 2) return null;
    const total = ctx.barsOf(id);
    let [x, y] = a.bars.map(v => (typeof v === 'string' && /^\d+$/.test(v) ? +v : v));
    if (!isInt(x) || !isInt(y) || !total) return null;
    if (y < x) [x, y] = [y, x];
    if (x < 1 || y > total) return null;
    const o = { type: 'loop', id, bars: [x, y], label: label || `Loop bars ${x}–${y}` };
    if (a.speed != null) {
      const sp = speedOf(a.speed);
      if (sp == null) return null;
      o.speed = sp;
    }
    if (a.mode != null) {
      const m = modeOf(a.mode);
      if (!m) return null;
      o.mode = m;
    }
    return o;
  }
  if (a.type === 'song') {
    if (typeof a.id !== 'string' || !ctx.hasSong(a.id)) return null;
    return { type: 'song', id: a.id, label: label || 'Practise this piece' };
  }
  if (a.type === 'exercise') {
    const ex = validExercise(a);
    return ex ? { type: 'exercise', ...ex, label: label || `Practise: ${ex.title}` } : null;
  }
  if (a.type === 'settings') {
    const o = { type: 'settings' };
    if (a.speed != null) {
      const sp = speedOf(a.speed);
      if (sp == null) return null;
      o.speed = sp;
    }
    if (a.mode != null) {
      const m = modeOf(a.mode);
      if (!m) return null;
      o.mode = m;
    }
    if (o.speed == null && o.mode == null) return null;
    o.label =
      label ||
      [
        o.mode && (o.mode === 'wait' ? 'Wait for me' : 'Keep tempo'),
        o.speed && Math.round(o.speed * 100) + '% speed',
      ]
        .filter(Boolean)
        .join(' at ');
    return o;
  }
  return null;
}
