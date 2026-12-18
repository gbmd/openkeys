// Song editor: validation, preview, transpose, save, share.
import { playNotes, previewNodes, stopPreview } from '../audio/sound.js';
import { BUILTIN } from '../content/songs.js';
import { G, loadSong } from '../engine/engine.js';
import { parseMeter } from '../music/meter.js';
import { fmtDur, parseNotation, stripHeader, toNotation } from '../music/notation.js';
import { isBlack } from '../music/notes.js';
import { addCustom, customSong } from '../state/progress.js';
import { save, state } from '../state/store.js';
import { closeSheets, openSheet, toast } from './core.js';
import { download, fileName } from './files.js';
import { b64e } from './share.js';
import { $, clamp } from '../util.js';

export let edId = null;
export function openEditor(s) {
  edId = s && s.custom ? s.id : null;
  $('#edTitle').value = s ? (s.custom ? s.title : s.title + ' (my copy)') : 'My song';
  $('#edBpm').value = s ? s.bpm : 90;
  setEdMeter(s ? s.meter : '4/4');
  $('#edSrc').value = s
    ? s.src
      ? stripHeader(s.src)
      : toNotation(s, true)
    : '// One note per word. Middle C = C4. ":2" = 2 beats.\nC4 D4 E4 F4 | G4:2 G4:2 | A4 A4 A4 A4 | G4:4';
  $('#edDelete').hidden = !edId;
  edValidate();
  openSheet('sEd');
}
/** Selects a time signature; adds it to the list when the song has an unusual one. */
function setEdMeter(m) {
  const el = $('#edMeter');
  if (![...el.options].some(o => o.value === m)) el.add(new Option(m, m));
  el.value = m;
}
function edBeatsPerBar() {
  return parseMeter($('#edMeter').value).beats;
}
export function edParse() {
  return parseNotation($('#edSrc').value);
}
export function edValidate() {
  const p = edParse(),
    el = $('#edStatus');
  const beats = p.notes.reduce((a, n) => Math.max(a, n.t + n.d), 0);
  if (p.errors.length) {
    el.className = 'err';
    el.textContent = `⚠ Can't read: ${p.errors.slice(0, 6).join('  ')}${p.errors.length > 6 ? ' …' : ''}`;
  } else if (!p.notes.length) {
    el.className = 'err';
    el.textContent = 'No notes yet.';
  } else {
    el.className = '';
    el.textContent = `✓ ${p.notes.length} notes · ${fmtDur(beats)} beats · ${Math.round((beats * 60) / (+$('#edBpm').value || 90))} seconds`;
  }
  return p;
}
export function edTranspose(k) {
  const p = edParse();
  if (!p.notes.length) return;
  const ns = p.notes.map(n => {
    const m = clamp(n.m + k, 21, 108);
    const o = { ...n, m };
    delete o.fl;
    if (k < 0 && isBlack(m)) o.fl = true;
    return o;
  });
  $('#edSrc').value = toNotation({ notes: ns, beatsPerBar: edBeatsPerBar() }, true);
  edValidate();
}
$('#edSrc').addEventListener('input', edValidate);
$('#edBpm').addEventListener('input', edValidate);
$('#edUp').onclick = () => edTranspose(1);
$('#edDown').onclick = () => edTranspose(-1);
$('#edPreview').onclick = e => {
  if (previewNodes) {
    stopPreview();
    return;
  }
  const p = edParse();
  if (p.notes.length) playNotes(p.notes, 60 / (+$('#edBpm').value || 90), e.currentTarget);
};
$('#edSave').onclick = () => {
  const p = edValidate();
  if (!p.notes.length) {
    toast('Add some notes first.');
    return;
  }
  const o = {
    title: $('#edTitle').value.trim() || 'My song',
    bpm: clamp(Math.round(+$('#edBpm').value || 90), 20, 300),
    beatsPerBar: edBeatsPerBar(),
    meter: $('#edMeter').value,
    src: $('#edSrc').value.trim(),
  };
  if (edId) {
    const c = state.custom.find(c => c.id === edId);
    Object.assign(c, o);
    save();
    loadSong(customSong(c));
  } else addCustom(o);
  closeSheets();
  toast(p.errors.length ? 'Saved. Some words were skipped.' : 'Saved to My songs');
};
$('#edExport').onclick = () =>
  download(
    fileName($('#edTitle').value) + '.txt',
    `title: ${$('#edTitle').value}\nbpm: ${$('#edBpm').value}\nmeter: ${$('#edMeter').value}\n\n${$('#edSrc').value}\n`,
  );
$('#edShare').onclick = async () => {
  const o = {
    t: $('#edTitle').value,
    b: +$('#edBpm').value,
    m: edBeatsPerBar(),
    ts: $('#edMeter').value,
    s: $('#edSrc').value.trim(),
  };
  const url = location.href.split('#')[0] + '#s=' + b64e(JSON.stringify(o));
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. Anyone opening it gets this song.');
  } catch (e) {
    prompt('Copy this link:', url);
  }
};
$('#edDelete').onclick = () => {
  if (!edId || !confirm('Delete this song?')) return;
  state.custom = state.custom.filter(c => c.id !== edId);
  delete state.progress[edId];
  save();
  if (G.song && G.song.id === edId) loadSong(BUILTIN[0]);
  closeSheets();
  toast('Deleted');
};
