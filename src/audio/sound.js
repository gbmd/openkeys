// Audio output: AudioContext, synth, the piano-matched synth, grand piano samples, metronome click, previews.
import { Mic } from './mic.js';
import { playMatched } from './piano-synth.js';
import { isModel } from './timbre.js';
import { freqOf } from '../music/notes.js';
import { settings, state } from '../state/store.js';
import { now } from '../util.js';

export let AC = null;
export let master = null;
export function ensureAudio() {
  if (!AC) {
    const C = window.AudioContext || window.webkitAudioContext;
    AC = new C({ latencyHint: 'interactive' });
    master = AC.createGain();
    master.gain.value = 0.55;
    const comp = AC.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(AC.destination);
  }
  if (AC.state === 'suspended') AC.resume();
  if (settings.piano === 'real') loadSamples();
}
export const SAMP = { buf: new Map(), state: 'idle', total: 0 };
export const SAMP_URL = 'https://tonejs.github.io/audio/salamander/';
export function sampleList() {
  const out = [[21, 'A0']];
  for (let o = 1; o <= 7; o++)
    for (const [n, k] of [
      ['C', 0],
      ['Ds', 3],
      ['Fs', 6],
      ['A', 9],
    ])
      out.push([(o + 1) * 12 + k, n + o]);
  out.push([108, 'C8']);
  return out;
}
export function sampStat() {
  const el = document.getElementById('pianoStat');
  if (!el) return;
  el.textContent =
    settings.piano === 'mine'
      ? isModel(state.piano.timbre)
        ? `Matched to your piano (${state.piano.timbre.n.length} notes analysed) ✓`
        : state.piano.done
          ? "Run 'Set up my piano' again to match your piano's sound. Until then: simple synth."
          : 'Not set up yet. Run "Set up my piano" above. Until then: simple synth.'
      : settings.piano !== 'real'
        ? 'Lightweight, works offline'
        : SAMP.state === 'idle'
          ? 'Downloads about 3 MB the first time a sound plays'
          : SAMP.state === 'loading'
            ? `Loading… ${SAMP.buf.size}/${SAMP.total}`
            : SAMP.state === 'ready'
              ? 'Ready ✓'
              : 'Could not download (offline?). Using the simple synth.';
}
export async function loadSamples() {
  if (SAMP.state !== 'idle' || !AC) return;
  SAMP.state = 'loading';
  const list = sampleList().sort((a, b) => Math.abs(a[0] - 62) - Math.abs(b[0] - 62));
  SAMP.total = list.length;
  sampStat();
  for (let i = 0; i < list.length; i += 6) {
    await Promise.all(
      list.slice(i, i + 6).map(async ([m, n]) => {
        try {
          const r = await fetch(SAMP_URL + n + '.mp3');
          if (!r.ok) throw 0;
          const ab = await r.arrayBuffer();
          const b = await new Promise((res, rej) => {
            const p = AC.decodeAudioData(ab, res, rej);
            if (p && p.then) p.then(res, rej);
          });
          SAMP.buf.set(m, b);
        } catch (e) {}
      }),
    );
    sampStat();
    if (i === 0 && !SAMP.buf.size) break;
  }
  SAMP.state = SAMP.buf.size ? 'ready' : 'failed';
  sampStat();
}
export function tone(m, dur = 0.8, when = 0, vel = 0.8) {
  if (!AC) return null;
  const t = AC.currentTime + when + 0.005;
  Mic.mark(now() + when * 1000, m);
  if (settings.piano === 'mine' && isModel(state.piano.timbre))
    return playMatched(AC, master, state.piano.timbre, m, dur, t, vel, state.piano.tune || 0);
  const bank = settings.piano === 'real' && SAMP.buf.size ? SAMP.buf : null;
  if (bank) {
    let best = null,
      bd = 1e9;
    for (const k of bank.keys()) {
      const d = Math.abs(k - m);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    const src = AC.createBufferSource();
    src.buffer = bank.get(best);
    src.playbackRate.value = Math.pow(2, (m - best) / 12);
    const g = AC.createGain();
    g.gain.setValueAtTime(0.95 * vel, t);
    const end = t + Math.max(0.2, dur);
    g.gain.setTargetAtTime(0.0001, end, 0.1);
    src.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(end + 0.9);
    return [src];
  }
  const f = freqOf(m),
    g = AC.createGain(),
    lp = AC.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, f * 9), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2.5), t + 1.0);
  const o1 = AC.createOscillator();
  o1.type = 'triangle';
  o1.frequency.value = f;
  const o2 = AC.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = f * 2;
  const g2 = AC.createGain();
  g2.gain.value = 0.22;
  o1.connect(g);
  o2.connect(g2);
  g2.connect(g);
  g.connect(lp);
  lp.connect(master);
  const pk = 0.32 * vel;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(pk, t + 0.006);
  g.gain.setTargetAtTime(pk * 0.3, t + 0.01, 0.35);
  const end = t + Math.max(0.15, dur);
  g.gain.setTargetAtTime(0.0001, end, 0.07);
  o1.start(t);
  o2.start(t);
  o1.stop(end + 0.6);
  o2.stop(end + 0.6);
  return [o1, o2];
}
export function click(accent, at) {
  if (!AC) return;
  const t = at || AC.currentTime + 0.003;
  const o = AC.createOscillator(),
    g = AC.createGain();
  o.type = 'square';
  o.frequency.value = accent ? 1800 : 1200;
  g.gain.setValueAtTime(accent ? 0.16 : 0.09, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.05);
  Mic.mark(now() + (t - AC.currentTime) * 1000, -1);
}
export let previewNodes = null;
export let previewBtn = null;
export let previewLabel = '';
export function stopPreview() {
  if (previewNodes) {
    previewNodes.forEach(o => {
      try {
        o.stop();
      } catch (e) {}
    });
    previewNodes = null;
    if (previewBtn) previewBtn.textContent = previewLabel;
    previewBtn = null;
  }
}
export function playNotes(notes, spb, btn) {
  ensureAudio();
  stopPreview();
  previewNodes = [];
  let end = 0;
  for (const n of notes) {
    const r = tone(n.m, n.d * spb * 0.95, n.t * spb + 0.08, n.v || 0.7);
    if (r) previewNodes.push(...r);
    end = Math.max(end, (n.t + n.d) * spb);
  }
  if (btn) {
    previewBtn = btn;
    previewLabel = btn.textContent;
    btn.textContent = '■ Stop';
  }
  const mine = previewNodes;
  setTimeout(
    () => {
      if (previewNodes === mine) stopPreview();
    },
    end * 1000 + 600,
  );
}
