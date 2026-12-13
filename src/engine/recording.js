// Recording the player's take, playback and MIDI export.
import { G } from './engine.js';
import { toast } from '../ui/core.js';
import { downloadBlob, fileName } from '../ui/files.js';
import { clamp } from '../util.js';

export function takeNotes() {
  const r = G.take;
  if (!r || !r.length) return [];
  const t0 = r.find(e => e.on).t,
    out = [],
    open = {};
  for (const e of r) {
    if (e.on) {
      const n = { m: e.m, t: (e.t - t0) / 1000, d: null, v: e.v || 0.8 };
      out.push(n);
      open[e.m] = n;
    } else if (open[e.m] && open[e.m].d === null) open[e.m].d = (e.t - t0) / 1000 - open[e.m].t;
  }
  out.forEach((n, i) => {
    if (n.d === null) {
      const nx = out.slice(i + 1).find(x => x.t > n.t + 0.01);
      n.d = Math.min(0.6, nx ? nx.t - n.t : 0.6);
    }
    n.d = Math.max(0.08, n.d);
  });
  return out;
}
export function takeMidi() {
  const ns = takeNotes();
  if (!ns.length) return toast('Nothing recorded yet.');
  const ev = [];
  for (const n of ns) {
    ev.push(
      [Math.round(n.t * 960), 0x90, n.m, Math.round(clamp(n.v, 0.05, 1) * 127)],
      [Math.round((n.t + n.d) * 960), 0x80, n.m, 0],
    );
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const by = [];
  const vlq = n => {
    const b = [n & 0x7f];
    while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
    by.push(...b);
  };
  vlq(0);
  by.push(0xff, 0x51, 3, 0x07, 0xa1, 0x20);
  let last = 0;
  for (const e of ev) {
    vlq(e[0] - last);
    last = e[0];
    by.push(e[1], e[2], e[3]);
  }
  vlq(0);
  by.push(0xff, 0x2f, 0);
  const L = by.length,
    head = [
      0x4d,
      0x54,
      0x68,
      0x64,
      0,
      0,
      0,
      6,
      0,
      0,
      0,
      1,
      0x01,
      0xe0,
      0x4d,
      0x54,
      0x72,
      0x6b,
      (L >>> 24) & 255,
      (L >>> 16) & 255,
      (L >>> 8) & 255,
      L & 255,
    ];
  downloadBlob(
    fileName(G.song.title) + ' - my take.mid',
    new Blob([new Uint8Array([...head, ...by])], { type: 'audio/midi' }),
  );
}
