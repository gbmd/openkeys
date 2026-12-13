// Draws the piano-roll image (see rollData in attach.js) on any 2D canvas context.
const GREEN = '#3ddc84',
  RED = '#ff5d6c',
  GREY = '#8a8fa3';
export const ROLL_W = 900;
export const ROLL_H = 300;

export function drawRoll(ctx, d, nameOf, W = ROLL_W, H = ROLL_H) {
  const L = 46,
    T = 16,
    B = 6,
    rows = d.hi - d.lo + 1,
    rh = (H - T - B) / rows,
    bw = (W - L - 4) / d.beats;
  const x = b => L + b * bw,
    y = m => T + (d.hi - m) * rh;
  ctx.fillStyle = '#12141c';
  ctx.fillRect(0, 0, W, H);
  ctx.font = '11px sans-serif';
  ctx.textBaseline = 'middle';
  for (let m = d.lo; m <= d.hi; m++) {
    const black = [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
    if (black) {
      ctx.fillStyle = '#1b1e29';
      ctx.fillRect(L, y(m), W - L, rh);
    }
    if (m % 12 === 0 || (rh >= 11 && !black)) {
      ctx.fillStyle = m % 12 === 0 ? '#e6e8f0' : '#7d8296';
      ctx.fillText(nameOf(m), 4, y(m) + rh / 2);
    }
  }
  ctx.strokeStyle = '#3a3f52';
  ctx.fillStyle = '#9aa0b4';
  ctx.lineWidth = 1;
  for (let b = 0, bar = 1; b <= d.beats; b += d.bpb, bar++) {
    ctx.beginPath();
    ctx.moveTo(x(b), T - 2);
    ctx.lineTo(x(b), H - B);
    ctx.stroke();
    if (b < d.beats) ctx.fillText(String(bar), x(b) + 3, 7);
  }
  for (const n of d.played) {
    ctx.fillStyle = n.kind === 'ok' ? GREEN : n.kind === 'wrong' ? RED : GREY;
    ctx.fillRect(x(n.t), y(n.m) + 1, Math.max(3, n.d * bw - 1), Math.max(2, rh - 2));
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  for (const n of d.written)
    ctx.strokeRect(x(n.t), y(n.m) + 1, Math.max(3, n.d * bw - 1), Math.max(2, rh - 2));
}
