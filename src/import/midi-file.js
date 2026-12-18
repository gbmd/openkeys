// Standard MIDI File (.mid) reader -> song notes.
import { meterFromBeats, parseMeter } from '../music/meter.js';
import { clamp } from '../util.js';

export function parseMidi(buf) {
  const dv = new DataView(buf);
  let p = 0;
  const str = n => {
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(p + i));
    p += n;
    return s;
  };
  const u8 = () => dv.getUint8(p++);
  const u16 = () => {
    const v = dv.getUint16(p);
    p += 2;
    return v;
  };
  const u32 = () => {
    const v = dv.getUint32(p);
    p += 4;
    return v;
  };
  const vlq = () => {
    let v = 0,
      b;
    do {
      b = u8();
      v = (v << 7) | (b & 0x7f);
    } while (b & 0x80);
    return v;
  };
  if (str(4) !== 'MThd') throw new Error('not a MIDI file');
  const hl = u32();
  u16();
  const ntr = u16();
  const div = u16();
  p = 8 + hl;
  const ppq = div & 0x8000 ? 480 : div;
  let tempo = null,
    meter = null;
  const tracks = [];
  for (let ti = 0; ti < ntr && p < dv.byteLength; ti++) {
    const id = str(4),
      len = u32(),
      end = p + len;
    if (id !== 'MTrk') {
      p = end;
      continue;
    }
    let tick = 0,
      run = 0;
    const open = {},
      notes = [];
    while (p < end) {
      tick += vlq();
      let st = dv.getUint8(p);
      if (st >= 0x80) p++;
      else st = run;
      if (st === 0xff) {
        const type = u8(),
          l = vlq();
        if (type === 0x51 && tempo === null)
          tempo = (dv.getUint8(p) << 16) | (dv.getUint8(p + 1) << 8) | dv.getUint8(p + 2);
        if (type === 0x58 && !meter) meter = parseMeter(`${dv.getUint8(p)}/${2 ** dv.getUint8(p + 1)}`);
        p += l;
        if (type === 0x2f) break;
        continue;
      }
      if (st === 0xf0 || st === 0xf7) {
        p += vlq();
        continue;
      }
      run = st;
      const hi = st & 0xf0,
        ch = st & 0x0f;
      const d1 = u8();
      const d2 = hi === 0xc0 || hi === 0xd0 ? 0 : u8();
      if (ch === 9) continue;
      const key = ch * 128 + d1;
      if (hi === 0x90 && d2 > 0) {
        (open[key] = open[key] || []).push(tick);
      } else if (hi === 0x80 || (hi === 0x90 && d2 === 0)) {
        const q = open[key];
        if (q && q.length) {
          const s = q.shift();
          notes.push({ t: s / ppq, d: Math.max(1 / ppq, (tick - s) / ppq), m: d1 });
        }
      }
    }
    p = end;
    if (notes.length) tracks.push(notes);
  }
  const all = [];
  const q = v => Math.round(v * 24) / 24;
  if (tracks.length >= 2) {
    const avg = tracks.map(t => t.reduce((a, n) => a + n.m, 0) / t.length);
    const top = avg.indexOf(Math.max(...avg));
    tracks.forEach((t, i) => t.forEach(n => all.push({ ...n, h: i === top ? 'R' : 'L' })));
  } else (tracks[0] || []).forEach(n => all.push({ ...n, h: n.m >= 60 ? 'R' : 'L' }));
  if (!all.length) throw new Error('no notes found');
  const seen = new Set(),
    notes = [];
  for (const n of all) {
    n.t = q(n.t);
    n.d = Math.max(1 / 24, q(n.d));
    n.m = clamp(n.m, 21, 108);
    const k = n.t + ':' + n.m;
    if (seen.has(k)) continue;
    seen.add(k);
    notes.push(n);
  }
  // cut empty bars at the start, but only whole ones: the bar lines have to stay where they are
  const beatsPerBar = meter ? meter.beats : 4;
  const t0 = Math.floor(Math.min(...notes.map(n => n.t)) / beatsPerBar + 1e-6) * beatsPerBar;
  notes.forEach(n => (n.t -= t0));
  notes.sort((a, b) => a.t - b.t || a.m - b.m);
  return {
    title: 'MIDI song',
    bpm: Math.round(tempo ? 60000000 / tempo : 120),
    beatsPerBar,
    meter: meter ? `${meter.n}/${meter.d}` : meterFromBeats(beatsPerBar),
    notes,
  };
}
