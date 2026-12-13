// The "attach" chips of the coach chat: opt-in extras that go along with the next question.
import {
  AUDIO_MAX_SEC,
  AUDIO_RATE,
  HISTORY_DAYS,
  audioPart,
  downsampleInt16,
  encodeWav,
  fullNotation,
  imagePart,
  kb,
  keyPresses,
  moreHistory,
  rollData,
  setupInfo,
  toBase64,
} from '../coach/attach.js';
import { ROLL_H, ROLL_W, drawRoll } from '../coach/roll.js';
import { noteName } from '../coach/report.js';
import { Mic } from '../audio/mic.js';
import { G } from '../engine/engine.js';
import { allSongs } from '../state/progress.js';
import { dayKeyAgo, settings, state } from '../state/store.js';

const json = o => JSON.stringify(o).length;

/** Renders the piano-roll PNG of a run; returns the base64 string. */
export function renderRoll(run) {
  const c = document.createElement('canvas');
  c.width = ROLL_W;
  c.height = ROLL_H;
  drawRoll(c.getContext('2d'), rollData(run), m => noteName(m, settings.labels));
  return c.toDataURL('image/png').split(',')[1];
}
export function keptAudioSec() {
  const k = Mic.kept;
  return k && k.len ? Math.min(AUDIO_MAX_SEC, k.len / k.sr) : 0;
}
function audioB64() {
  const k = Mic.kept;
  return toBase64(encodeWav(downsampleInt16(k.chunks, k.sr, AUDIO_RATE), AUDIO_RATE));
}
/**
 * The chips that make sense now. Each: { id, icon, label, size, hint, build() -> { extras?, media? } }.
 * `build` is only called when the chip is on (the image and the WAV are made lazily).
 */
export function makeChips(kind, report) {
  const run = kind === 'run' ? G.lastRun : null;
  const nameOf = m => noteName(m, settings.labels);
  const chips = [];
  if (run && report.piece && report.piece.notation_bars) {
    const x = fullNotation(run);
    chips.push({
      id: 'full',
      icon: '🎼',
      label: 'Full piece',
      size: kb(json(x)),
      build: () => ({ extras: { full_piece: x } }),
    });
  }
  const rec = G.take && G.take.length ? G.take : G.rec;
  const keys = run && keyPresses(rec, nameOf);
  if (keys)
    chips.push({
      id: 'keys',
      icon: '⏱',
      label: 'All key presses',
      size: kb(json(keys)),
      build: () => ({ extras: { key_presses: keys } }),
    });
  const hist = () =>
    moreHistory({
      history: state.history,
      titles: Object.fromEntries(allSongs().map(s => [s.id, s.title])),
      daily: state.stats.daily,
      dayKeys: Array.from({ length: HISTORY_DAYS }, (_, i) => dayKeyAgo(HISTORY_DAYS - 1 - i)),
    });
  chips.push({
    id: 'history',
    icon: '📈',
    label: 'More history',
    size: kb(json(hist())),
    build: () => ({ extras: { last_30_days: hist() } }),
  });
  const setup = () =>
    setupInfo({
      piano: state.piano,
      lat: state.lat,
      settings,
      micOn: Mic.on,
      input: report.player && report.player.input,
    });
  chips.push({
    id: 'setup',
    icon: '🎹',
    label: 'My setup',
    size: kb(json(setup())),
    hint: 'Input, microphone calibration and settings. Handy for "why does the mic miss notes?".',
    build: () => ({ extras: { my_setup: setup() } }),
  });
  if (run && run.pieceNotes && run.pieceNotes.length)
    chips.push({
      id: 'roll',
      icon: '🖼',
      label: 'Piano-roll image',
      size: '~30 KB',
      hint: 'A picture of what you played against the written notes. Needs a model that can see images.',
      build: () => ({ media: [imagePart(renderRoll(run))] }),
    });
  const sec = run ? keptAudioSec() : 0;
  if (sec >= 1)
    chips.push({
      id: 'audio',
      icon: '🎤',
      label: 'Recording of the run',
      size: kb(sec * AUDIO_RATE * 2),
      hint: 'Your recording goes to OpenRouter and the model provider. It is kept only in memory and needs a model that can listen to audio.',
      build: () => ({ media: [audioPart(audioB64())] }),
    });
  return chips;
}
