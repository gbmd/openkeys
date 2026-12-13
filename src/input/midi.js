// Web MIDI keyboard input.
import { noteOff, noteOn } from '../engine/engine.js';
import { save, settings } from '../state/store.js';
import { toast } from '../ui/core.js';
import { $ } from '../util.js';

export async function connectMidi(quiet) {
  if (!navigator.requestMIDIAccess) {
    if (!quiet) toast('This browser has no Web MIDI. Use Chrome or Edge.');
    $('#midiStat').textContent = 'Not supported in this browser (try Chrome or Edge).';
    return;
  }
  try {
    const acc = await navigator.requestMIDIAccess();
    const hook = () => {
      let n = 0,
        names = [];
      acc.inputs.forEach(inp => {
        inp.onmidimessage = onMidi;
        n++;
        names.push(inp.name);
      });
      $('#midiStat').textContent = n ? 'Connected: ' + names.join(', ') : 'No MIDI device found. Plug it in.';
      $('#sMidi').textContent = n ? 'Connected ✓' : 'Connect';
      if (n && !quiet) toast('🎹 MIDI connected: ' + names[0]);
    };
    hook();
    acc.onstatechange = hook;
    settings.midi = true;
    save();
  } catch (e) {
    if (!quiet) toast('MIDI access was not allowed.');
  }
}
export function onMidi(e) {
  const [st, d1, d2] = e.data,
    c = st & 0xf0;
  if (c === 0x90 && d2 > 0) noteOn(d1, 'midi', d2 / 127);
  else if (c === 0x80 || (c === 0x90 && d2 === 0)) noteOff(d1, 'midi');
}
