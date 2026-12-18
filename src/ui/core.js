// UI basics: toasts, sheets, start/pause messages, header/HUD sync, settings sync.
import { armChoices, disarmChoices } from './key-choice.js';
import { Mic } from '../audio/mic.js';
import { sampStat, stopPreview } from '../audio/sound.js';
import { COURSE } from '../content/course.js';
import { latText } from '../engine/calibration.js';
import { G, effMode, isEar, listen, prepare, restart, start } from '../engine/engine.js';
import { keepAwake } from '../engine/wakelock.js';
import { describeHandPositions, songHandPositions } from '../music/hand-position.js';
import { nm } from '../music/notes.js';
import { VB, hintsVisible } from '../render/canvas.js';
import { persistStorage } from '../state/persist.js';
import { save, settings, state } from '../state/store.js';
import { renderLib } from './library.js';
import { TOUR } from './tour.js';
import { $, clamp } from '../util.js';

export function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), ms);
}
// Asks the browser to keep saved progress (used by the Practice and Settings buttons).
export async function keepSafe() {
  const ok = await persistStorage(true);
  toast(
    ok
      ? 'Your progress is protected ✓'
      : 'Not granted this time. Chrome and Edge decide on their own, usually once the site is bookmarked or installed. Firefox asks you directly.',
    5000,
  );
  return ok;
}
export function openSheet(id) {
  closeSheets();
  if (id === 'sLib') renderLib();
  if (id === 'sSet') syncSettings();
  $('#' + id).hidden = false;
}
export function closeSheets() {
  document.querySelectorAll('.sheet').forEach(s => (s.hidden = true));
  stopPreview();
  disarmChoices('sheet');
}
document.querySelectorAll('.sheet').forEach(sh => {
  sh.addEventListener('click', e => {
    if (e.target === sh || e.target.closest('.x')) {
      if (sh.id === 'sHelpS') {
        settings.seenHelp = true;
        save();
      }
      sh.hidden = true;
      stopPreview();
    }
  });
});
export function hideMsg() {
  $('#msg').hidden = true;
  disarmChoices();
}
export function msgBox(title, text, buttons) {
  const m = $('#msg');
  m.innerHTML = '';
  const h = document.createElement('h3');
  h.textContent = title;
  m.appendChild(h);
  if (text) {
    const p = document.createElement('p');
    p.textContent = text;
    m.appendChild(p);
  }
  const row = document.createElement('div');
  row.className = 'row';
  for (const [label, fn, cls] of buttons) {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = fn;
    row.appendChild(b);
  }
  m.appendChild(row);
  m.hidden = false;
  if (!TOUR.on) armChoices([...row.children]);
}
export function showStartMsg() {
  const s = G.song;
  if (!s) return;
  let tip =
    s.tip ||
    (effMode() === 'wait'
      ? 'The music waits until you play the right key.'
      : 'Keep up with the music: hit each note as it reaches the keyboard.');
  if (G.loop) tip = `Looping bars ${G.loop.a}–${G.loop.b}. It repeats until you stop it.`;
  if (!Mic.on && !settings.micOn) tip += ' Real piano? Tap 🎤 first.';
  const hp = describeHandPositions(songHandPositions(s, G.notes, settings.hand), nm);
  if (s.posture) tip += '\n' + s.posture;
  if (hp) tip += '\n' + hp;
  const btns = [['▶ Start', start, 'pri big']];
  if (!s.drill && !s.sheet) btns.push(['👂 Listen', listen]);
  msgBox(songTitle(s), tip, btns);
}
export function showPauseMsg() {
  msgBox('Paused', '', [
    ['▶ Resume', start, 'pri big'],
    ['⟲ Restart', restart],
  ]);
}
export function songTitle(s) {
  return s.gen && s.gen.type === 'sight' ? `${s.title} · level ${state.adaptive.sight || 1}` : s.title;
}
export function syncUI() {
  const s = G.song;
  $('#songTitle').textContent = s ? songTitle(s) : 'OpenKeys';
  const ci = s ? COURSE.indexOf(s.id) : -1,
    p = s && state.progress[s.id];
  $('#songSub').textContent = s
    ? [
        ci >= 0 ? `Course ${ci + 1}/${COURSE.length}` : s.cat,
        s.drill ? '' : s.meter,
        s.drill ? '' : `${s.bpm} bpm`,
        p ? `best ${p.best}%` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  $('#cMode').textContent =
    s && s.drill ? 'Drill' : settings.mode === 'wait' ? '⏸ Wait for me' : '⏱ Keep tempo';
  $('#cSpeed').textContent = (settings.autoSpeed ? '📈 ' : '🐢 ') + Math.round(settings.speed * 100) + '%';
  $('#cHand').textContent =
    settings.hand === 'both' ? '🙌 Both' : settings.hand === 'R' ? '👉 Right' : '👈 Left';
  $('#cHand').hidden = !!(s && (s.drill || s.sheet));
  $('#cLoop').textContent = G.loop ? `🔁 Bars ${G.loop.a}–${G.loop.b}` : '🔁 Loop';
  $('#cLoop').classList.toggle('on', !!G.loop);
  $('#cLoop').hidden = !!(s && s.gen);
  $('#bMic').classList.toggle('on', Mic.on);
  $('#hMic').hidden = !Mic.on;
  $('#bListen').hidden = !!(s && (s.drill || s.sheet) && !isEar());
  $('#bListen').title = isEar() ? 'Hear the note again' : 'Listen';
  $('#sMicBtn').textContent = Mic.on ? 'Turn off' : 'Turn on';
  $('#micStat').textContent = Mic.on
    ? 'Listening. Play a note to test.'
    : 'Works with any acoustic or digital piano.';
}
export function syncSettings() {
  $('#sSens').value = settings.micSens;
  $('#sOct').checked = settings.octTol;
  $('#sLabels').value = settings.labels;
  $('#sView').value = settings.view;
  $('#sHint').value = settings.hint;
  $('#sMode').value = settings.mode;
  $('#sSpeed').value = settings.speed;
  $('#sSpeedV').textContent = Math.round(settings.speed * 100) + '%';
  $('#sMet').checked = settings.metronome;
  $('#sSound').checked = settings.sound;
  $('#sPiano').value = settings.piano;
  $('#sGoal').value = String(settings.dailyGoal);
  $('#sAuto').checked = settings.autoSpeed;
  $('#sKeyChoice').checked = settings.keyChoices;
  $('#sAiKey').value = settings.aiKey || '';
  $('#sAiModel').value = settings.aiModel || '';
  $('#aiStat').textContent = settings.aiKey ? 'Key saved on this device' : 'No key yet';
  const P = state.piano;
  $('#tourStat').textContent = P.done
    ? `Done · ${P.notes || 0} notes heard · ${Math.abs(P.tune || 0) < 8 ? 'in tune' : (P.tune > 0 ? '+' : '') + P.tune + ' cents'} · ${P.timbre ? 'sound matched' : 'sound not matched yet'}`
    : 'Learn the keyboard and let OpenKeys tune itself to your piano (3 min)';
  $('#sTour').textContent = P.done ? 'Redo' : 'Start';
  $('#sLatAuto').checked = settings.latAuto;
  $('#latStat').textContent = latText();
  sampStat();
  syncUI();
}
export function practiceChanged() {
  save();
  G.playing = false;
  G.demo = false;
  keepAwake(false);
  if (G.song) {
    prepare(false);
    showStartMsg();
  }
  syncUI();
}
export function lvlPct(r) {
  return clamp(((20 * Math.log10(r + 1e-9) + 75) / 65) * 100, 0, 100);
}
export let hudC = {};
export function setT(id, v) {
  if (hudC[id] !== v) {
    hudC[id] = v;
    document.getElementById(id).textContent = v;
  }
}
export function hud(t) {
  if (!G.song) return;
  const prog =
    effMode() === 'wait' && !G.demo
      ? G.stepIdx / (G.steps.length || 1)
      : clamp((G.beat - G.loopStart) / (G.endBeat - G.loopStart || 1), 0, 1);
  const pw = (prog * 100).toFixed(1) + '%';
  if (hudC.pw !== pw) {
    hudC.pw = pw;
    $('#progFill').style.width = pw;
  }
  const att = G.hits + G.wrong + G.missed;
  setT('hAcc', att ? scoreNowLive() + '%' : '–');
  setT('hStreak', G.streak >= 3 ? '🔥 ' + G.streak : '');
  setT('bPlay', G.playing && !G.demo ? '❚❚' : '▶');
  if (Mic.on) {
    const pct = lvlPct(Mic.level).toFixed(0) + '%',
      th = lvlPct(Mic.thr()).toFixed(0) + '%';
    $('#lvl').style.width = pct;
    $('#lvlThr').style.left = th;
    setT('micNote', Mic.note != null ? nm(Mic.note) : '–');
    if (!$('#sSet').hidden) {
      $('#sLvl').style.width = pct;
      $('#sThr').style.left = th;
      setT('sNote', Mic.note != null ? `${nm(Mic.note)} (${Mic.cents > 0 ? '+' : ''}${Mic.cents}¢)` : '–');
    }
  } else if (!$('#sSet').hidden) {
    $('#sLvl').style.width = '0%';
    $('#sThr').style.left = lvlPct(Mic.thr()).toFixed(0) + '%';
    setT('sNote', 'mic off');
  }
  if (TOUR.on) {
    setT('hint', '');
    $('#hint').hidden = true;
    return;
  }
  let hint = '';
  const st = G.steps[G.stepIdx],
    names = () =>
      st.notes
        .filter(n => n.st === 0)
        .map(n => nm(n.m, { fl: n.fl }))
        .join(' + ');
  if (G.playing && !G.demo && isEar() && st)
    hint = hintsVisible(t) ? `It's ${names()}` : '👂 Listen, then play it · tap 👂 to hear it again';
  else if (G.playing && !G.demo && effMode() === 'wait' && G.waitSince && st) {
    const w = t - G.waitSince;
    if (G.song.drill) hint = hintsVisible(t) ? `It's ${names()}` : 'Which note is on the staff? Play it.';
    else if (w > 4000 && settings.hint !== 'never') hint = 'Play ' + names();
    if (w > 6000 && Mic.on && Mic.level < Mic.thr() && G.hits === 0)
      hint = 'Not hearing anything. Raise mic sensitivity in ⚙';
  } else if (G.demo && G.playing) hint = '👂 Listening… tap ▶ to stop';
  else if (G.playing && VB < G.loopStart && effMode() === 'play')
    hint = 'Get ready… ' + Math.ceil(G.loopStart - VB);
  setT('hint', hint);
  $('#hint').hidden = !hint;
}
export function scoreNowLive() {
  const den = effMode() === 'wait' ? G.hits + G.wrong : G.hits + G.wrong + G.missed;
  return den ? Math.round((100 * G.hits) / den) : 0;
}
