// "Meet your piano": guided keyboard intro that also calibrates to the user's piano.
import { FFT, powerSpectrum, subEv } from '../audio/dsp.js';
import { Mic } from '../audio/mic.js';
import { wavBlob } from '../audio/setup-recording.js';
import { AC, sampStat } from '../audio/sound.js';
import { analyzeNote, buildModel, compact, isModel } from '../audio/timbre.js';
import { calibrate } from '../engine/calibration.js';
import { G, loadSong, pause, prepare } from '../engine/engine.js';
import { freqOf, nm } from '../music/notes.js';
import { IDB } from '../state/idb.js';
import { checkBadges, courseNext, findSong } from '../state/progress.js';
import { save, settings, state, today } from '../state/store.js';
import { closeSheets, hideMsg, msgBox, showStartMsg, syncUI, toast } from './core.js';
import { download, downloadBlob } from './files.js';
import { $, clamp, now } from '../util.js';

export const TOUR = { on: false, mode: null, keys: [], res: {}, fits: {}, labels: [], idx: 0 };
export const TOUR_NOTES = [60, 36, 38, 40, 43, 45, 48, 50, 55, 57, 64, 67, 72, 79, 84];
export const TOUR_LEARN = [60, 62, 64, 65, 67, 69, 71, 72];
export function whereIs(m) {
  const W = {
    0: 'the white key just left of a group of 2 black keys',
    2: 'the white key between the 2 black keys',
    4: 'the white key just right of a group of 2 black keys',
    5: 'the white key just left of a group of 3 black keys',
    7: 'the white key between the 1st and 2nd of the 3 black keys',
    9: 'the white key between the 2nd and 3rd of the 3 black keys',
    11: 'the white key just right of a group of 3 black keys',
  }[m % 12];
  const o = Math.floor(m / 12) - 5,
    words = ['', 'one octave', 'two octaves', 'three octaves'];
  const rel =
    m === 60
      ? 'It is middle C, the C nearest the middle of your piano.'
      : o === 0
        ? 'Use the one just right of middle C.'
        : o < 0
          ? `Count ${words[-o]} down (to the left) from middle C: that is ${-o} group${o < -1 ? 's' : ''} of 2 black keys further left.`
          : `Count ${words[o]} up (to the right) from middle C: ${o} group${o > 1 ? 's' : ''} of 2 black keys further right.`;
  return `${nm(m)} is ${W}. ${rel}`;
}
export function tlab(text) {
  if (Mic.recChunks) TOUR.labels.push([Mic.recLen / AC.sampleRate, text]);
}
export function tourBox(title, text, btns, live) {
  msgBox(title, text, btns);
  if (live !== undefined) {
    const m = $('#msg'),
      d = document.createElement('div');
    d.id = 'tourLive';
    d.className = 'muted';
    d.style.margin = '-6px 0 10px';
    d.textContent = live;
    m.insertBefore(d, m.lastChild);
  }
}
export function tourLive(s) {
  const el = document.getElementById('tourLive');
  if (el) el.textContent = s;
}
export function tourStart() {
  closeSheets();
  if (G.playing) pause();
  G.demo = false;
  Object.assign(TOUR, {
    on: true,
    mode: null,
    keys: [],
    res: {},
    fits: {},
    labels: [],
    idx: 0,
    list: TOUR_NOTES,
  });
  G.kbLo = 36;
  G.kbHi = 95;
  tourBox(
    'Meet your piano 🎹 · 1/5',
    'Two things happen here. You learn how the keyboard works, and OpenKeys learns your piano (its tuning, its low notes and its sound) so it hears you better. Takes about 3 minutes.',
    [
      ["Let's go", tourBlack, 'pri big'],
      ['Not now', () => tourEnd()],
    ],
  );
}
export function tourBlack() {
  TOUR.keys = [];
  for (let m = 36; m <= 95; m++) {
    const pc = m % 12;
    if (pc === 1 || pc === 3) TOUR.keys.push({ m, h: 'R' });
    else if (pc === 6 || pc === 8 || pc === 10) TOUR.keys.push({ m, h: 'L' });
  }
  tourBox(
    'Black keys come in groups · 2/5',
    'Look at your piano: the black keys come in groups of 2 (blue) and 3 (orange), over and over. These groups are your map. Every note is found by where it sits next to them.',
    [['Next', tourC, 'pri big']],
  );
}
export function tourC() {
  TOUR.keys = [];
  for (let m = 36; m <= 95; m += 12) TOUR.keys.push({ m, h: m === 60 ? 'L' : 'R' });
  tourBox(
    'C, octaves and middle C · 3/5',
    'The white key just left of every group of 2 black keys is a C. From one C to the next is an octave: the same note, higher. Left sounds low, right sounds high. The C nearest the middle of your piano is middle C (C4, orange), your home base. Tap the keys below to hear them.',
    [['Next', tourMicAsk, 'pri big']],
  );
}
export function tourMicAsk() {
  TOUR.keys = [{ m: 60, h: 'L' }];
  tourBox(
    'Let OpenKeys hear your piano · 4/5',
    'Put this phone or laptop where it will be when you practise, near the piano. I will light up one key at a time and tell you how to find it. Play it once and let it ring. The session is recorded so you can download it at the end (it stays on your device).',
    [
      ['🎤 Start listening', tourListen, 'pri big'],
      ['No piano here', tourLearnOnly],
    ],
  );
}
export function tourLearnOnly() {
  TOUR.list = TOUR_LEARN;
  TOUR.listen = false;
  TOUR.idx = 0;
  tourNote();
}
export async function tourListen() {
  if (!Mic.on && !(await Mic.start())) {
    tourBox(
      'No microphone',
      'The microphone is blocked. Allow it in the browser settings and try again, or continue without it.',
      [
        ['Try again', tourListen, 'pri'],
        ['Continue without', tourLearnOnly],
      ],
    );
    return;
  }
  Mic.startRec();
  TOUR.listen = true;
  TOUR.list = TOUR_NOTES;
  tlab('quiet: room noise');
  TOUR.noise = [];
  TOUR.mode = 'noise';
  Mic.learning = true; // the detector learns the room's noise spectrum (rumble, hum, fan) in these 3 seconds
  TOUR.until = now() + 3000;
  tourBox('Stay quiet for 3 seconds…', 'Measuring the background noise in your room.', [], '');
}
export function tourNote() {
  const L = TOUR.list;
  if (TOUR.idx >= L.length) {
    TOUR.listen ? tourAnalyze() : tourDone();
    return;
  }
  const t = L[TOUR.idx];
  TOUR.keys = [{ m: t, h: t < 60 ? 'L' : 'R' }];
  TOUR.mode = 'wait';
  TOUR.stepAt = now();
  TOUR.onsetAt = 0;
  TOUR.lastWrong = null;
  Mic.tourExpect = TOUR.listen ? () => (TOUR.mode === 'wait' ? [t] : null) : null;
  tlab('ASK ' + nm(t, { style: 'letters' }));
  tourBox(
    `Play ${nm(t)} · note ${TOUR.idx + 1} of ${L.length}`,
    whereIs(t) + (TOUR.listen ? ' Play it once and let it ring.' : ' Tap it on the screen.'),
    [
      [
        'Skip',
        () => {
          tlab('skipped');
          TOUR.idx++;
          tourNote();
        },
      ],
      ['Stop', () => (TOUR.listen ? tourAnalyze() : tourDone())],
    ],
    TOUR.listen ? 'Listening…' : '',
  );
}
export function tourOnNote(m, src, t) {
  if (TOUR.mode !== 'wait') return;
  const target = TOUR.list[TOUR.idx];
  if (src !== 'mic') {
    if (m === target) {
      tlab('tapped ' + nm(m, { style: 'letters' }));
      TOUR.mode = null;
      tourLive('✓ Yes, that is ' + nm(m));
      setTimeout(() => {
        if (!TOUR.on) return;
        TOUR.idx++;
        tourNote();
      }, 700);
    } else tourLive(`That was ${nm(m)}. Look for the lit-up key.`);
    return;
  }
  if ((m - target) % 12 === 0) tourAccept(t, m);
  else {
    TOUR.lastWrong = { m, t };
    tlab('heard ' + nm(m, { style: 'letters' }));
  }
}
/** Precise pitch of a note from its strongest overtones (cents relative to equal temperament at A440). */
function peakCents(pw, bin, f0) {
  let wsum = 0,
    csum = 0;
  for (let k = 1; k <= 6 && k * f0 < 2500; k++) {
    const a = Math.floor((k * f0 * 0.97) / bin),
      b = Math.ceil((k * f0 * 1.03) / bin);
    let i = a;
    for (let j = a; j <= b; j++) if (pw[j] > pw[i]) i = j;
    if (i <= 0 || i >= pw.length - 1) continue;
    const l = Math.log(pw[i - 1] + 1e-20),
      c = Math.log(pw[i] + 1e-20),
      r = Math.log(pw[i + 1] + 1e-20),
      den = l - 2 * c + r;
    const fi = (i + (den < 0 ? (0.5 * (l - r)) / den : 0)) * bin;
    csum += pw[i] * 1200 * Math.log2(fi / (k * f0));
    wsum += pw[i];
  }
  return wsum > 0 ? csum / wsum : null;
}
function tourAccept(t, m) {
  const target = TOUR.list[TOUR.idx],
    pw = Mic.spectrum(),
    bin = AC.sampleRate / FFT.N;
  const ft = freqOf(target) * Math.pow(2, (state.piano.tune || 0) / 1200);
  const cents = peakCents(pw, bin, freqOf(target));
  TOUR.res[target] = {
    t: target,
    det: m,
    cents: cents == null ? null : +cents.toFixed(1),
    e2t: target <= 57 ? subEv(pw, bin, ft * 2, 2) : null,
    e3t: target <= 57 ? subEv(pw, bin, ft * 3, 3) : null,
    e2f: subEv(pw, bin, ft, 2),
    e3f: subEv(pw, bin, ft, 3),
    clip: +Mic.clip.toFixed(3),
  };
  tlab(
    `OK ${nm(target, { style: 'letters' })} (heard ${nm(m, { style: 'letters' })} via ${Mic.lastVia || '?'})`,
  );
  TOUR.mode = 'capture';
  TOUR.capAt = Mic.lastOnset + 2100;
  tourLive(
    Mic.clip > 0.02
      ? '✓ Got it. (Very loud: move the phone a little further away.)'
      : '✓ Got it. Let it ring…',
  );
}
/** Strongest low peak right after the key strike that does not belong to the note: the key knock. */
function knockOf(a, target) {
  if (!a || a.length < 8192) return null;
  const sr = AC.sampleRate,
    hop = 256,
    r = [];
  let mx = 0;
  for (let i = 0; i + hop <= a.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += a[j] * a[j];
    r.push(s);
    if (s > mx) mx = s;
  }
  const on = r.findIndex(v => v > 0.1 * mx) * hop,
    st = on + Math.round(0.02 * sr);
  if (on < 0 || st + FFT.N > a.length) return null;
  const pw = Array.from(powerSpectrum(a.subarray(st, st + FFT.N))),
    bin = sr / FFT.N,
    f0 = freqOf(target);
  const harmonic = f => {
    const k = Math.round(f / f0);
    return k >= 1 && Math.abs(f / (k * f0) - 1) < 0.04;
  };
  let best = 0,
    bf = 0,
    top = 0;
  for (let i = 1; i < pw.length; i++) top = Math.max(top, pw[i]);
  for (let i = Math.floor(60 / bin); i <= Math.ceil(400 / bin); i++) {
    const f = i * bin;
    if (harmonic(f) || f > f0 * 0.93) continue;
    if (pw[i] > best && pw[i] >= pw[i - 1] && pw[i] >= pw[i + 1]) {
      best = pw[i];
      bf = f;
    }
  }
  return best > 0.15 * top ? bf : null;
}
export function tourTick(t) {
  if (!TOUR.on) return;
  if (TOUR.mode === 'noise') {
    TOUR.noise.push(Mic.level);
    if (t >= TOUR.until) {
      const v = TOUR.noise.slice().sort((a, b) => a - b),
        nz = v[v.length >> 1] || 1e-4,
        thrDb = 20 * Math.log10(nz) + 10;
      settings.micSens = clamp((-30 - thrDb) / 36, 0.15, 1);
      TOUR.noiseDb = Math.round(20 * Math.log10(nz));
      Mic.learning = false;
      if (Mic.det) state.piano.noise = Mic.det.exportNoise() || undefined;
      save();
      tlab('quiet end');
      TOUR.idx = 0;
      tourNote();
    }
  } else if (TOUR.mode === 'wait' && TOUR.listen) {
    if (!TOUR.onsetAt && Mic.lastOnset > TOUR.stepAt + 150 && Mic.lastOnset - Mic.selfAt > 700) {
      TOUR.onsetAt = Mic.lastOnset;
      tlab('onset');
    }
    if (TOUR.onsetAt && t - TOUR.onsetAt > 1600) {
      const target = TOUR.list[TOUR.idx],
        w = TOUR.lastWrong && TOUR.lastWrong.t >= TOUR.onsetAt - 50 ? TOUR.lastWrong : null;
      tlab(w ? 'wrong key? heard ' + nm(w.m, { style: 'letters' }) : 'unclear');
      tourLive(
        w
          ? `I heard ${nm(w.m)}. Look for the lit-up key: ${nm(target)}.`
          : `I could not hear ${nm(target)} clearly. Play it again and let it ring.`,
      );
      TOUR.onsetAt = 0;
      TOUR.stepAt = t;
    }
  } else if (TOUR.mode === 'capture' && t >= TOUR.capAt) {
    const raw = Mic.grab(2.6),
      tg = TOUR.list[TOUR.idx];
    // only the fitted parameters are kept, never the audio (see audio/timbre.js)
    try {
      const fit = analyzeNote(raw, AC.sampleRate, tg, { octaves: true });
      if (fit) TOUR.fits[tg] = compact(fit);
    } catch (e) {}
    const k = knockOf(raw, tg);
    if (k && TOUR.res[tg]) {
      TOUR.res[tg].knock = +k.toFixed(1);
      tlab(`knock ~${k.toFixed(0)} Hz`);
    }
    TOUR.idx++;
    tourNote();
  }
}

export function learnTh(tr, fa, def) {
  tr = tr.filter(v => v != null);
  fa = fa.filter(v => v != null);
  if (!fa.length) return def;
  const lo = Math.max(...fa) + 0.06;
  if (!tr.length) return clamp(Math.max(def, lo), 0.2, 0.6);
  const hi = Math.min(...tr) - 0.03;
  return clamp(lo <= hi ? (lo + hi) / 2 : lo, 0.2, 0.6);
}
export async function tourAnalyze() {
  TOUR.mode = null;
  TOUR.keys = [];
  const sr = AC.sampleRate,
    chunks = Mic.stopRec() || [];
  const R = Object.values(TOUR.res),
    mid = R.filter(r => r.t >= 55 && r.t <= 76 && r.cents != null),
    cents = (mid.length >= 3 ? mid : R)
      .map(r => r.cents)
      .filter(v => v != null)
      .sort((a, b) => a - b);
  const P = state.piano;
  if (cents.length >= 3) P.tune = Math.round(cents[cents.length >> 1]);
  P.sub2 = learnTh(
    R.map(r => r.e2t),
    R.map(r => r.e2f),
    0.3,
  );
  P.sub3 = learnTh(
    R.map(r => r.e3t),
    R.map(r => r.e3f),
    0.4,
  );
  const ks = R.map(r => r.knock)
    .filter(Boolean)
    .sort((a, b) => a - b);
  if (ks.length >= 3) {
    const med = ks[ks.length >> 1],
      near = ks.filter(k => Math.abs(k / med - 1) < 0.06);
    P.knock = near.length >= Math.max(3, ks.length * 0.4) ? Math.round(med) : 0;
  }
  const model = buildModel(Object.values(TOUR.fits)),
    n = isModel(model) ? model.n.length : 0;
  Object.assign(P, {
    done: true,
    at: Date.now(),
    notes: R.length,
    noiseDb: TOUR.noiseDb,
    report: TOUR.res,
  });
  delete P.samples;
  if (n) {
    P.timbre = model;
    if (n >= 4) settings.piano = 'mine';
    sampStat();
  }
  const labels = TOUR.labels.map(([s, txt]) => `${s.toFixed(3)}\t${s.toFixed(3)}\t${txt}`).join('\n') + '\n';
  if (chunks.length) {
    TOUR.wav = wavBlob(chunks, sr);
    TOUR.lab = labels;
    try {
      await IDB.put('calibWav', TOUR.wav);
      await IDB.put('calibLabels', labels);
    } catch (e) {}
  }
  save();
  checkBadges({});
  const tn = P.tune || 0,
    tuneTxt =
      Math.abs(tn) < 8
        ? 'Your piano is in tune.'
        : `Your piano is ${Math.abs(tn)} cents ${tn < 0 ? 'flat (a bit low)' : 'sharp (a bit high)'}${Math.abs(tn) > 20 ? ', which is normal for an acoustic piano' : ''}. I adjust for that.`;
  tourBox(
    'I know your piano now ✓ · 5/5',
    `I heard ${R.length} of ${TOUR_NOTES.length} notes. ${tuneTxt} ${n >= 4 ? `Playback now matches your piano's sound (${n} notes analysed).` : ''} Last step: a 20-second timing check.`,
    [
      [
        '⏱ Timing check',
        () => {
          TOUR.on = false;
          G.calibThen = tourDone;
          calibrate();
        },
        'pri',
      ],
      ['⤓ Download recording', downloadCalib],
      ['Done', tourDone],
    ],
  );
}
export async function downloadCalib() {
  let wav = TOUR.wav,
    lab = TOUR.lab;
  if (!wav) {
    try {
      wav = await IDB.get('calibWav');
      lab = await IDB.get('calibLabels');
    } catch (e) {}
  }
  if (!wav) return toast('No recording yet. Run "Set up my piano" first.');
  const d = today();
  downloadBlob(`openkeys-calibration-${d}.wav`, wav);
  setTimeout(() => download(`openkeys-calibration-${d}-labels.txt`, lab || ''), 600);
  toast('Downloading the recording and its labels file', 3000);
}
export function tourEnd() {
  TOUR.on = false;
  Mic.learning = false;
  TOUR.mode = null;
  TOUR.keys = [];
  Mic.stopRec();
  Mic.tourExpect = null;
  hideMsg();
  state.piano.seen = true;
  save();
  if (G.song) {
    prepare(false);
    showStartMsg();
  }
  syncUI();
}
export function tourDone() {
  G.calibThen = null;
  tourEnd();
  const nx = findSong(courseNext() || 'l1');
  if (nx) loadSong(nx);
  toast(state.piano.done ? '🎹 All set. Have fun!' : 'Ready! Start with the first lesson.', 3000);
}
