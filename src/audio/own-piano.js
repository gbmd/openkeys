// The user's own piano sound recorded during setup: loading, trimming, WAV export.
import { AC, loadSamples, sampStat } from './sound.js';
import { IDB } from '../state/idb.js';
import { clamp } from '../util.js';

export const MINE = { buf: new Map(), loaded: false };
export async function loadMine() {
  if (MINE.loaded || !AC) return;
  MINE.loaded = true;
  try {
    const v = await IDB.get('pianoSamples');
    if (v)
      for (const [k, d] of Object.entries(v.notes)) {
        const b = AC.createBuffer(1, d.length, v.sr),
          ch = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) ch[i] = d[i] / 32768;
        MINE.buf.set(+k, b);
      }
  } catch (e) {}
  sampStat();
  if (!MINE.buf.size) loadSamples();
}
export function wavBlob(chunks, sr) {
  const n = chunks.reduce((a, c) => a + c.length, 0),
    buf = new ArrayBuffer(44 + n * 2),
    v = new DataView(buf);
  const w = (o, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) {
    new Int16Array(buf, o, c.length).set(c);
    o += c.length * 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}
export function trimSample(a) {
  if (!a) return null;
  const sr = AC.sampleRate,
    hop = 256,
    r = [];
  let mx = 0;
  for (let i = 0; i + hop <= a.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += a[j] * a[j];
    const v = Math.sqrt(s / hop);
    r.push(v);
    if (v > mx) mx = v;
  }
  if (mx < 1e-4) return null;
  const on = r.findIndex(v => v > 0.3 * mx),
    st = Math.max(0, on * hop - Math.round(0.008 * sr)),
    len = Math.min(a.length - st, Math.round(1.8 * sr));
  let pk = 0;
  for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(a[st + i]));
  const g = 0.9 / Math.max(pk, 1e-4),
    fade = Math.round(0.15 * sr),
    out = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    let v = a[st + i] * g;
    if (i > len - fade) v *= (len - i) / fade;
    out[i] = Math.round(clamp(v, -1, 1) * 32767);
  }
  return out;
}
