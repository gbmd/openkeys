// Loop-a-section sheet and tempo trainer toggle.
import { G, clearLoop, pause, setLoop } from '../engine/engine.js';
import { save, settings } from '../state/store.js';
import { openSheet, syncUI, toast } from './core.js';
import { $, clamp } from '../util.js';

export function openLoop() {
  if (!G.song || G.song.gen) return;
  if (G.playing) pause();
  const cur = clamp(Math.floor(Math.max(0, G.beat) / G.song.beatsPerBar) + 1, 1, G.bars);
  $('#lpBars').textContent = G.bars;
  $('#lpA').max = $('#lpB').max = G.bars;
  $('#lpA').value = G.loop ? G.loop.a : cur;
  $('#lpB').value = G.loop ? G.loop.b : Math.min(G.bars, cur + 1);
  $('#lpAuto').checked = settings.autoSpeed;
  $('#lpClear').hidden = !G.loop;
  openSheet('sLoop');
}
export function setAutoSpeed(on) {
  settings.autoSpeed = on;
  if (on && settings.speed > 0.6) settings.speed = 0.6;
  save();
  syncUI();
  if (on) toast('Tempo trainer on: starting at 60%');
}
$('#lpGo').onclick = () =>
  setLoop(
    clamp(Math.round(+$('#lpA').value || 1), 1, G.bars),
    clamp(Math.round(+$('#lpB').value || 1), 1, G.bars),
    true,
  );
$('#lpClear').onclick = clearLoop;
$('#lpAuto').onchange = e => setAutoSpeed(e.target.checked);
