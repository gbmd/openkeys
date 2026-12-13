// Hands-free choices: dialog buttons ("Again", "Next", ...) get a piano key. Playing that key
// (on the real piano via mic or MIDI, or on screen) presses the button.
import { settings, state } from '../state/store.js';
import { Mic } from '../audio/mic.js';
import { AC } from '../audio/sound.js';
import { FFT } from '../audio/dsp.js';
import { notePresent } from '../audio/detector.js';
import { nm } from '../music/notes.js';
import { now } from '../util.js';

// keys for the 1st, 2nd and 3rd button: well apart, so the mic can't mix them up
const KEYS = [60, 64, 67];
const ARM_DELAY = 700; // ignore notes still ringing when a dialog appears

// separate sets for the message box and for sheets (results), so one never clears the other
export const choice = { sets: { msg: [], sheet: [] }, at: 0 };
const activeSet = () =>
  document.querySelector('.sheet:not([hidden])') ? choice.sets.sheet : choice.sets.msg;

export function armChoices(buttons, where = 'msg') {
  disarmChoices(where);
  if (!settings.keyChoices) return;
  const set = buttons
    .filter(b => b && !b.hidden)
    .slice(0, KEYS.length)
    .map((el, i) => ({ el, m: KEYS[i] }));
  choice.sets[where] = set;
  choice.at = now();
  for (const c of set) {
    const cap = document.createElement('span');
    cap.className = 'keycap';
    cap.textContent = '🎹 ' + nm(c.m, { oct: false });
    cap.title = `Play ${nm(c.m)} on your piano`;
    c.el.appendChild(cap);
  }
}
export function disarmChoices(where = 'msg') {
  for (const c of choice.sets[where]) c.el.querySelectorAll('.keycap').forEach(k => k.remove());
  choice.sets[where] = [];
}
function armed() {
  const set = activeSet();
  return set.length && set.some(c => c.el.isConnected && c.el.offsetParent !== null) ? set : null;
}
/** Notes the microphone should listen for while a choice is open (any of three octaves). */
export function choiceExpected() {
  const set = armed();
  return set ? set.flatMap(c => [c.m - 12, c.m, c.m + 12]) : null;
}
/** Keys to light up on the on-screen keyboard. */
export function choiceKeys() {
  const set = armed();
  return set ? set.map(c => ({ m: c.m, h: 'X' })) : [];
}
/** Called for every played note while nothing is being practised. Returns true if it pressed a button. */
export function choiceNote(m, src, via) {
  const set = armed();
  if (!set || now() - choice.at < ARM_DELAY) return false;
  if (src === 'mic' && via !== 'expect') return false; // only trust notes the detector verified
  const c = set.find(c => (((m - c.m) % 12) + 12) % 12 === 0);
  if (!c) return false;
  // The mic is stricter here than while practising: a glass put down or a bump must not press a button.
  // The note has to be clearly louder than the normal threshold and still sound like that note a moment later.
  if (src === 'mic' && Mic.level < Mic.thr() * MIC_LOUDER) return false;
  const el = c.el;
  el.classList.add('picked');
  choice.at = now() + 10000; // one press per dialog
  setTimeout(
    () => {
      if (src === 'mic' && !stillSounding(m)) {
        el.classList.remove('picked');
        choice.at = now() - ARM_DELAY; // not confirmed: listen again
        return;
      }
      el.classList.remove('picked');
      el.click();
    },
    src === 'mic' ? CONFIRM_MS : 180,
  );
  return true;
}
const MIC_LOUDER = 2; // about 6 dB above the practice threshold
const CONFIRM_MS = 260;
function stillSounding(m) {
  if (!Mic.on || Mic.level < Mic.thr() * 1.4) return false;
  const tune = (state.piano && state.piano.tune) || 0;
  return notePresent(Mic.spectrum(), AC.sampleRate / FFT.N, m, tune, 0.55).ok;
}
