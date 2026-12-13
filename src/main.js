// Entry point: imports every module (some only wire up the UI), runs the frame loop and boots the app.
import { Mic } from './audio/mic.js';
import { BUILTIN } from './content/songs.js';
import { G, advance, loadSong } from './engine/engine.js';
import { connectMidi } from './input/midi.js';
import { draw, resetGlyph, resize } from './render/canvas.js';
import { persistStorage } from './state/persist.js';
import { findSong } from './state/progress.js';
import { dayKeyAgo, settings, state } from './state/store.js';
import { closeSheets, hud, openSheet, syncUI } from './ui/core.js';
import { readHash } from './ui/share.js';
import { tourTick } from './ui/tour.js';
import { now } from './util.js';
import * as m0 from './audio/dsp.js';
import * as m1 from './audio/mic.js';
import * as m2 from './audio/setup-recording.js';
import * as m3 from './audio/sound.js';
import * as m4 from './content/course.js';
import * as m5 from './content/songs.js';
import * as m6 from './engine/calibration.js';
import * as m7 from './engine/engine.js';
import * as m8 from './engine/recording.js';
import * as m9 from './engine/wakelock.js';
import * as m10 from './import/midi-file.js';
import * as m11 from './import/musicxml.js';
import * as m12 from './input/keys.js';
import * as m13 from './input/midi.js';
import * as m14 from './music/notation.js';
import * as m15 from './music/notes.js';
import * as m16 from './render/canvas.js';
import * as m17 from './state/idb.js';
import * as m18 from './state/persist.js';
import * as m19 from './state/progress.js';
import * as m20 from './state/store.js';
import * as m21 from './ui/controls.js';
import * as m22 from './ui/core.js';
import * as m23 from './ui/data-io.js';
import * as m24 from './ui/editor.js';
import * as m25 from './ui/files.js';
import * as m26 from './ui/library.js';
import * as m27 from './ui/loop.js';
import * as m28 from './ui/share.js';
import * as m29 from './ui/tour.js';
import * as m30 from './util.js';
import * as m31 from './ui/coach.js';
import * as m32 from './coach/report.js';
import * as m33 from './coach/validate.js';
import * as m34 from './coach/openrouter.js';
import * as m35 from './state/history.js';
import * as m36 from './audio/timbre.js';
import * as m37 from './audio/piano-synth.js';

// Debug / test access. window.OpenKeys holds every module. On localhost or with ?debug,
// all exports are also available as live globals (e.g. G, settings, loadSong) in the console.
const MODULES = {
  'audio/dsp': m0,
  'audio/mic': m1,
  'audio/setup-recording': m2,
  'audio/sound': m3,
  'content/course': m4,
  'content/songs': m5,
  'engine/calibration': m6,
  'engine/engine': m7,
  'engine/recording': m8,
  'engine/wakelock': m9,
  'import/midi-file': m10,
  'import/musicxml': m11,
  'input/keys': m12,
  'input/midi': m13,
  'music/notation': m14,
  'music/notes': m15,
  'render/canvas': m16,
  'state/idb': m17,
  'state/persist': m18,
  'state/progress': m19,
  'state/store': m20,
  'ui/controls': m21,
  'ui/core': m22,
  'ui/data-io': m23,
  'ui/editor': m24,
  'ui/files': m25,
  'ui/library': m26,
  'ui/loop': m27,
  'ui/share': m28,
  'ui/tour': m29,
  util: m30,
  'ui/coach': m31,
  'coach/report': m32,
  'coach/validate': m33,
  'coach/openrouter': m34,
  'state/history': m35,
  'audio/timbre': m36,
  'audio/piano-synth': m37,
};
window.OpenKeys = MODULES;
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]debug\b/.test(location.search)) {
  for (const ns of Object.values(MODULES))
    for (const k of Object.keys(ns))
      if (!(k in window)) Object.defineProperty(window, k, { get: () => ns[k], configurable: true });
}

export let lastFrame = now();
export function frame(t) {
  const dt = Math.min(0.1, Math.max(0, (t - lastFrame) / 1000));
  lastFrame = t;
  if (G.playing) advance(dt, t);
  Mic.process(t);
  tourTick(t);
  draw(t);
  hud(t);
  requestAnimationFrame(frame);
}
resize();
{
  const cut = dayKeyAgo(400);
  for (const k of Object.keys(state.stats.daily)) if (k < cut) delete state.stats.daily[k];
}
if (!readHash()) loadSong(findSong(settings.lastSong) || BUILTIN[0]);
syncUI();
if (settings.midi) connectMidi(true);
persistStorage(false);
addEventListener('hashchange', () => {
  if (/[#&]s=/.test(location.hash)) {
    closeSheets();
    readHash();
  }
});
if (!settings.seenHelp) openSheet('sHelpS');
if (document.fonts && document.fonts.load)
  document.fonts
    .load(`20px 'Noto Music'`, '\u{1D11E}')
    .then(resetGlyph)
    .catch(() => {});
requestAnimationFrame(frame);
