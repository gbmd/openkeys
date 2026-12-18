// Canvas rendering: falling notes, keyboard, grand staff, feedback effects.
import { diaOf } from '../content/songs.js';
import { G, LATE, bpsNow, effMode, isEar, vBeat } from '../engine/engine.js';
import { songHandPositions } from '../music/hand-position.js';
import { meterOf, noteParts, restsFor } from '../music/meter.js';
import { isBlack, nm } from '../music/notes.js';
import { settings } from '../state/store.js';
import { TOUR } from '../ui/tour.js';
import { choiceKeys } from '../ui/key-choice.js';
import { $, clamp } from '../util.js';

export let VB = 0;
export const cv = $('#cv');
export const ctx = cv.getContext('2d');
export let W = 0;
export let H = 0;
export let DPR = 1;
export let LAY = { kbTop: 0, kbH: 0, staffH: 0 };
export let KB = null;
export function resize() {
  const r = cv.getBoundingClientRect();
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = r.width;
  H = r.height;
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
}
new ResizeObserver(resize).observe(cv);
export function layoutKb() {
  const whites = [];
  for (let m = G.kbLo; m <= G.kbHi; m++) if (!isBlack(m)) whites.push(m);
  const ww = W / whites.length,
    geo = {};
  whites.forEach((m, i) => (geo[m] = { x: i * ww, w: ww, black: false }));
  const off = { 1: 0.62, 3: 0.38, 6: 0.64, 8: 0.5, 10: 0.36 };
  for (let m = G.kbLo; m <= G.kbHi; m++)
    if (isBlack(m) && geo[m - 1]) {
      const bw = ww * 0.6;
      geo[m] = { x: geo[m - 1].x + ww - bw * off[m % 12], w: bw, black: true };
    }
  return { ww, geo, whites };
}
export function rr(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}
export const COL = {
  R: '#4fa3ff',
  L: '#ff9f43',
  ok: '#3ddc84',
  bad: '#ff5d6c',
  auto: '#5b6274',
  neutral: '#7d8cff',
};
export function noteCol(n) {
  if (n.st === 1) return COL.ok;
  if (n.st === 2) return COL.bad;
  if (!n.req || n.st === 3) return COL.auto;
  return n.h === 'L' ? COL.L : COL.R;
}
export function hintsVisible(t) {
  if (settings.hint === 'never') return false;
  const forced = G.song && (G.song.drill || G.song.sheet);
  if (settings.hint === 'always' && !forced) return true;
  return (G.waitSince > 0 && t - G.waitSince > 2500) || G.stepWrong >= 2;
}
export function targetNotes(t) {
  if (!G.song || G.demo || G.finished) return [];
  if (effMode() === 'wait' || !G.started) {
    const st = G.steps[G.stepIdx];
    return st ? st.notes.filter(n => n.st === 0) : [];
  }
  const vb = vBeat(),
    b = bpsNow(),
    out = [];
  for (const n of G.notes) {
    if (n.t > vb + 0.12 * b) break;
    if (n.req && n.st === 0 && n.t >= vb - LATE * b) out.push(n);
  }
  return out;
}
export function draw(t) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#0d0f14';
  ctx.fillRect(0, 0, W, H);
  if (!G.song || !W) return;
  if (TOUR.on) {
    KB = layoutKb();
    const kbH = Math.round(clamp(Math.max(H * 0.36, Math.min(H * 0.3, KB.ww * 5.5)), 90, 300)),
      kbTop = H - kbH;
    LAY = { kbTop, kbH, staffH: 0 };
    ctx.fillStyle = '#10131a';
    ctx.fillRect(0, 0, W, kbTop);
    drawKeyboard(kbTop, kbH, t, TOUR.keys);
    return;
  }
  KB = layoutKb();
  VB = vBeat();
  const s = G.song,
    ear = isEar(),
    sheetOnly = !ear && (s.drill || s.sheet || settings.view === 'sheet');
  const kbH = Math.round(clamp(Math.min(H * 0.27, KB.ww * 5.2), 70, 210)),
    kbTop = H - kbH;
  let staffH = 0;
  if (sheetOnly) staffH = kbTop;
  else if (!ear && settings.view !== 'falling') {
    staffH = Math.round(clamp(H * 0.3, 120, 220));
    if (kbTop - staffH < 80) staffH = Math.max(0, kbTop - 80);
    if (staffH < 90) staffH = 0;
  }
  LAY = { kbTop, kbH, staffH };
  const tg = targetNotes(t),
    showHints = hintsVisible(t);
  if (staffH) drawStaff(0, staffH, t, sheetOnly, showHints, !!(s.drill || s.sheet));
  if (!sheetOnly) drawLanes(staffH, kbTop, t, tg, ear);
  drawKeyboard(kbTop, kbH, t, (showHints ? tg : []).concat(choiceKeys()));
}
export function drawFx(t, xOf, yBase) {
  G.fx = G.fx.filter(f => t - f.t0 < 800);
  if (!G.fx.length) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 15px system-ui,sans-serif';
  for (const f of G.fx) {
    const age = t - f.t0;
    ctx.globalAlpha = Math.max(0, 1 - age / 800);
    ctx.fillStyle = f.col;
    ctx.fillText(f.txt, xOf(f), yBase - age * 0.045);
  }
  ctx.globalAlpha = 1;
}
export function drawLanes(top, bot, t, tg, ear) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, W, bot - top);
  ctx.clip();
  ctx.fillStyle = '#10131a';
  ctx.fillRect(0, top, W, bot - top);
  for (const m of KB.whites) {
    const pc = m % 12;
    if (pc === 0 || pc === 5) {
      ctx.fillStyle = pc === 0 ? '#22283a' : '#181c27';
      ctx.fillRect(Math.round(KB.geo[m].x), top, 1, bot - top);
    }
  }
  if (ear) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c9cdd8';
    ctx.font = `${Math.min(70, (bot - top) * 0.3)}px system-ui,sans-serif`;
    ctx.fillText('👂', W / 2, top + (bot - top) * 0.4);
    ctx.font = '16px system-ui,sans-serif';
    ctx.fillText(
      G.playing ? 'Listen, then play the note you heard' : 'Ear training',
      W / 2,
      top + (bot - top) * 0.4 + Math.min(60, (bot - top) * 0.25),
    );
  } else {
    const s = G.song,
      pxb = (bot - top) / ((3.0 * s.bpm) / 60);
    ctx.fillStyle = '#1d2230';
    for (let b = Math.ceil(VB / s.beatsPerBar) * s.beatsPerBar; ; b += s.beatsPerBar) {
      const y = bot - (b - VB) * pxb;
      if (y < top) break;
      ctx.fillRect(0, Math.round(y), W, 1);
    }
    const cur = new Set(tg),
      pulse = 0.5 + 0.5 * Math.sin(t / 160);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const n of G.notes) {
      const y2 = bot - (n.t - VB) * pxb;
      if (y2 < top) break;
      const len = Math.max(n.d * pxb - 3, 8),
        y1 = y2 - len;
      if (y1 > bot) continue;
      const g = KB.geo[n.m];
      if (!g) continue;
      const x = g.x + (g.black ? 0 : 2),
        w = g.w - (g.black ? 0 : 4);
      ctx.globalAlpha = n.st === 1 || n.st === 3 ? 0.55 : 1;
      ctx.fillStyle = noteCol(n);
      rr(x, y1, w, len, Math.min(6, w / 3));
      ctx.fill();
      if (cur.has(n) && effMode() === 'wait' && G.started) {
        ctx.globalAlpha = 0.5 + 0.5 * pulse;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (w >= 13 && len >= 16) {
        const fs = Math.min(13, w * 0.5);
        ctx.fillStyle = '#0b0d12';
        if (settings.labels !== 'off') {
          ctx.font = `600 ${fs}px system-ui,sans-serif`;
          ctx.fillText(nm(n.m, { oct: false, fl: n.fl }), x + w / 2, y2 - 5);
        }
        if (n.f && len >= 30) {
          ctx.font = `700 ${fs}px system-ui,sans-serif`;
          ctx.globalAlpha = 0.65;
          ctx.fillText(n.f, x + w / 2, y1 + fs + 3);
          ctx.globalAlpha = 1;
        }
      }
    }
  }
  const grd = ctx.createLinearGradient(0, bot - 14, 0, bot);
  grd.addColorStop(0, 'rgba(79,163,255,0)');
  grd.addColorStop(1, 'rgba(79,163,255,.25)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, bot - 14, W, 14);
  drawFx(
    t,
    f => {
      const g = KB.geo[f.m];
      return g ? clamp(g.x + g.w / 2, 34, W - 34) : W / 2;
    },
    bot - 22,
  );
  ctx.restore();
}
export function drawKeyboard(top, h, t, tg) {
  const bh = h * 0.62,
    tmap = new Map();
  for (const n of tg) tmap.set(n.m, n);
  const pk = m => {
    const p = G.pressed.get(m);
    return p && p.until > t ? p : null;
  };
  const keyFill = (m, black) => {
    const p = pk(m);
    if (p) {
      if (p.kind === 'ok') return COL.ok;
      if (p.kind === 'bad') return COL.bad;
      if (p.kind === 'auto') return p.h === 'L' ? '#c98a4a' : '#5f86b8';
      return COL.neutral;
    }
    const n = tmap.get(m);
    if (n && n.h === 'X') return '#c9a7ff';
    if (n) return n.h === 'L' ? (black ? '#c46f1f' : '#ffc890') : black ? '#2f78c9' : '#a9d0ff';
    return black ? '#1a1c22' : '#f3f3f6';
  };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const lblAll = KB.ww >= 17;
  for (const m of KB.whites) {
    const g = KB.geo[m];
    ctx.fillStyle = keyFill(m, false);
    rr(g.x + 0.5, top, g.w - 1, h - 1, [0, 0, 5, 5]);
    ctx.fill();
    if (settings.labels !== 'off' && (lblAll || m % 12 === 0 || tmap.has(m))) {
      const fs = Math.min(13, KB.ww * 0.42);
      ctx.font = `${m % 12 === 0 ? 700 : 500} ${fs}px system-ui,sans-serif`;
      ctx.fillStyle = tmap.has(m) || pk(m) ? '#0b0d12' : '#8a8f9c';
      ctx.fillText(m % 12 === 0 ? nm(m) : nm(m, { oct: false }), g.x + g.w / 2, top + h - 7);
    }
    if (m === 60) {
      ctx.fillStyle = '#c33';
      ctx.beginPath();
      ctx.arc(g.x + g.w / 2, top + h - 7 - Math.min(13, KB.ww * 0.42) - 6, 2.6, 0, 7);
      ctx.fill();
    }
  }
  for (let m = G.kbLo; m <= G.kbHi; m++) {
    const g = KB.geo[m];
    if (!g || !g.black) continue;
    ctx.fillStyle = keyFill(m, true);
    rr(g.x, top, g.w, bh, [0, 0, 3, 3]);
    ctx.fill();
    if (!pk(m) && !tmap.has(m)) {
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(g.x + 2, top, g.w - 4, 3);
    }
    const n = tmap.get(m);
    if (n && settings.labels !== 'off' && g.w >= 10) {
      const fs = Math.min(11, g.w * 0.5);
      ctx.font = `600 ${fs}px system-ui,sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.fillText(nm(m, { oct: false, fl: n.fl }), g.x + g.w / 2, top + bh - 6);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fillRect(0, top, W, 3);
  if (!G.started && !TOUR.on) drawHandHint(top, h, bh);
}
let handCache = { notes: null, hand: '', song: null, pos: {} };
export function currentHandPositions() {
  const c = handCache;
  if (c.notes !== G.notes || c.hand !== settings.hand || c.song !== G.song) {
    handCache = {
      notes: G.notes,
      hand: settings.hand,
      song: G.song,
      pos: songHandPositions(G.song, G.notes, settings.hand),
    };
  }
  return handCache.pos;
}
// Small finger numbers on the suggested starting position (shown before the first note).
function drawHandHint(top, h, bh) {
  const pos = currentHandPositions(),
    r = clamp(KB.ww * 0.33, 5, 9),
    fs = Math.round(r * 1.25),
    lblFs = Math.min(13, KB.ww * 0.42),
    cy = Math.max(top + bh + r + 1, top + h - 7 - lblFs - r - 3);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const hand of ['R', 'L']) {
    const p = pos[hand];
    if (!p) continue;
    for (const { f, m } of p.fingers) {
      const g = KB.geo[m];
      if (!g) continue;
      const cx = g.x + g.w / 2;
      ctx.fillStyle = hand === 'L' ? '#ff9f43' : '#4fa3ff';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 7);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(11,13,18,.7)';
      ctx.stroke();
      ctx.fillStyle = '#0b0d12';
      ctx.font = `800 ${fs}px system-ui,sans-serif`;
      ctx.fillText(f, cx, cy + 0.5);
    }
  }
  ctx.textBaseline = 'alphabetic';
}
export const CLEF_FONT =
  "'Noto Music','Bravura','Apple Symbols','Segoe UI Symbol','Noto Sans Symbols 2','Noto Sans Symbols',serif";
export let glyphOK = null;
export function resetGlyph() {
  glyphOK = null;
}
export function glyphAvailable() {
  if (glyphOK !== null) return glyphOK;
  ctx.font = `40px ${CLEF_FONT}`;
  const a = ctx.measureText('\u{1D11E}'),
    b = ctx.measureText('\u{10FFFD}');
  glyphOK =
    Math.abs(a.width - b.width) > 0.5 ||
    Math.abs((a.actualBoundingBoxAscent || 0) - (b.actualBoundingBoxAscent || 0)) > 0.5;
  return glyphOK;
}
export function drawGlyph(ch, x, yTop, yBot) {
  ctx.font = `100px ${CLEF_FONT}`;
  const mt = ctx.measureText(ch);
  const a = mt.actualBoundingBoxAscent,
    d = mt.actualBoundingBoxDescent;
  if (!(a + d > 0)) return;
  const sc = (yBot - yTop) / (a + d);
  ctx.font = `${100 * sc}px ${CLEF_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ch, x, yBot - d * sc);
}
// What is written on the staff besides the plain notes: rests, tied parts, where the bars begin and end.
let score = { notes: null };
function scoreOf() {
  if (score.notes === G.notes) return score;
  const bpb = G.song.beatsPerBar,
    from = G.loopStart,
    to = G.loop ? G.endBeat : G.bars * bpb,
    rests = [],
    parts = new Map(),
    starts = [],
    sharpBars = new Set();
  for (const h of ['R', 'L']) {
    const ns = G.notes.filter(n => n.h === h);
    if (ns.length) for (const r of restsFor(ns, bpb, from, to)) rests.push({ ...r, h });
  }
  let gap = 1;
  for (const n of G.notes) {
    const ps = noteParts(n.t, n.d, bpb);
    parts.set(n, ps);
    for (const p of ps) starts.push(p.t);
    if (isBlack(n.m) && Math.abs(n.t / bpb - Math.round(n.t / bpb)) < 1e-3)
      sharpBars.add(Math.round(n.t / bpb));
  }
  for (const r of rests) if (!r.bar) starts.push(r.t);
  starts.sort((a, b) => a - b);
  for (let i = 1; i < starts.length; i++) {
    const d = starts[i] - starts[i - 1];
    if (d > 0.2) gap = Math.min(gap, d);
  }
  score = { notes: G.notes, from, to, rests, parts, starts, sharpBars, gap, last: !G.loop };
  return score;
}
// Rests are drawn as shapes: music fonts are missing on many phones. `mid` = y of the middle staff line.
function drawRest(r, x, mid, lg) {
  const hg = lg / 2;
  if (r.bar || r.d >= 2 - 1e-6) {
    // whole-bar rest hangs from the 4th line, half rest sits on the middle line
    ctx.fillRect(x - lg * 0.6, r.bar ? mid - lg : mid - hg, lg * 1.2, hg);
    return;
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (r.d >= 1 - 1e-6) {
    ctx.lineWidth = lg * 0.2;
    ctx.moveTo(x - lg * 0.25, mid - lg * 1.4);
    ctx.lineTo(x + lg * 0.3, mid - lg * 0.65);
    ctx.quadraticCurveTo(x - lg * 0.35, mid - lg * 0.1, x + lg * 0.4, mid + lg * 0.6);
    ctx.quadraticCurveTo(x - lg * 0.75, mid + lg * 0.3, x - lg * 0.05, mid + lg * 1.35);
    ctx.stroke();
  } else {
    const hooks = r.d >= 0.5 - 1e-6 ? 1 : 2;
    ctx.lineWidth = lg * 0.13;
    ctx.moveTo(x + lg * 0.42, mid - lg * 0.62);
    ctx.lineTo(x - lg * 0.1, mid + lg * (hooks === 1 ? 1 : 1.5));
    for (let k = 0; k < hooks; k++) {
      const dx = -k * lg * 0.26,
        y = mid - lg * 0.5 + k * lg * 0.85;
      ctx.moveTo(x + lg * 0.4 + dx, y - lg * 0.1);
      ctx.quadraticCurveTo(x + lg * 0.1 + dx, y + lg * 0.38, x - lg * 0.3 + dx, y + lg * 0.05);
    }
    ctx.stroke();
    for (let k = 0; k < hooks; k++) {
      ctx.beginPath();
      ctx.arc(x - lg * (0.3 + k * 0.26), mid - lg * 0.52 + k * lg * 0.85, lg * 0.22, 0, 7);
      ctx.fill();
    }
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}
export function drawStaff(top, h, t, big, showHints, hideLabels) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, W, h);
  ctx.clip();
  ctx.fillStyle = '#f6f1e6';
  ctx.fillRect(0, top, W, h);
  const lg = Math.min(h / 19, big ? 22 : 13),
    hg = lg / 2,
    midY = top + h / 2,
    gap = lg * 0.9;
  const yT = dia => midY - gap - (dia - 28) * hg,
    yB = dia => midY + gap - (dia - 28) * hg;
  const x0 = 10,
    clefW = lg * 4.1,
    meter = meterOf(G.song),
    meterW = lg * (Math.max(meter.n, meter.d) > 9 ? 3 : 1.9),
    left = x0 + clefW + meterW,
    playX = big ? W * 0.42 : Math.max(left + lg * 2.4, W * 0.2);
  const ink = '#23252b';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1;
  for (const d of [30, 32, 34, 36, 38])
    for (const y0 of [yT(d), yB(d - 12)]) {
      const y = Math.round(y0) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, yT(38));
  ctx.lineTo(x0 + 0.5, yB(18));
  ctx.stroke();
  ctx.fillStyle = ink;
  if (glyphAvailable()) {
    drawGlyph('\u{1D11E}', x0 + lg * 0.4, yT(41.2), yT(25.4));
    drawGlyph('\u{1D122}', x0 + lg * 0.5, yB(26.4), yB(20.6));
  } else {
    ctx.font = `italic 700 ${lg * 2.6}px Georgia,serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('G', x0 + lg * 0.6, yT(34));
    ctx.fillText('F', x0 + lg * 0.6, yB(22));
  }
  const s = G.song,
    sc = scoreOf(),
    rx = hg * 1.25,
    // wide enough that the shortest notes and a bar line fit side by side
    pxb = Math.max(big ? lg * 7 : clamp(lg * 4.6, 40, 64), Math.min(lg * 8.8, (lg * 2.2) / sc.gap));
  ctx.font = `700 ${lg * 2.75}px Georgia,'Times New Roman',serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [num, up, low] of [
    [meter.n, 36, 24],
    [meter.d, 32, 20],
  ]) {
    // centre the digits on their half of the staff, whatever the font's own baseline is
    const mt = ctx.measureText(num),
      dy = (mt.actualBoundingBoxAscent - mt.actualBoundingBoxDescent) / 2 || 0;
    ctx.fillText(num, x0 + clefW + meterW / 2 - lg * 0.2, yT(up) + dy);
    ctx.fillText(num, x0 + clefW + meterW / 2 - lg * 0.2, yB(low) + dy);
  }
  ctx.strokeStyle = '#8a857a';
  ctx.fillStyle = '#8a857a';
  ctx.font = '10px system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const bpb = s.beatsPerBar,
    beatX = b => playX + (b - VB) * pxb;
  // A bar line stands before the first note of its bar (and that note's accidental), never through it.
  const barX = k => {
    const b = k * bpb,
      right = beatX(b) - rx - (sc.sharpBars.has(k) ? lg * 1.1 : 0);
    let prev = -Infinity;
    for (const p of sc.starts) {
      if (p > b - 1e-3) break;
      prev = p;
    }
    return right - Math.min(lg * 0.6, Math.max(0, (right - beatX(prev) - rx) / 2));
  };
  const kEnd = Math.round(sc.to / bpb);
  for (
    let k = Math.max(Math.round(sc.from / bpb), Math.floor((VB - (playX - left) / pxb) / bpb));
    k <= kEnd;
    k++
  ) {
    const x = barX(k);
    if (x > W) break;
    if (x < left) continue;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, yT(38));
    ctx.lineTo(Math.round(x) + 0.5, yB(18));
    ctx.stroke();
    if (k === kEnd) {
      if (sc.last) ctx.fillRect(Math.round(x) + 3, yT(38), 3, yB(18) - yT(38));
    } else if (!s.gen) ctx.fillText(String(k + 1), x, yT(38) - 4);
  }
  ctx.fillStyle = 'rgba(79,163,255,.13)';
  ctx.fillRect(playX - lg * 1.1, top, lg * 2.2, h);
  ctx.fillStyle = 'rgba(79,163,255,.6)';
  ctx.fillRect(Math.round(playX), top, 1.5, h);
  const tgset = new Set(targetNotes(t));
  const shownLabels = settings.labels !== 'off' && (!hideLabels || showHints);
  ctx.strokeStyle = ctx.fillStyle = ink;
  for (const r of sc.rests) {
    const k = Math.round(r.t / bpb),
      x = r.bar ? (barX(k) + barX(k + 1)) / 2 : beatX(r.t);
    if (x > W + lg || x < left + lg * 0.6) continue;
    drawRest(r, x, r.h === 'L' ? yB(22) : yT(34), lg);
  }
  const drawPart = (n, part, i, parts) => {
    const x = beatX(part.t),
      d = part.d;
    if (x > W + lg * 2 || x < left + lg * 0.4) return;
    const bass = n.h === 'L',
      dia = diaOf(n.m, n.fl),
      yOf = bass ? yB : yT,
      y = yOf(dia);
    let col = ink;
    if (n.st === 1) col = '#13a35a';
    else if (n.st === 2) col = '#d43345';
    else if (!n.req || n.st === 3) col = '#9aa0ab';
    else if (tgset.has(n)) col = n.h === 'L' ? '#e07b10' : '#1f6fd1';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.2;
    const [lo, hi] = bass ? [18, 26] : [30, 38];
    for (let l = lo - 2; l >= dia; l -= 2) {
      ctx.beginPath();
      ctx.moveTo(x - hg * 2.1, yOf(l));
      ctx.lineTo(x + hg * 2.1, yOf(l));
      ctx.stroke();
    }
    for (let l = hi + 2; l <= dia; l += 2) {
      ctx.beginPath();
      ctx.moveTo(x - hg * 2.1, yOf(l));
      ctx.lineTo(x + hg * 2.1, yOf(l));
      ctx.stroke();
    }
    const ry = hg * 0.88,
      hollow = d >= 2 - 1e-6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -0.35, 0, Math.PI * 2);
    if (hollow) {
      ctx.lineWidth = 1.7;
      ctx.stroke();
    } else ctx.fill();
    if (isBlack(n.m) && i === 0) {
      ctx.font = `${lg * 1.5}px ${CLEF_FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.fl ? '♭' : '♯', x - rx - 2, y);
    }
    if (d < 4 - 1e-6) {
      const up = dia < (bass ? 22 : 34),
        sx = up ? x + rx - 0.8 : x - rx + 0.8,
        ey = up ? y - lg * 3.4 : y + lg * 3.4;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx, ey);
      ctx.stroke();
      const base = d >= 0.75 - 1e-6 && d < 1 - 1e-6 ? 0.5 : d >= 0.375 - 1e-6 && d < 0.5 - 1e-6 ? 0.25 : d;
      const flags = base < 0.5 - 1e-6 ? 2 : base < 1 - 1e-6 ? 1 : 0;
      for (let k = 0; k < flags; k++) {
        const fy = ey + (up ? 1 : -1) * k * lg * 0.8;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sx, fy);
        ctx.quadraticCurveTo(
          sx + lg * 0.9,
          fy + (up ? 1 : -1) * lg * 0.9,
          sx + lg * 0.8,
          fy + (up ? 1 : -1) * lg * 2,
        );
        ctx.stroke();
      }
    }
    if ([0.75, 1.5, 3, 0.375].some(v => Math.abs(d - v) < 1e-3)) {
      ctx.beginPath();
      ctx.arc(x + rx + hg * 0.9, y - (dia % 2 === 0 ? hg * 0.6 : 0), 1.8, 0, 7);
      ctx.fill();
    }
    if (i + 1 < parts.length) {
      // tie to the next part of the same note
      const x2 = beatX(parts[i + 1].t),
        dir = dia < (bass ? 22 : 34) ? 1 : -1,
        y1 = y + dir * hg * 1.2;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + hg * 0.6, y1);
      ctx.quadraticCurveTo((x + x2) / 2, y1 + dir * lg * 0.9, x2 - hg * 0.6, y1);
      ctx.stroke();
    }
    if (i === 0 && shownLabels && n.st !== 3 && n.req) {
      ctx.font = `600 ${Math.max(9, lg * 0.95)}px system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(nm(n.m, { oct: false, fl: n.fl }), x, bass ? yB(13) : yT(43));
    }
  };
  for (const n of G.notes) {
    if (beatX(n.t) > W + lg * 2) break;
    sc.parts.get(n).forEach((p, i, all) => drawPart(n, p, i, all));
  }
  if (big) drawFx(t, () => playX, top + Math.max(30, h * 0.12));
  ctx.restore();
}
