// The Coach sheet: asks the AI coach about the last run (or a check-in over recent pieces) and shows
// the answer with buttons that start loops, open pieces, save exercises and change practice settings.
import { buildCatalog, buildCheckinReport, buildRunReport } from '../coach/report.js';
import {
  DEFAULT_MODEL,
  MAX_FOLLOWUPS,
  askCoach,
  askFollowup,
  buildFollowupMessages,
  buildMessages,
  extractAction,
} from '../coach/openrouter.js';
import { describeMedia, turnContent } from '../coach/attach.js';
import { makeChips } from './coach-attach.js';
import { clampText, validateAction, validateCoach } from '../coach/validate.js';
import { BUILTIN } from '../content/songs.js';
import { COURSE } from '../content/course.js';
import { G, loadSong, setLoop } from '../engine/engine.js';
import { addCustom, allSongs, courseNext, dayStreak, findSong, starsOf } from '../state/progress.js';
import { dayKeyAgo, save, settings, state } from '../state/store.js';
import { closeSheets, openSheet, practiceChanged, syncSettings, syncUI, toast } from './core.js';
import { armChoices, disarmChoices } from './key-choice.js';
import { $ } from '../util.js';

let token = 0,
  ctl = null,
  fctl = null,
  conv = null; // follow-up chat of the open sheet (memory only): { report, ctx, first, turns, busy }
const CHIPS = ['Why?', 'Give me an easier exercise', 'What should I practise next?'];

export function hasKey() {
  return !!(settings.aiKey && settings.aiKey.trim());
}
export function playerInfo() {
  return {
    courseDone: COURSE.filter(id => starsOf(id) > 0).length,
    courseTotal: COURSE.length,
    streakDays: dayStreak(),
    minutesTotal: Math.round(state.stats.practiceSec / 60),
  };
}
export function barsOf(id) {
  if (G.lastRun && G.lastRun.songId === id) return G.lastRun.bars;
  const s = findSong(id);
  if (!s || s.gen || !s.notes.length) return null;
  return Math.max(1, Math.ceil(s.notes.reduce((a, n) => Math.max(a, n.t + n.d), 0) / s.beatsPerBar - 1e-6));
}
export function makeReport(kind) {
  const catalog = buildCatalog(BUILTIN);
  if (kind === 'run') {
    const run = G.lastRun;
    return buildRunReport({
      run,
      player: playerInfo(),
      labels: settings.labels,
      history: state.history[run.songId] || [],
      catalog,
    });
  }
  const titles = Object.fromEntries(allSongs().map(s => [s.id, s.title]));
  const nx = courseNext() && findSong(courseNext());
  return buildCheckinReport({
    player: playerInfo(),
    labels: settings.labels,
    history: state.history,
    progress: state.progress,
    titles,
    week: Array.from({ length: 7 }, (_, i) => (state.stats.daily[dayKeyAgo(6 - i)] || 0) / 60),
    goal: settings.dailyGoal,
    next: nx ? { id: nx.id, title: nx.title } : null,
    catalog,
  });
}
function explainNoKey() {
  openSheet('sSet');
  const hint = $('#aiHint');
  hint.classList.add('flash');
  hint.textContent =
    'To use the coach, paste an OpenRouter key below (free to create at openrouter.ai/keys; models cost a few cents or less per question, some are free). Nothing is sent until you press "Ask the coach".';
  $('#aiSec').scrollIntoView({ block: 'start' });
  setTimeout(() => $('#sAiKey').focus({ preventScroll: true }), 50);
}
export function openCoach(kind) {
  if (!hasKey()) return explainNoKey();
  if (kind === 'run' && !G.lastRun) return toast('Play a piece first, then ask the coach.');
  if (kind === 'checkin' && !Object.keys(state.history).length)
    return toast('Play a few pieces first, then the coach can look back at them.');
  const my = ++token;
  if (ctl) ctl.abort();
  ctl = new AbortController();
  resetChat();
  disarmChoices('sheet');
  const report = makeReport(kind);
  $('#coachJson').textContent = JSON.stringify(report, null, 1);
  $('#coachSys').textContent = buildMessages(report)[0].content;
  $('#coachSent').open = false;
  const body = $('#coachBody');
  body.innerHTML = '<div class="spin"><i></i><span>The coach is looking at your playing…</span></div>';
  $('#sCoach').hidden = false;
  const ctx = {
    hasSong: id => !!findSong(id),
    barsOf,
    currentId: kind === 'run' ? G.lastRun.songId : null,
    kind,
  };
  askCoach({
    key: settings.aiKey.trim(),
    model: (settings.aiModel || '').trim() || DEFAULT_MODEL,
    report,
    referer: location.origin + location.pathname,
    signal: ctl.signal,
  })
    .then(raw => {
      if (my !== token) return;
      const v = validateCoach(raw, ctx);
      if (!v.data) throw new Error('The coach did not say anything I can use. Try again.');
      render(body, v.data);
      startChat(report, ctx, raw);
    })
    .catch(e => {
      if (my !== token || (e && e.code === 'abort')) return;
      renderError(body, e && e.message ? e.message : 'Something went wrong.', kind);
    });
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function renderError(body, msg, kind) {
  body.innerHTML = '';
  body.appendChild(el('div', 'coach-err', msg));
  const row = el('div', 'row');
  const retry = el('button', 'pri', 'Try again');
  retry.onclick = () => openCoach(kind);
  const set = el('button', null, 'Settings');
  set.onclick = () => openSheet('sSet');
  row.append(retry, set);
  body.appendChild(row);
}
function render(body, d) {
  body.innerHTML = '';
  if (d.summary) body.appendChild(el('p', 'coach-sum', d.summary));
  if (d.strengths && d.strengths.length) {
    body.appendChild(el('h4', null, 'Going well'));
    const ul = el('ul', 'coach-list');
    for (const s of d.strengths) ul.appendChild(el('li', null, s));
    body.appendChild(ul);
  }
  if (d.focus && d.focus.length) {
    body.appendChild(el('h4', null, 'Work on'));
    for (const f of d.focus) {
      const c = el('div', 'coach-card');
      c.appendChild(el('b', null, f.title));
      if (f.why) c.appendChild(el('p', null, f.why));
      if (f.how) c.appendChild(el('p', 'how', f.how));
      body.appendChild(c);
    }
  }
  if (d.actions && d.actions.length) {
    body.appendChild(el('h4', null, 'Try it now'));
    const row = el('div', 'row');
    for (const a of d.actions) row.appendChild(actionButton(a, a === d.actions[0] ? 'pri' : null));
    body.appendChild(row);
  }
  if (d.encouragement) body.appendChild(el('p', 'muted', d.encouragement));
}
function actionButton(a, cls) {
  const b = el('button', cls, actionIcon(a) + ' ' + a.label);
  b.dataset.action = a.type;
  b.onclick = () => runAction(a, b);
  return b;
}
function actionIcon(a) {
  return { loop: '🔁', song: '🎵', exercise: '✏️', settings: '⚙' }[a.type];
}
function applyPractice(a) {
  if (a.mode) settings.mode = a.mode;
  if (a.speed != null) settings.speed = a.speed;
  save();
  syncUI();
}
export function runAction(a, btn) {
  if (a.type === 'loop') {
    closeSheets();
    if (!G.song || G.song.id !== a.id) loadSong(findSong(a.id));
    applyPractice(a);
    setLoop(a.bars[0], a.bars[1], true);
    toast(`🔁 Bars ${a.bars[0]}–${a.bars[1]}` + (a.speed ? ` at ${Math.round(a.speed * 100)}%` : ''), 2400);
  } else if (a.type === 'song') {
    closeSheets();
    loadSong(findSong(a.id));
  } else if (a.type === 'exercise') {
    closeSheets();
    addCustom({ title: a.title, bpm: a.bpm, beatsPerBar: 4, src: a.src }, true);
    toast(`Saved "${a.title}" to My songs`, 3000);
  } else if (a.type === 'settings') {
    applyPractice(a);
    if (G.song) practiceChanged();
    if (btn) {
      btn.classList.add('done');
      btn.textContent = '✓ ' + a.label;
    }
    toast('Practice settings updated', 1800);
  }
}
function closeCoach() {
  token++;
  if (ctl) ctl.abort();
  ctl = null;
  resetChat();
  // back to the results sheet underneath: its piano-key choices work again
  if (!$('#sRes').hidden) armChoices([$('#rRetry'), $('#rNext'), $('#rLoop')], 'sheet');
}
// ---- follow-up chat: in memory only, bounded to MAX_FOLLOWUPS questions per sheet
function resetChat() {
  if (fctl) fctl.abort();
  fctl = null;
  conv = null;
  $('#coachChat').hidden = true;
  $('#coachMsgs').innerHTML = '';
  $('#coachFollowBox').hidden = true;
  $('#coachFollow').textContent = '';
}
function startChat(report, ctx, first) {
  conv = {
    report,
    ctx,
    first,
    turns: [],
    busy: false,
    log: [],
    chips: makeChips(ctx.kind, report),
    on: new Set(),
  };
  renderAttach();
  const chips = $('#coachChips');
  chips.innerHTML = '';
  for (const t of CHIPS) {
    const b = el('button', null, t);
    b.type = 'button';
    b.onclick = () => ask(t);
    chips.appendChild(b);
  }
  chips.hidden = false;
  $('#coachQ').value = '';
  $('#coachLimit').hidden = true;
  $('#coachForm').hidden = false;
  setBusy(false);
  $('#coachChat').hidden = false;
}
function renderAttach() {
  const row = $('#coachAttach');
  row.innerHTML = '';
  for (const c of conv.chips) {
    const b = el('button', conv.on.has(c.id) ? 'on' : null, `${c.icon} ${c.label} · ${c.size}`);
    b.type = 'button';
    b.dataset.attach = c.id;
    b.setAttribute('aria-pressed', conv.on.has(c.id));
    b.onclick = () => {
      conv.on.has(c.id) ? conv.on.delete(c.id) : conv.on.add(c.id);
      renderAttach();
    };
    row.appendChild(b);
  }
  $('#coachAttachBox').hidden = !conv.chips.length;
  const hints = conv.chips.filter(c => conv.on.has(c.id) && c.hint).map(c => c.hint);
  $('#coachAttachNote').textContent = hints.join(' ');
}
function setBusy(on) {
  if (conv) conv.busy = on;
  const b = $('#coachSend');
  b.textContent = on ? 'Stop' : 'Send';
  b.classList.toggle('pri', !on);
  $('#coachQ').disabled = false;
}
function bubble(cls, text) {
  const m = el('div', 'cmsg ' + cls, text);
  $('#coachMsgs').appendChild(m);
  m.scrollIntoView({ block: 'nearest' });
  return m;
}
function showSent() {
  if (!conv) return;
  // what actually went out, as it went out (attachments described instead of their base64 payload)
  $('#coachFollow').textContent = JSON.stringify(describeMedia(conv.log), null, 1);
  $('#coachFollowBox').hidden = !conv.log.length;
}
function ask(text) {
  const c = conv;
  text = clampText(text, 300);
  if (!c || c.busy || !text) return;
  if (c.turns.filter(t => t.role === 'user').length >= MAX_FOLLOWUPS) return;
  const used = c.chips.filter(x => c.on.has(x.id));
  const extras = {},
    media = [];
  for (const x of used) {
    const b = x.build();
    Object.assign(extras, b.extras || {});
    media.push(...(b.media || []));
  }
  c.turns.push({ role: 'user', content: turnContent(text, extras, media) });
  c.log.push(c.turns[c.turns.length - 1]);
  c.on = new Set();
  renderAttach();
  $('#coachChips').hidden = true;
  $('#coachQ').value = '';
  const me = bubble('me', text);
  if (used.length) me.appendChild(el('small', 'att', '📎 ' + used.map(x => x.label).join(', ')));
  const wait = bubble('bot', '');
  wait.innerHTML = '<div class="spin"><i></i><span>Thinking…</span></div>';
  showSent();
  setBusy(true);
  fctl = new AbortController();
  const my = fctl;
  askFollowup({
    key: settings.aiKey.trim(),
    model: (settings.aiModel || '').trim() || DEFAULT_MODEL,
    messages: buildFollowupMessages(c.report, c.first, c.turns),
    referer: location.origin + location.pathname,
    signal: my.signal,
  })
    .then(raw => {
      if (conv !== c) return;
      const { text: reply, action } = extractAction(raw);
      const a = action && validateAction(action, c.ctx);
      wait.textContent = reply || (a ? 'Here is something to try:' : '…');
      c.turns.push({ role: 'assistant', content: raw.trim() });
      c.log.push(c.turns[c.turns.length - 1]);
      if (a) wait.appendChild(actionButton(a, 'pri'));
      wait.scrollIntoView({ block: 'nearest' });
    })
    .catch(e => {
      if (conv !== c) return;
      // the question was not answered: take it back so that it can be sent again
      c.turns.pop();
      c.log.pop();
      c.on = new Set(used.map(x => x.id));
      renderAttach();
      wait.className = 'cmsg bot err';
      wait.textContent =
        e && e.code === 'abort' ? 'Stopped.' : e && e.message ? e.message : 'Something went wrong.';
      $('#coachQ').value = text;
    })
    .finally(() => {
      if (conv !== c) return;
      showSent();
      setBusy(false);
      const done = c.turns.filter(t => t.role === 'user').length >= MAX_FOLLOWUPS;
      $('#coachForm').hidden = done;
      $('#coachLimit').hidden = !done;
    });
}
$('#coachForm').addEventListener('submit', e => {
  e.preventDefault();
  if (conv && conv.busy) {
    if (fctl) fctl.abort();
    return;
  }
  ask($('#coachQ').value);
});
$('#sCoach').addEventListener('click', e => {
  if (e.target === $('#sCoach') || e.target.closest('.x')) closeCoach();
});
$('#rCoach').onclick = () => openCoach('run');
$('#sAiKey').oninput = e => {
  settings.aiKey = e.target.value.trim();
  $('#aiStat').textContent = settings.aiKey ? 'Key saved on this device' : 'No key yet';
  save();
};
$('#sAiModel').onchange = e => {
  settings.aiModel = e.target.value.trim() || DEFAULT_MODEL;
  e.target.value = settings.aiModel;
  save();
};
$('#sAiRemove').onclick = () => {
  settings.aiKey = '';
  save();
  syncSettings();
  toast('Key removed from this device');
};
