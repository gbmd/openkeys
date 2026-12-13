// The practice sheet: daily goal, course path, song library, badges.
import { BADGES, CATS, COURSE } from '../content/course.js';
import { G, loadSong } from '../engine/engine.js';
import { allSongs, courseNext, dayStreak, findSong, starsOf } from '../state/progress.js';
import { dayKeyAgo, settings, state, today } from '../state/store.js';
import { openCoach } from './coach.js';
import { closeSheets, keepSafe, songTitle } from './core.js';
import { pickFile } from './data-io.js';
import { openEditor } from './editor.js';
import { download, fileName } from './files.js';
import { tourStart } from './tour.js';
import { $ } from '../util.js';

export let libTab = 'course';
export function setLibTab(t) {
  libTab = t;
}
export function songItem(s, opts = {}) {
  const it = document.createElement('div');
  it.className = 'item' + (G.song && G.song.id === s.id ? ' cur' : '');
  const p = state.progress[s.id];
  if (opts.icon) {
    const ic = document.createElement('span');
    ic.className = 'ico ' + opts.icon[1];
    ic.textContent = opts.icon[0];
    it.appendChild(ic);
  }
  const tx = document.createElement('div');
  tx.className = 't';
  tx.innerHTML = '<b></b><small></small>';
  it.appendChild(tx);
  tx.querySelector('b').textContent = songTitle(s);
  const kind = s.gen
    ? s.gen.type === 'ear'
      ? 'Ear training'
      : s.gen.type === 'sight'
        ? 'Sight-reading'
        : 'Note reading'
    : 'Level ' +
      s.level +
      ' · ' +
      s.bpm +
      ' bpm' +
      (s.notes.some(n => n.h === 'L') && s.notes.some(n => n.h === 'R') ? ' · 2 hands' : '');
  tx.querySelector('small').textContent =
    (opts.cat ? s.cat + ' · ' : '') + kind + (p ? ` · best ${p.best}%` : '');
  const st = document.createElement('span');
  st.className = 'st';
  st.textContent = p ? '★'.repeat(p.stars) + '☆'.repeat(3 - p.stars) : '';
  it.appendChild(st);
  if (opts.tools) {
    if (!s.gen) {
      const b = document.createElement('button');
      b.textContent = '✎';
      b.title = s.custom ? 'Edit' : 'Edit a copy';
      b.onclick = e => {
        e.stopPropagation();
        openEditor(s);
      };
      it.appendChild(b);
    }
    if (s.custom) {
      const b = document.createElement('button');
      b.textContent = '⤓';
      b.title = 'Export .txt';
      b.onclick = e => {
        e.stopPropagation();
        download(
          fileName(s.title) + '.txt',
          `title: ${s.title}\nbpm: ${s.bpm}\nbeats: ${s.beatsPerBar}\n\n${s.src}\n`,
        );
      };
      it.appendChild(b);
    }
  }
  it.onclick = () => {
    loadSong(s);
    closeSheets();
  };
  return it;
}
// Adds "Keep my progress safe" to the row, only when the browser has not granted persistence yet.
// Runs in the background: the sheet renders without waiting for the check.
async function addKeepSafeButton(cr) {
  if (!navigator.storage || !navigator.storage.persisted) return;
  let ok = true;
  try {
    ok = await navigator.storage.persisted();
  } catch (e) {}
  if (ok || cr.querySelector('#keepSafe')) return;
  const b = document.createElement('button');
  b.id = 'keepSafe';
  b.textContent = '💾 Keep my progress safe';
  b.onclick = async () => {
    b.disabled = true;
    const done = await keepSafe();
    if (done) b.remove();
    else b.disabled = false;
  };
  cr.appendChild(b);
}
export function renderLib() {
  const sec = state.stats.daily[today()] || 0,
    goal = settings.dailyGoal * 60,
    pct = Math.min(100, Math.round((sec / goal) * 100)),
    st = dayStreak();
  let bars = '',
    mx = goal,
    tot = 0;
  const vals = [];
  for (let i = 13; i >= 0; i--) {
    const v = state.stats.daily[dayKeyAgo(i)] || 0;
    vals.push(v);
    mx = Math.max(mx, v);
    tot += v;
  }
  for (const v of vals)
    bars += `<i class="${v >= goal ? 'g' : ''}" style="height:${Math.max(4, Math.round((v / mx) * 100))}%"></i>`;
  $('#today').innerHTML =
    `<div class="ring" style="--p:${pct}"><b>${Math.floor(sec / 60)}/${settings.dailyGoal}<br><small>min today</small></b></div><div style="flex:1;min-width:0"><b>${st ? `🔥 ${st}-day streak` : 'Play today to start a streak'}</b><div class="chart">${bars}</div><div class="muted">Last 14 days · ${Math.round(tot / 60)} min · ${Math.round(state.stats.practiceSec / 60)} min all-time</div></div>`;
  const cr = $('#contRow');
  cr.innerHTML = '';
  if (!state.piano.done) {
    const b = document.createElement('button');
    b.className = 'pri';
    b.style.flex = '1';
    b.textContent = '🎹 Meet your piano (start here)';
    b.onclick = tourStart;
    cr.appendChild(b);
  }
  const nx = courseNext();
  const ns = nx && findSong(nx);
  if (ns) {
    const b = document.createElement('button');
    b.className = 'pri';
    b.style.flex = '1';
    b.textContent = `▶ Continue course: ${ns.title}`;
    b.onclick = () => {
      loadSong(ns);
      closeSheets();
    };
    cr.appendChild(b);
  }
  const cb = document.createElement('button');
  cb.textContent = '🤖 Coach check-in';
  cb.onclick = () => openCoach('checkin');
  cr.appendChild(cb);
  addKeepSafeButton(cr);
  document
    .querySelectorAll('#libTabs button')
    .forEach(b => b.classList.toggle('on', b.dataset.tab === libTab));
  const el = $('#libBody');
  el.innerHTML = '';
  if (libTab === 'course') {
    const done = COURSE.filter(id => starsOf(id) > 0).length;
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = `${done} of ${COURSE.length} steps done. Get at least one star (60%) to tick a step off. You can play anything at any time.`;
    el.appendChild(p);
    const wrap = document.createElement('div');
    wrap.className = 'path';
    el.appendChild(wrap);
    COURSE.forEach((id, i) => {
      const s = findSong(id);
      if (!s) return;
      const ok = starsOf(id) > 0;
      wrap.appendChild(
        songItem(s, {
          icon: ok ? ['✓', 'done'] : id === nx ? ['▶', 'next'] : [String(i + 1), ''],
          cat: true,
        }),
      );
    });
  } else if (libTab === 'all') {
    const row = document.createElement('div');
    row.className = 'row';
    const b1 = document.createElement('button');
    b1.className = 'pri';
    b1.textContent = '+ New song';
    b1.onclick = () => openEditor(null);
    const b2 = document.createElement('button');
    b2.textContent = 'Import (.musicxml .mxl .mid .txt)';
    b2.onclick = pickFile;
    row.append(b1, b2);
    el.appendChild(row);
    const songs = allSongs();
    for (const c of CATS) {
      const list = songs.filter(s => s.cat === c);
      const h = document.createElement('h4');
      h.textContent = c;
      el.appendChild(h);
      if (!list.length) {
        const p = document.createElement('p');
        p.className = 'muted';
        p.textContent =
          'Nothing here yet. Write a song with "+ New song", or import sheet music from MuseScore (MusicXML) or a MIDI file.';
        el.appendChild(p);
        continue;
      }
      for (const s of list) el.appendChild(songItem(s, { tools: true }));
    }
  } else {
    const n = BADGES.filter(b => state.badges[b[0]]).length;
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = `${n} of ${BADGES.length} badges`;
    el.appendChild(p);
    const g = document.createElement('div');
    g.className = 'badges';
    el.appendChild(g);
    for (const [id, e, name, desc] of BADGES) {
      const d = document.createElement('div');
      d.className = 'badge' + (state.badges[id] ? '' : ' off');
      d.innerHTML = '<div class="e"></div><b></b><span></span>';
      d.querySelector('.e').textContent = e;
      d.querySelector('b').textContent = name;
      d.querySelector('span').textContent = desc;
      g.appendChild(d);
    }
  }
}
document.querySelectorAll('#libTabs button').forEach(
  b =>
    (b.onclick = () => {
      libTab = b.dataset.tab;
      renderLib();
      $('#sLib .panel').scrollTop = 0;
    }),
);
