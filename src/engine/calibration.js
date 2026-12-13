// Tap-along latency calibration.
import { AC, click, ensureAudio } from '../audio/sound.js';
import { G, SRC_NAME, audLat, inLat, pause } from './engine.js';
import { save, state } from '../state/store.js';
import { closeSheets, hideMsg, msgBox, showStartMsg, toast } from '../ui/core.js';
import { clamp, now } from '../util.js';

export function calibrate() {
  closeSheets();
  if (G.playing) pause();
  ensureAudio();
  msgBox(
    'Delay calibration',
    'You will hear 4 clicks to get ready, then 8 more. Play any key exactly on each of the last 8 clicks, with the input you practise with (real piano + mic, MIDI keyboard or the screen).',
    [
      ['▶ Start', runCal, 'pri big'],
      [
        'Cancel',
        () => {
          const f = G.calibThen;
          G.calibThen = null;
          f ? f() : showStartMsg();
        },
      ],
    ],
  );
}
export function runCal() {
  hideMsg();
  ensureAudio();
  const iv = 0.6,
    t0 = AC.currentTime + 0.5,
    base = now() + 500 + audLat() * 1000,
    clicks = [];
  for (let i = 0; i < 12; i++) {
    click(i % 4 === 0, t0 + i * iv);
    if (i >= 4) clicks.push(base + i * iv * 1000);
  }
  G.calib = { clicks, taps: [] };
  toast('Listen to 4 clicks, then play along with the next 8', 4000);
  setTimeout(finishCal, (0.5 + 12 * iv + 0.5) * 1000);
}
export function finishCal() {
  const c = G.calib;
  G.calib = null;
  if (!c) return;
  const by = {};
  for (const tp of c.taps) {
    let bd = 1e9;
    for (const ck of c.clicks) {
      const d = tp.t - ck;
      if (Math.abs(d) < Math.abs(bd)) bd = d;
    }
    if (Math.abs(bd) < 350) (by[tp.src] = by[tp.src] || []).push(bd / 1000);
  }
  const src = Object.keys(by).sort((a, b) => by[b].length - by[a].length)[0];
  if (!src || by[src].length < 4) {
    msgBox(
      'Calibration failed',
      'Not enough notes landed near the clicks. Try again. On a real piano, check the mic level in ⚙ first.',
      [
        ['Try again', runCal, 'pri'],
        [
          'Close',
          () => {
            const f = G.calibThen;
            G.calibThen = null;
            f ? f() : showStartMsg();
          },
        ],
      ],
    );
    return;
  }
  const v = by[src].sort((a, b) => a - b),
    med = clamp(v[v.length >> 1], -0.05, 0.4);
  state.lat[src] = med;
  save();
  msgBox(
    'Calibrated ✓',
    `${SRC_NAME[src] || src}: ${Math.round(med * 1000)} ms delay. Notes are now judged with this taken into account.`,
    [
      [
        'OK',
        () => {
          const f = G.calibThen;
          G.calibThen = null;
          f ? f() : showStartMsg();
        },
        'pri',
      ],
    ],
  );
}
export function latText() {
  const ms = x => Math.round(x * 1000) + ' ms';
  return `Mic ${ms(inLat('mic'))} · screen ${ms(inLat('touch'))} · MIDI ${ms(inLat('midi'))} · sound out ${AC ? ms(audLat()) : '?'}`;
}
