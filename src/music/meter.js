// Time signatures and what has to be drawn so that every bar adds up: rests, ties, readable note lengths.
// Beats are quarter notes everywhere in the app, so a 6/8 bar is 3 beats long and a 3/8 bar 1.5.

const EPS = 1e-3;
/** Shortest rest that is drawn; smaller gaps are just the way someone played (MIDI files). */
const MIN_REST = 0.25;

/** "6/8" -> { n: 6, d: 8, beats: 3 }, or null when it is not a time signature. */
export function parseMeter(text) {
  const m = /^\s*(\d{1,2})\s*\/\s*(1|2|4|8|16)\s*$/.exec(String(text ?? ''));
  if (!m || +m[1] < 1) return null;
  const n = +m[1],
    d = +m[2],
    beats = (n * 4) / d;
  return beats > 16 ? null : { n, d, beats };
}
/** Time signature for a bar length in quarter notes: 3 -> "3/4", 1.5 -> "3/8". */
export function meterFromBeats(beats) {
  for (const d of [4, 8, 16]) {
    const n = (beats * d) / 4;
    if (Math.abs(n - Math.round(n)) < EPS) return `${Math.round(n)}/${d}`;
  }
  return `${Math.round(beats)}/4`;
}
/** Time signature of a song as { n, d, beats }. */
export function meterOf(song) {
  return parseMeter(song.meter) || parseMeter(meterFromBeats(song.beatsPerBar || 4)) || parseMeter('4/4');
}
/** Length of one metronome click: the lower number, or three eighths in 6/8, 9/8 and 12/8. */
export function pulseOf(song) {
  const { n, d } = meterOf(song);
  return d >= 8 && n > 3 && n % 3 === 0 ? 12 / d : 4 / d;
}

/** Written length of a note: evens out "0.96 beats" from MIDI files, leaves triplets alone. */
export function writtenLength(d) {
  if (Math.abs(d * 6 - Math.round(d * 6)) < EPS) return d;
  const q = Math.round(d * 4) / 4;
  return q > 0 && Math.abs(q - d) <= 0.1 ? q : d;
}
const SINGLE = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
/** A note as it is written: one or more tied parts { t, d }, none of which crosses a bar line. */
export function noteParts(t, len, beatsPerBar) {
  const out = [];
  let left = writtenLength(len);
  while (left > EPS) {
    const room = (Math.floor(t / beatsPerBar + EPS) + 1) * beatsPerBar - t;
    const over = left - room;
    const inBar = room < MIN_REST - EPS || over < MIN_REST - EPS ? left : room;
    left -= inBar;
    let rest = inBar;
    if (Math.abs(rest * 4 - Math.round(rest * 4)) > EPS) {
      out.push({ t, d: rest });
      t += rest;
      continue;
    }
    while (rest > EPS) {
      const d = SINGLE.find(v => v <= rest + EPS) || rest;
      out.push({ t, d });
      t += d;
      rest -= d;
    }
  }
  return out;
}
/**
 * Rests that fill the gaps between `from` and `to` for one hand.
 * Returns [{ t, d }], plus bar: true for a bar without any note (one rest in the middle of the bar).
 */
export function restsFor(notes, beatsPerBar, from, to) {
  const out = [];
  const fill = (a, b) => {
    while (b - a > EPS) {
      const k = Math.floor(a / beatsPerBar + EPS),
        start = k * beatsPerBar,
        end = Math.min(b, start + beatsPerBar);
      if (a - start < EPS && start + beatsPerBar - end < EPS)
        out.push({ t: start, d: beatsPerBar, bar: true });
      else {
        let p = Math.ceil((a - start) * 4 - EPS * 4) / 4;
        while (start + p < end - EPS) {
          const d = [2, 1, 0.5, 0.25].find(
            v => start + p + v <= end + EPS && Math.abs(p / v - Math.round(p / v)) < EPS,
          );
          if (!d) break;
          out.push({ t: start + p, d });
          p += d;
        }
      }
      a = end;
    }
  };
  let cur = from;
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    if (n.t - cur >= MIN_REST - EPS) fill(cur, n.t);
    cur = Math.max(cur, n.t + writtenLength(n.d));
  }
  if (to - cur >= MIN_REST - EPS) fill(cur, to);
  return out;
}
