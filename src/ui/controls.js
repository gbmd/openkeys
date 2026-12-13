// Wires header, HUD, settings and results buttons to actions.
import { Mic } from '../audio/mic.js';
import { ensureAudio, playNotes, previewNodes, sampStat, stopPreview, tone } from '../audio/sound.js';
import { COURSE } from '../content/course.js';
import { calibrate } from '../engine/calibration.js';
import { G, listen, loadSong, pause, restart, togglePlay } from '../engine/engine.js';
import { takeMidi, takeNotes } from '../engine/recording.js';
import { connectMidi } from '../input/midi.js';
import { persistStorage } from '../state/persist.js';
import { allSongs, courseNext, findSong } from '../state/progress.js';
import { save, settings, state } from '../state/store.js';
import { closeSheets, openSheet, practiceChanged, syncSettings, syncUI, toast } from './core.js';
import { exportSave, pickFile } from './data-io.js';
import { setLibTab } from './library.js';
import { openLoop, setAutoSpeed } from './loop.js';
import { downloadCalib, tourStart } from './tour.js';
import { $ } from '../util.js';

$('#bLib').onclick = $('#songInfo').onclick = () => {
  if (G.playing) pause();
  openSheet('sLib');
};
$('#bPlay').onclick = togglePlay;
$('#bRestart').onclick = restart;
$('#bListen').onclick = () => {
  if (G.demo && G.playing) pause();
  else listen();
};
$('#bMic').onclick = $('#sMicBtn').onclick = async () => {
  if (Mic.on) {
    Mic.stop();
    toast('Microphone off');
  } else if (await Mic.start()) toast('🎤 Listening. Play a note on your piano.');
};
$('#bSet').onclick = () => {
  if (G.playing) pause();
  openSheet('sSet');
};
$('#cMode').onclick = () => {
  if (G.song && G.song.drill) return toast('Drills always wait for you.');
  settings.mode = settings.mode === 'wait' ? 'play' : 'wait';
  practiceChanged();
};
$('#cSpeed').onclick = () => {
  const v = [0.5, 0.6, 0.75, 1, 1.25];
  const i = v.findIndex(x => x > settings.speed + 1e-6);
  settings.speed = i < 0 ? v[0] : v[i];
  practiceChanged();
  toast('Speed ' + Math.round(settings.speed * 100) + '%', 1000);
};
$('#cHand').onclick = () => {
  settings.hand = settings.hand === 'both' ? 'R' : settings.hand === 'R' ? 'L' : 'both';
  practiceChanged();
};
$('#cLoop').onclick = openLoop;
$('#sImport').onclick = pickFile;
$('#sExport').onclick = exportSave;
$('#sReset').onclick = () => {
  if (confirm('Reset all scores, stars, badges and stats? Your own songs are kept.')) {
    state.lat = {};
    state.progress = {};
    state.stats = { practiceSec: 0, days: [], daily: {}, goalDay: '' };
    state.badges = {};
    state.adaptive = { sight: 1 };
    save();
    syncUI();
    toast('Progress reset');
  }
};
$('#sKeyChoice').onchange = e => {
  settings.keyChoices = e.target.checked;
  save();
};
$('#sHelp').onclick = () => openSheet('sHelpS');
$('#sTour').onclick = tourStart;
$('#sCalibWav').onclick = downloadCalib;
$('#hTour').onclick = () => {
  settings.seenHelp = true;
  save();
  tourStart();
};
$('#sPersist').onclick = async () => {
  const ok = await persistStorage(true);
  toast(
    ok
      ? 'Your progress is protected ✓'
      : 'The browser said not yet. It usually agrees once you have used the site for a while, bookmarked it, or added it to your home screen.',
    4500,
  );
};
$('#sMidi').onclick = () => connectMidi(false);
$('#sCal').onclick = calibrate;
$('#sLatAuto').onchange = e => {
  settings.latAuto = e.target.checked;
  save();
};
$('#sSens').oninput = e => {
  settings.micSens = +e.target.value;
  save();
};
$('#sOct').onchange = e => {
  settings.octTol = e.target.checked;
  save();
};
$('#sLabels').onchange = e => {
  settings.labels = e.target.value;
  save();
};
$('#sView').onchange = e => {
  settings.view = e.target.value;
  save();
};
$('#sHint').onchange = e => {
  settings.hint = e.target.value;
  save();
};
$('#sMode').onchange = e => {
  settings.mode = e.target.value;
  practiceChanged();
};
$('#sSpeed').oninput = e => {
  settings.speed = +e.target.value;
  $('#sSpeedV').textContent = Math.round(settings.speed * 100) + '%';
  save();
  syncUI();
};
$('#sSpeed').onchange = () => practiceChanged();
$('#sAuto').onchange = e => {
  setAutoSpeed(e.target.checked);
  syncSettings();
};
$('#sGoal').onchange = e => {
  settings.dailyGoal = +e.target.value;
  save();
};
$('#sMet').onchange = e => {
  settings.metronome = e.target.checked;
  save();
};
$('#sSound').onchange = e => {
  settings.sound = e.target.checked;
  save();
};
$('#sPiano').onchange = e => {
  settings.piano = e.target.value;
  save();
  if (settings.piano === 'real') {
    ensureAudio();
  }
  sampStat();
  tone(60, 0.6, 0, 0.7);
};
$('#rRetry').onclick = () => {
  closeSheets();
  restart();
};
$('#rLib').onclick = () => {
  setLibTab('course');
  openSheet('sLib');
};
$('#rNext').onclick = () => {
  const ci = COURSE.indexOf(G.song.id);
  let nx = null;
  if (ci >= 0) nx = findSong(courseNext() || COURSE[(ci + 1) % COURSE.length]);
  if (!nx) {
    const all = allSongs(),
      i = all.findIndex(s => s.id === G.song.id);
    nx = all[(i + 1) % all.length];
  }
  closeSheets();
  loadSong(nx);
};
$('#rTake').onclick = e => {
  if (previewNodes) {
    stopPreview();
    return;
  }
  const ns = takeNotes();
  if (ns.length) playNotes(ns, 1, e.currentTarget);
};
$('#rMidi').onclick = takeMidi;
