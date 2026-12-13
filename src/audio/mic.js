// Microphone input: onset + pitch detection, low-note correction, chord check, session recorder.
import { Detector } from './detector.js';
import { choiceExpected } from '../ui/key-choice.js';
import { AC, ensureAudio } from './sound.js';
import { G, bpsNow, effMode, hit, inLat, noteOn, stepCheck, vBeat } from '../engine/engine.js';
import { freqOf } from '../music/notes.js';
import { save, settings, state } from '../state/store.js';
import { syncUI, toast } from '../ui/core.js';

/** Notes the app is waiting for right now (helps the detector to verify them directly). */
function expectedForMic() {
  if (!G.song || !G.playing || G.demo || G.finished) return null;
  if (effMode() === 'wait') {
    const st = G.steps[G.stepIdx];
    return st ? st.notes.filter(n => n.st === 0).map(n => n.m) : null;
  }
  const bps = bpsNow(),
    jb = vBeat() - inLat('mic') * bps,
    w = 0.45 * bps,
    out = [];
  for (const n of G.notes) {
    if (n.t > jb + w) break;
    if (n.req && n.st === 0 && Math.abs(n.t - jb) <= w) out.push(n.m);
  }
  return out;
}
export const Mic = {
  on: false,
  det: null,
  selfAt: -1e9,
  selfPc: -1,
  clickAt: -1e9,
  tourExpect: null,
  learning: false, // setup's quiet phase: learn the room's noise spectrum instead of listening
  lastVia: null,
  get level() {
    return this.det ? this.det.level : 0;
  },
  get note() {
    return this.det ? this.det.note : null;
  },
  get cents() {
    return this.det ? this.det.cents : 0;
  },
  get rawF() {
    return this.det ? this.det.rawF : 0;
  },
  get lastOnset() {
    return this.det ? this.det.lastOnset : -1e9;
  },
  get loud() {
    return this.det ? this.det.loud : false;
  },
  get clip() {
    return this.det ? this.det.clip : 0;
  },
  async start() {
    ensureAudio();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('Microphone needs https (GitHub Pages is fine) and a modern browser.');
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      toast('Microphone blocked: allow it in the browser settings (' + e.name + ')');
      settings.micOn = false;
      save();
      syncUI();
      return false;
    }
    this.src = AC.createMediaStreamSource(this.stream);
    // gentle high-pass in front of the detector: removes room rumble below the piano's range
    this.hp = AC.createBiquadFilter();
    this.hp.type = 'highpass';
    this.hp.frequency.value = 60;
    this.hp.Q.value = 0.707;
    this.src.connect(this.hp);
    this.an = AC.createAnalyser();
    this.an.fftSize = 4096;
    this.an.smoothingTimeConstant = 0;
    this.hp.connect(this.an);
    this.an2 = AC.createAnalyser();
    this.an2.fftSize = 16384;
    this.an2.smoothingTimeConstant = 0;
    this.hp.connect(this.an2);
    this.buf = new Float32Array(4096);
    this.det = new Detector(AC.sampleRate);
    if (state.piano && state.piano.noise) this.det.importNoise(state.piano.noise); // the room as the setup heard it
    this.spec = new Float32Array(8192);
    this.on = true;
    settings.micOn = true;
    save();
    syncUI();
    if (G.playing && !G.demo) this.keepStart(false);
    return true;
  },
  stop() {
    this.stopRec();
    this.keepStop();
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    try {
      this.src && this.src.disconnect();
    } catch (e) {}
    this.on = false;
    this.learning = false;
    this.an = null;
    this.det = null;
    settings.micOn = false;
    save();
    syncUI();
  },
  startRec() {
    if (this.sp || !this.src) return;
    const sr = AC.sampleRate;
    this.ring = new Float32Array(sr * 5);
    this.rw = 0;
    this.recChunks = [];
    this.recLen = 0;
    this.sp = AC.createScriptProcessor(4096, 1, 1);
    this.sp.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0),
        R = this.ring,
        c = new Int16Array(d.length);
      for (let i = 0; i < d.length; i++) {
        R[this.rw] = d[i];
        this.rw = (this.rw + 1) % R.length;
        c[i] = Math.max(-32768, Math.min(32767, Math.round(d[i] * 32767)));
      }
      if (this.recChunks && this.recLen < sr * 900) {
        this.recChunks.push(c);
        this.recLen += c.length;
      }
    };
    this.src.connect(this.sp);
    this.spz = AC.createGain();
    this.spz.gain.value = 0;
    this.sp.connect(this.spz);
    this.spz.connect(AC.destination);
  },
  stopRec() {
    const ch = this.recChunks;
    this.recChunks = null;
    if (this.sp) {
      try {
        this.src.disconnect(this.sp);
      } catch (e) {}
      try {
        this.sp.disconnect();
        this.spz.disconnect();
      } catch (e) {}
      this.sp = null;
    }
    return ch;
  },
  // "Keep last run": the mic audio of the run in progress, in memory only (never stored), for the coach.
  keepStart(fresh) {
    if (fresh || !this.kept) this.kept = null;
    if (!this.on || !this.src || this.kp || G.demo) return;
    const kept = this.kept || (this.kept = { chunks: [], len: 0, sr: AC.sampleRate });
    this.kp = AC.createScriptProcessor(4096, 1, 1);
    this.kp.onaudioprocess = e => {
      if (!G.playing || kept.len >= kept.sr * 90) return;
      const d = e.inputBuffer.getChannelData(0),
        c = new Int16Array(d.length);
      for (let i = 0; i < d.length; i++) c[i] = Math.max(-32768, Math.min(32767, Math.round(d[i] * 32767)));
      kept.chunks.push(c);
      kept.len += c.length;
    };
    this.kz = AC.createGain();
    this.kz.gain.value = 0;
    this.src.connect(this.kp);
    this.kp.connect(this.kz);
    this.kz.connect(AC.destination);
  },
  keepStop() {
    if (!this.kp) return;
    try {
      this.src.disconnect(this.kp);
      this.kp.disconnect();
      this.kz.disconnect();
    } catch (e) {}
    this.kp = this.kz = null;
  },
  grab(sec) {
    const R = this.ring;
    if (!R) return null;
    const n = Math.min(R.length, Math.round(AC.sampleRate * sec)),
      out = new Float32Array(n);
    let s = (this.rw - n + R.length) % R.length;
    for (let i = 0; i < n; i++) {
      out[i] = R[s];
      s = (s + 1) % R.length;
    }
    return out;
  },
  spectrum() {
    return this.det.spectrum();
  },
  mark(t, m) {
    if (m < 0) {
      this.clickAt = t;
      return;
    }
    this.selfAt = Math.max(this.selfAt, t);
    this.selfPc = m % 12;
  },
  thr() {
    return Math.pow(10, (-30 - settings.micSens * 36) / 20);
  },
  process(t) {
    if (!this.on || !this.an) return;
    this.an.getFloatTimeDomainData(this.buf);
    const P = state.piano || {};
    const out = this.det.process(this.buf, t, {
      thr: this.thr(),
      learn: this.learning,
      tune: P.tune || 0,
      sub2: P.sub2 || 0.3,
      sub3: P.sub3 || 0.4,
      knock: P.knock || 0,
      expected: this.tourExpect ? this.tourExpect() : choiceExpected() || expectedForMic(),
    });
    if (this.det.frame % 3 === 0) chordListen(t);
    for (const d of out) {
      const m = d.m;
      if (G.demo && G.playing) continue;
      if (m >= 84 && Math.abs(t - this.clickAt) < 250) continue;
      if (t - this.selfAt < 350 || (m % 12 === this.selfPc && t - this.selfAt < 700)) continue;
      this.lastVia = d.via;
      noteOn(m, 'mic');
    }
  },
  chord(midis) {
    if (!this.an2) return [];
    this.an2.getFloatFrequencyData(this.spec);
    const sp = this.spec,
      bin = AC.sampleRate / this.an2.fftSize;
    const i0 = Math.floor(60 / bin),
      i1 = Math.min(sp.length - 1, Math.ceil(2500 / bin));
    const arr = Array.from(sp.subarray(i0, i1))
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    if (!arr.length) return [];
    const med = arr[arr.length >> 1],
      mx = arr[arr.length - 1];
    const out = [];
    for (const m of midis) {
      const f = freqOf(m);
      let v = -Infinity;
      for (const ff of f < 200 ? [f, 2 * f] : [f]) {
        const a = Math.floor((ff * 0.985) / bin),
          c = Math.ceil((ff * 1.015) / bin);
        for (let i = a; i <= c; i++) if (sp[i] > v) v = sp[i];
      }
      if (v > med + 24 && v > mx - 26) out.push(m);
    }
    return out;
  },
};
export function chordListen(t) {
  if (!G.playing || G.demo || G.finished || !Mic.loud || t - Mic.lastOnset > 700) return;
  let pend = [];
  if (effMode() === 'wait') {
    const st = G.steps[G.stepIdx];
    if (st && st.notes.length > 1) pend = st.notes.filter(n => n.st === 0);
  } else {
    const bps = bpsNow(),
      jb = vBeat() - inLat('mic') * bps,
      tol = 0.4 * bps;
    for (const st of G.steps) {
      if (st.t > jb + tol) break;
      if (st.notes.length > 1 && Math.abs(st.t - jb) <= tol) pend.push(...st.notes.filter(n => n.st === 0));
    }
  }
  if (!pend.length) return;
  const got = new Set(Mic.chord(pend.map(n => n.m)));
  for (const n of pend)
    if (got.has(n.m) && n.st === 0) {
      hit(n, t);
      G.pressed.set(n.m, { kind: 'ok', until: t + 350, src: 'mic' });
      const st = G.steps.find(s => s.notes.includes(n));
      if (st) stepCheck(st, 'mic', t);
    }
}
