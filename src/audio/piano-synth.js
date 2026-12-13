// Web Audio piano voice built from a fitted timbre model (see timbre.js): additive partials with their
// own decay, 1-3 slightly detuned strings, inharmonic partial frequencies and a short hammer noise.
// Nothing here uses recorded audio.
import { stringsOf, voiceParams } from './timbre.js';

export const SYNTH = { max: 18, voices: [], waves: new Map(), model: null, noise: null, ac: null };
const LOW = 4; // partials 1..LOW get their own oscillator, the rest are grouped into two bands

function noiseBuffer(AC) {
  if (SYNTH.ac !== AC || !SYNTH.noise) {
    const n = Math.round(AC.sampleRate * 0.12),
      b = AC.createBuffer(1, n, AC.sampleRate),
      d = b.getChannelData(0);
    let r = 20240607;
    for (let i = 0; i < n; i++) {
      r = (r * 1664525 + 1013904223) >>> 0;
      d[i] = r / 2147483648 - 1;
    }
    SYNTH.noise = b;
    SYNTH.ac = AC;
  }
  return SYNTH.noise;
}
/** Periodic wave of the partials in `band` and the oscillator frequency that places them best. */
function bandWave(AC, parts, vp) {
  const key = `${vp.f0.toFixed(2)}|${parts.map(p => p.k + ':' + Math.round(p.g * 1e4)).join(',')}`;
  let c = SYNTH.waves.get(key);
  if (c) return c;
  const imag = new Float32Array(parts[parts.length - 1].k + 1);
  let num = 0,
    den = 0;
  for (const p of parts) {
    imag[p.k] = p.g;
    num += p.g * p.k * p.f;
    den += p.g * p.k * p.k;
  }
  c = {
    wave: AC.createPeriodicWave(new Float32Array(imag.length), imag, { disableNormalization: true }),
    f: num / den,
  };
  if (SYNTH.waves.size > 400) SYNTH.waves.clear();
  SYNTH.waves.set(key, c);
  return c;
}

/**
 * Start one note at AC time `t` that is held for `dur` seconds. Returns handles with stop() for previews.
 * `out` is the node to connect to; `model` the fitted timbre (state.piano.timbre).
 */
export function playMatched(AC, out, model, m, dur, t, vel, tune) {
  if (SYNTH.model !== model) {
    SYNTH.waves.clear();
    SYNTH.model = model;
  }
  const nowT = AC.currentTime;
  SYNTH.voices = SYNTH.voices.filter(v => v.until > nowT);
  // keep the CPU sane in fast passages and big chords: steal the oldest voices, thin out the strings
  while (SYNTH.voices.length >= SYNTH.max) SYNTH.voices.shift().kill(nowT);
  const busy = SYNTH.voices.length >= 8;
  const v = voiceParams(model, m, vel, tune),
    S = 0.34 * Math.max(0.15, vel),
    end = t + Math.max(0.15, dur),
    stopAt = end + v.rel * 9;
  const vg = AC.createGain();
  vg.connect(out);
  const nodes = [],
    start = (o, g, amp, d) => {
      // 3 ms attack, then exponential decay of d dB/s; the damper (release) takes over when the key is let go
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.003);
      g.gain.setTargetAtTime(0, t + 0.003, 8.686 / d);
      g.gain.setTargetAtTime(0, end, v.rel);
      o.connect(g);
      g.connect(vg);
      o.start(t);
      o.stop(stopAt);
      nodes.push(o);
    };
  let strs = stringsOf(busy ? 1 : v.strings);
  const sw = strs.reduce((a, s) => a + s[1], 0);
  const low = v.parts.filter(p => p.k <= LOW);
  for (const p of low) {
    if (p.g * S < 0.0008) continue;
    // the two lowest partials carry the beating of all strings, the others use the centre string only
    const use = p.k <= 2 ? strs : [strs.reduce((a, s) => (s[1] > a[1] ? s : a))];
    const w = use.reduce((a, s) => a + s[1], 0);
    for (const [s, wt] of use) {
      const o = AC.createOscillator(),
        g = AC.createGain();
      o.frequency.value = p.f * Math.pow(2, (s * v.detune) / 1200);
      start(o, g, (S * p.g * wt) / (p.k <= 2 ? sw : w), p.d);
    }
  }
  for (const [a, b] of [
    [LOW + 1, 8],
    [9, 12],
  ]) {
    const band = v.parts.filter(p => p.k >= a && p.k <= b);
    if (!band.length) continue;
    const e = band.reduce((s, p) => s + p.g * p.g, 0);
    if (S * Math.sqrt(e) < 0.0008) continue;
    const { wave, f } = bandWave(AC, band, v),
      d = band.reduce((s, p) => s + p.d * p.g * p.g, 0) / e,
      o = AC.createOscillator(),
      g = AC.createGain();
    o.setPeriodicWave(wave);
    o.frequency.value = f;
    start(o, g, S, d);
  }
  if (!busy && v.nz > 0.01) {
    const n = AC.createBufferSource(),
      bp = AC.createBiquadFilter(),
      g = AC.createGain();
    n.buffer = noiseBuffer(AC);
    bp.type = 'bandpass';
    bp.frequency.value = v.nf;
    bp.Q.value = 0.8;
    g.gain.setValueAtTime(S * v.nz * 1.6, t);
    g.gain.setTargetAtTime(0, t, 0.006);
    n.connect(bp);
    bp.connect(g);
    g.connect(vg);
    n.start(t);
    n.stop(t + 0.1);
  }
  const voice = {
    until: stopAt,
    kill(at) {
      // quick fade, then silence: used when too many notes sound or a preview is stopped
      try {
        vg.gain.cancelScheduledValues(at);
        vg.gain.setTargetAtTime(0, at, 0.025);
        for (const o of nodes) o.stop(at + 0.2);
      } catch (e) {}
      this.until = 0;
    },
  };
  SYNTH.voices.push(voice);
  return [{ stop: () => voice.kill(AC.currentTime) }];
}
