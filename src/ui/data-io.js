// Import (MIDI, MusicXML, text, JSON saves) and export of saves.
import { G, loadSong } from '../engine/engine.js';
import { parseMidi } from '../import/midi-file.js';
import { parseMusicXML, unzipScore } from '../import/musicxml.js';
import { parseNotation, stripHeader, toNotation } from '../music/notation.js';
import { mergeHistory } from '../state/history.js';
import { addCustom, customSong } from '../state/progress.js';
import { DEF, save, settings, state, today } from '../state/store.js';
import { closeSheets, practiceChanged, syncUI, toast } from './core.js';
import { download } from './files.js';
import { $ } from '../util.js';

export function exportSave() {
  download(
    `openkeys-save-${today()}.json`,
    JSON.stringify(
      {
        app: 'openkeys',
        v: 1,
        exported: new Date().toISOString(),
        settings: { ...settings, aiKey: undefined }, // the OpenRouter key never leaves this device
        progress: state.progress,
        custom: state.custom,
        stats: state.stats,
        badges: state.badges,
        adaptive: state.adaptive,
        history: state.history,
      },
      null,
      1,
    ),
    'application/json',
  );
}
export function importJson(j) {
  if (Array.isArray(j)) {
    let n = 0;
    for (const s of j) if (importSongObj(s, false)) n++;
    if (n) loadSong(customSong(state.custom[state.custom.length - 1]));
    toast(`Imported ${n} song(s)`);
    return;
  }
  if (j && (j.app === 'openkeys' || j.progress || j.custom)) {
    if (j.settings)
      for (const k of Object.keys(DEF))
        if (k in j.settings && k !== 'micOn' && k !== 'midi' && k !== 'aiKey') settings[k] = j.settings[k];
    let np = 0;
    for (const [k, v] of Object.entries(j.progress || {})) {
      const o = state.progress[k];
      state.progress[k] = o
        ? {
            best: Math.max(o.best, v.best || 0),
            stars: Math.max(o.stars, v.stars || 0),
            plays: Math.max(o.plays, v.plays || 0),
            last: Math.max(o.last || 0, v.last || 0),
          }
        : v;
      np++;
    }
    let nc = 0;
    for (const c of j.custom || []) {
      if (!c || !c.src) continue;
      const i = state.custom.findIndex(x => x.id === c.id);
      if (i >= 0) state.custom[i] = c;
      else state.custom.push(c);
      nc++;
    }
    if (j.stats) {
      const S = state.stats;
      S.practiceSec = Math.max(S.practiceSec, j.stats.practiceSec || 0);
      S.days = [...new Set([...S.days, ...(j.stats.days || [])])].sort();
      for (const [k, v] of Object.entries(j.stats.daily || {})) S.daily[k] = Math.max(S.daily[k] || 0, v);
      if (j.stats.goalDay > S.goalDay) S.goalDay = j.stats.goalDay;
    }
    for (const [k, v] of Object.entries(j.badges || {})) if (!state.badges[k]) state.badges[k] = v;
    if (j.history) mergeHistory(state, j.history);
    if (j.adaptive) state.adaptive.sight = Math.max(state.adaptive.sight || 1, j.adaptive.sight || 1);
    save();
    syncUI();
    if (G.song) practiceChanged();
    toast(`Save loaded: ${nc} song(s), ${np} progress entries`);
    return;
  }
  if (importSongObj(j, true)) return;
  throw new Error('unknown JSON format');
}
export function importSongObj(s, load) {
  if (!s || typeof s !== 'object') return false;
  let src = s.src;
  if (!src && Array.isArray(s.notes))
    src = toNotation(
      { title: s.title, bpm: s.bpm, beatsPerBar: s.beatsPerBar, meter: s.meter, notes: s.notes },
      true,
    );
  if (!src) return false;
  addCustom({ title: s.title, bpm: s.bpm, beatsPerBar: s.beatsPerBar, meter: s.meter, src }, load);
  if (load) toast(`Added "${s.title || 'song'}" to My songs`);
  return true;
}
export function addScore(song, base, what) {
  const title = song.title || base;
  addCustom({
    title,
    bpm: song.bpm,
    beatsPerBar: song.beatsPerBar,
    meter: song.meter,
    src: toNotation(song, true),
  });
  toast(`Imported "${title}" from ${what}: ${song.notes.length} notes`, 3500);
}
export async function importFiles(files) {
  for (const f of files) {
    const name = f.name.toLowerCase(),
      base = f.name.replace(/\.[^.]+$/, '');
    try {
      if (/\.(mid|midi)$/.test(name))
        addScore({ ...parseMidi(await f.arrayBuffer()), title: null }, base, 'MIDI');
      else if (/\.mxl$/.test(name))
        addScore(parseMusicXML(await unzipScore(await f.arrayBuffer())), base, 'MusicXML');
      else if (/\.(musicxml|xml)$/.test(name)) addScore(parseMusicXML(await f.text()), base, 'MusicXML');
      else {
        const txt = await f.text();
        if (/^\s*<\?xml|<score-partwise/.test(txt)) addScore(parseMusicXML(txt), base, 'MusicXML');
        else if (name.endsWith('.json') || /^\s*[[{]/.test(txt)) importJson(JSON.parse(txt));
        else {
          const p = parseNotation(txt);
          if (!p.notes.length) throw new Error('no notes found');
          addCustom({
            title: p.meta.title || base,
            bpm: p.meta.bpm || 90,
            beatsPerBar: p.meta.beatsPerBar || 4,
            meter: p.meta.meter,
            src: stripHeader(txt),
          });
          toast(`Added "${p.meta.title || base}" to My songs`);
        }
      }
    } catch (e) {
      toast(`Couldn't import ${f.name}: ${e.message || e}`, 4500);
    }
  }
  closeSheets();
}
$('#file').addEventListener('change', e => {
  importFiles([...e.target.files]);
  e.target.value = '';
});
export function pickFile() {
  return $('#file').click();
}
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => {
  e.preventDefault();
  if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]);
});
