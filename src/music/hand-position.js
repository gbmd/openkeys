// Suggested starting hand positions (pure: no DOM, no settings; callers pass what they need).
import { diaOf, whiteMidi } from '../content/songs.js';

// Keys under fingers 1..5 for a hand whose thumb (R) or pinky (L) sits on white-key step `anchor`.
function fingerKeys(hand, anchor) {
  const out = [];
  for (let f = 1; f <= 5; f++)
    out.push({ f, m: whiteMidi(hand === 'R' ? anchor + f - 1 : anchor + (5 - f)) });
  return out;
}

/**
 * Suggested start position per hand.
 * notes: [{m, h, f?, t}] (h 'R' | 'L' | other); opts.hand: 'both' | 'R' | 'L'.
 * Returns { R?: {hand, anchor, base, fingers:[{f,m}], lo, hi, fingered}, L?: ... }
 * `base` is the thumb key (R) or pinky key (L); `lo`/`hi` span the five keys.
 */
export function handPositions(notes, opts = {}) {
  const want = opts.hand || 'both';
  const res = {};
  const sorted = [...(notes || [])].sort((a, b) => a.t - b.t || a.m - b.m);
  for (const h of ['R', 'L']) {
    if (want !== 'both' && want !== h) continue;
    const ns = sorted.filter(n => n.h === h);
    if (!ns.length) continue;
    let anchor,
      fingered = false;
    const nf = ns.find(n => n.f >= 1 && n.f <= 5);
    if (nf) {
      fingered = true;
      anchor = diaOf(nf.m) - (h === 'R' ? nf.f - 1 : 5 - nf.f);
    } else {
      // Take the opening notes while they still fit under five fingers.
      let lo = Infinity,
        hi = -Infinity;
      for (const n of ns) {
        const d = diaOf(n.m);
        if (Math.max(hi, d) - Math.min(lo, d) > 4) break;
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
      anchor = lo; // RH thumb / LH pinky on the lowest key
    }
    const fingers = fingerKeys(h, anchor);
    res[h] = {
      hand: h,
      anchor,
      base: h === 'R' ? fingers[0].m : fingers[4].m,
      fingers,
      lo: Math.min(...fingers.map(x => x.m)),
      hi: Math.max(...fingers.map(x => x.m)),
      fingered,
    };
  }
  return res;
}

// Positions for a song, or {} for generated drills / sheet-only songs.
export function songHandPositions(song, notes, hand) {
  if (!song || song.gen || song.drill || song.sheet) return {};
  return handPositions(notes, { hand });
}

// One short friendly line. nm(m) names a MIDI note (so the note-name setting is respected).
export function describeHandPositions(pos, nm) {
  const parts = [];
  const nameOf = m => (m === 60 ? `middle C (${nm(60)})` : nm(m));
  if (pos.R) {
    const t = pos.R.fingers[0].m,
      top = pos.R.fingers[4].m;
    parts.push(`Right hand: thumb on ${nameOf(t)}, one finger per key up to ${nm(top)}.`);
  }
  if (pos.L)
    parts.push(
      `Left hand: pinky on ${nameOf(pos.L.fingers[4].m)}, one finger per key up to ${nm(pos.L.fingers[0].m)}.`,
    );
  return parts.join(' ');
}
