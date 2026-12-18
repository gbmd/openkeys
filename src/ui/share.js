// Share-a-song links (#s=...).
import { loadSong } from '../engine/engine.js';
import { addCustom, customSong } from '../state/progress.js';
import { state } from '../state/store.js';
import { toast } from './core.js';

export function b64e(s) {
  const by = new TextEncoder().encode(s);
  let bin = '';
  by.forEach(b => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64d(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s);
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
export function readHash() {
  const m = /[#&]s=([^&]+)/.exec(location.hash);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const o = JSON.parse(b64d(m[1]));
    if (!o.s) throw 0;
    const ex = state.custom.find(c => c.src === o.s);
    if (ex) loadSong(customSong(ex));
    else
      addCustom({
        title: o.t || 'Shared song',
        bpm: o.b || 90,
        beatsPerBar: o.m || 4,
        meter: o.ts,
        src: o.s,
      });
    toast('Shared song added to My songs');
    return true;
  } catch (e) {
    toast('That share link looks broken.');
    return false;
  }
}
