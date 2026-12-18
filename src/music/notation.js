// The text song format ("C4 D4 E4:2 | RH:/LH:"): parser and serializer.
import { meterOf, parseMeter } from './meter.js';
import { FL, SH, parseDur, parseNoteName } from './notes.js';

export function parseNotation(text) {
  const meta = {},
    notes = [],
    errors = [],
    cur = { RH: 0, LH: 0 };
  let voice = 'RH';
  for (const raw of String(text).split(/\r?\n/)) {
    let line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    const h = /^(title|bpm|tempo|beats|meter)\s*[:=]\s*(.+)$/i.exec(line);
    if (h) {
      const k = h[1].toLowerCase(),
        v = h[2].trim();
      if (k === 'title') meta.title = v;
      else if (k === 'bpm' || k === 'tempo') meta.bpm = parseFloat(v);
      else {
        // "beats: 3" (quarter notes per bar) or "meter: 6/8"
        const m = parseMeter(v);
        if (m) meta.meter = `${m.n}/${m.d}`;
        meta.beatsPerBar = m ? m.beats : parseFloat(v);
      }
      continue;
    }
    // "R:2" at the start of a line is a rest, "R: C4" the right hand
    const vm = /^(RH|LH|R|L)\s*:\s*(?![\s\d])/i.exec(line);
    if (vm) {
      voice = vm[1].toUpperCase().startsWith('L') ? 'LH' : 'RH';
      line = line.slice(vm[0].length);
    }
    for (let tok of line.split(/\s+/)) {
      tok = tok.replace(/\|/g, '');
      if (!tok) continue;
      const ci = tok.indexOf(':');
      let body = tok,
        d = 1;
      if (ci >= 0) {
        body = tok.slice(0, ci);
        d = parseDur(tok.slice(ci + 1));
        if (!(d > 0)) {
          errors.push(tok);
          continue;
        }
      }
      if (/^(r|R|-|_)$/.test(body)) {
        cur[voice] += d;
        continue;
      }
      const chord = [];
      let ok = true;
      for (const part of body.split('+')) {
        const [nn, ff] = part.split('@');
        const p = parseNoteName(nn);
        if (!p || (ff !== undefined && !/^[1-5]$/.test(ff))) {
          ok = false;
          break;
        }
        chord.push({ m: p.m, fl: p.fl, f: ff ? +ff : undefined });
      }
      if (!ok || !chord.length) {
        errors.push(tok);
        continue;
      }
      for (const c of chord) {
        const n = { t: cur[voice], d, m: c.m, h: voice === 'LH' ? 'L' : 'R' };
        if (c.f) n.f = c.f;
        if (c.fl) n.fl = true;
        notes.push(n);
      }
      cur[voice] += d;
    }
  }
  notes.sort((a, b) => a.t - b.t || a.m - b.m);
  return { meta, notes, errors };
}
export function fmtDur(d) {
  d = Math.round(d * 48) / 48;
  if (Math.abs(d - Math.round(d)) < 1e-6) return String(Math.round(d));
  for (const den of [2, 4, 3, 8, 6, 16, 12, 24, 48]) {
    const num = d * den;
    if (Math.abs(num - Math.round(num)) < 1e-6) return Math.round(num) + '/' + den;
  }
  return d.toFixed(3);
}
export function meterText(song) {
  const { n, d } = meterOf(song);
  return `${n}/${d}`;
}
export function noteTok(n) {
  return (n.fl ? FL : SH)[n.m % 12] + (Math.floor(n.m / 12) - 1) + (n.f ? '@' + n.f : '');
}
export function toNotation(song, bodyOnly) {
  const out = bodyOnly ? [] : [`title: ${song.title}`, `bpm: ${song.bpm}`, `meter: ${meterText(song)}`];
  const bar = song.beatsPerBar || 4;
  const hands = ['R', 'L'].filter(h => song.notes.some(n => (n.h || 'R') === h));
  for (const h of hands) {
    const ns = song.notes.filter(n => (n.h || 'R') === h).sort((a, b) => a.t - b.t || a.m - b.m);
    const groups = [];
    for (const n of ns) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g.t - n.t) < 1e-3) g.ns.push(n);
      else groups.push({ t: n.t, ns: [n] });
    }
    const bars = [[]];
    let cur = 0,
      nextBar = bar;
    const push = tok => {
      bars[bars.length - 1].push(tok);
      while (cur >= nextBar - 1e-6) {
        bars.push([]);
        nextBar += bar;
      }
    };
    groups.forEach((g, i) => {
      if (g.t > cur + 1e-3) {
        const r = g.t - cur;
        cur = g.t;
        push('R' + (Math.abs(r - 1) < 1e-6 ? '' : ':' + fmtDur(r)));
      }
      const nextT = i + 1 < groups.length ? groups[i + 1].t : Infinity;
      const d = Math.max(1 / 48, Math.min(Math.max(...g.ns.map(n => n.d)), nextT - g.t));
      cur = g.t + d;
      const body = g.ns.map(noteTok).join('+');
      push(Math.abs(d - 1) < 1e-6 ? body : body + ':' + fmtDur(d));
    });
    const lines = [];
    const full = bars.filter(b => b.length);
    for (let i = 0; i < full.length; i += 4)
      lines.push(
        full
          .slice(i, i + 4)
          .map(b => b.join(' '))
          .join(' | '),
      );
    lines.forEach((l, i) =>
      out.push((i === 0 && (hands.length > 1 || h === 'L') ? (h === 'R' ? 'RH: ' : 'LH: ') : '') + l),
    );
  }
  return out.join('\n');
}
export function stripHeader(txt) {
  return String(txt)
    .split(/\r?\n/)
    .filter(l => !/^\s*(title|bpm|tempo|beats|meter)\s*[:=]/i.test(l))
    .join('\n')
    .trim();
}
