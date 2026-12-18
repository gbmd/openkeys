// MusicXML (.musicxml/.xml) and compressed .mxl reader -> song notes.
import { parseMeter } from '../music/meter.js';

export function parseMusicXML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.getElementsByTagName('part').length)
    throw new Error('not a MusicXML score');
  const q = (el, tag) => el.getElementsByTagName(tag)[0];
  const txt = (el, tag) => {
    const e = q(el, tag);
    return e ? e.textContent.trim() : null;
  };
  const title = txt(doc, 'work-title') || txt(doc, 'movement-title');
  let bpm = null;
  const snd = [...doc.getElementsByTagName('sound')].find(s => s.getAttribute('tempo'));
  if (snd) bpm = parseFloat(snd.getAttribute('tempo'));
  if (!bpm && txt(doc, 'per-minute')) bpm = parseFloat(txt(doc, 'per-minute'));
  const meter = parseMeter(`${txt(doc, 'beats')}/${txt(doc, 'beat-type')}`) || parseMeter('4/4');
  let firstBar = 0; // length of the first measure: shorter than a bar when the piece starts with an upbeat
  const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const notes = [],
    parts = [...doc.getElementsByTagName('part')];
  let anyStaff = false;
  parts.forEach((part, pi) => {
    let div = 1,
      time = 0,
      lastStart = 0;
    [...part.getElementsByTagName('measure')].forEach((meas, mi) => {
      for (const el of meas.children) {
        const tag = el.tagName;
        if (tag === 'attributes') {
          const d = txt(el, 'divisions');
          if (d) div = parseFloat(d) || 1;
        } else if (tag === 'backup') time -= parseFloat(txt(el, 'duration') || 0) / div;
        else if (tag === 'forward') {
          time += parseFloat(txt(el, 'duration') || 0) / div;
          if (mi === 0) firstBar = Math.max(firstBar, time);
        } else if (tag === 'note') {
          if (q(el, 'grace') || q(el, 'cue')) continue;
          const chord = !!q(el, 'chord'),
            dur = parseFloat(txt(el, 'duration') || 0) / div;
          const start = chord ? lastStart : time;
          if (!chord) {
            lastStart = time;
            time += dur;
            if (mi === 0) firstBar = Math.max(firstBar, time);
          }
          if (q(el, 'rest')) continue;
          const p = q(el, 'pitch');
          if (!p) continue;
          const alter = Math.round(parseFloat(txt(p, 'alter') || 0));
          const m = (parseInt(txt(p, 'octave'), 10) + 1) * 12 + STEP[txt(p, 'step')] + alter;
          const staff = txt(el, 'staff');
          if (staff) anyStaff = true;
          const ties = [...el.getElementsByTagName('tie')].map(t => t.getAttribute('type'));
          if (ties.includes('stop')) {
            const prev = [...notes].reverse().find(n => n.m === m && Math.abs(n.t + n.d - start) < 1e-3);
            if (prev) {
              prev.d += dur;
              continue;
            }
          }
          const n = { t: start, d: dur, m, h: staff === '2' || (!staff && pi > 0) ? 'L' : 'R', pi, staff };
          if (alter < 0) n.fl = true;
          const fg = txt(el, 'fingering');
          if (fg && /^[1-5]$/.test(fg)) n.f = +fg;
          if (m >= 21 && m <= 108 && dur > 0) notes.push(n);
        }
      }
    });
  });
  if (!notes.length) throw new Error('no notes found');
  if (!anyStaff && parts.length === 1) notes.forEach(n => (n.h = n.m >= 60 ? 'R' : 'L'));
  const seen = new Set(),
    out = [];
  for (const n of notes) {
    n.t = Math.round(n.t * 24) / 24;
    n.d = Math.max(1 / 24, Math.round(n.d * 24) / 24);
    const k = n.t + ':' + n.m;
    if (seen.has(k)) continue;
    seen.add(k);
    delete n.pi;
    delete n.staff;
    out.push(n);
  }
  const t0 = Math.min(...out.map(n => n.t));
  if (t0 < 0) out.forEach(n => (n.t -= t0));
  if (firstBar > 0 && firstBar < meter.beats - 1e-6)
    out.forEach(n => (n.t = Math.round((n.t + meter.beats - firstBar) * 24) / 24));
  out.sort((a, b) => a.t - b.t || a.m - b.m);
  return {
    title,
    bpm: bpm ? Math.round(bpm) : 90,
    beatsPerBar: meter.beats,
    meter: `${meter.n}/${meter.d}`,
    notes: out,
  };
}
export async function unzipScore(buf) {
  const dv = new DataView(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      e = i;
      break;
    }
  if (e < 0) throw new Error('not a zip / .mxl file');
  const cnt = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const files = {};
  for (let k = 0; k < cnt; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true),
      csize = dv.getUint32(p + 20, true),
      nlen = dv.getUint16(p + 28, true),
      xlen = dv.getUint16(p + 30, true),
      clen = dv.getUint16(p + 32, true),
      off = dv.getUint32(p + 42, true);
    files[new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen))] = { method, csize, off };
    p += 46 + nlen + xlen + clen;
  }
  const read = async name => {
    const f = files[name],
      n = dv.getUint16(f.off + 26, true),
      x = dv.getUint16(f.off + 28, true),
      data = new Uint8Array(buf, f.off + 30 + n + x, f.csize);
    if (f.method === 0) return new TextDecoder().decode(data);
    if (f.method !== 8 || typeof DecompressionStream === 'undefined')
      throw new Error('this browser cannot unzip .mxl, export uncompressed .musicxml instead');
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
  let root = null;
  if (files['META-INF/container.xml']) {
    const m = /full-path="([^"]+)"/.exec(await read('META-INF/container.xml'));
    if (m) root = m[1];
  }
  if (!root || !files[root])
    root = Object.keys(files).find(n => /\.(xml|musicxml)$/i.test(n) && !n.startsWith('META-INF'));
  if (!root) throw new Error('no score found inside the .mxl');
  return read(root);
}
