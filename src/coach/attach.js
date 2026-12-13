// Optional extras the player can attach to a coach question (all opt-in, off by default). Pure builders:
// everything comes in as plain data. Text extras are JSON that is appended to the question; the piano-roll
// image and the audio recording become `image_url` / `input_audio` content parts.
import { toNotation } from '../music/notation.js';

export const MAX_KEY_EVENTS = 600;
export const FULL_NOTATION_MAX = 8000;
export const HISTORY_DAYS = 30;
export const AUDIO_RATE = 16000;
export const AUDIO_MAX_SEC = 90;

/** Whole piece in our notation (the report cuts long ones). */
export function fullNotation(run) {
  const bpb = run.beatsPerBar || 4;
  let text = toNotation({ title: '', bpm: 0, beatsPerBar: bpb, notes: run.pieceNotes }, true);
  let truncated = false;
  if (text.length > FULL_NOTATION_MAX) {
    const cut = text.lastIndexOf('|', FULL_NOTATION_MAX);
    text = text.slice(0, cut > 0 ? cut : FULL_NOTATION_MAX);
    truncated = true;
  }
  const o = { notation: text };
  if (truncated) o.truncated = true;
  return o;
}
/** Raw note on/off events of the run: "ms on|off Name velocity source", times from the first key press. */
export function keyPresses(rec, nameOf, cap = MAX_KEY_EVENTS) {
  const list = (rec || []).filter(e => e && typeof e.m === 'number');
  const first = list.find(e => e.on);
  if (!first) return null;
  const t0 = first.t;
  const lines = list.slice(0, cap).map(e => {
    let s = `${Math.round(e.t - t0)} ${e.on ? 'on' : 'off'} ${nameOf(e.m)}`;
    if (e.on && typeof e.v === 'number') s += ' ' + Math.round(e.v * 100) / 100;
    if (e.s) s += ' ' + e.s;
    return s;
  });
  const o = { format: 'ms_since_first_key on|off note [velocity] [source]', events: lines };
  if (list.length > cap) {
    o.truncated = true;
    o.total_events = list.length;
  }
  return o;
}
/**
 * Runs of the last days across all pieces (from the saved history, which is capped) and the minutes per day.
 * @param {{history: object, titles?: object, daily?: object, dayKeys: string[]}} a  dayKeys: the last N days, oldest first
 */
export function moreHistory({ history, titles = {}, daily = {}, dayKeys }) {
  const from = dayKeys[0] || '';
  const runs = [];
  for (const [id, list] of Object.entries(history || {}))
    for (const h of list)
      if (h && h.d >= from)
        runs.push({
          ts: h.ts || 0,
          date: h.d,
          piece: titles[id] || id,
          accuracy: h.acc,
          mode: h.mode,
          speed: h.speed,
          wrong: h.wrong,
          missed: h.missed,
          ...(h.loop ? { loop_bars: h.loop } : {}),
        });
  runs.sort((a, b) => a.ts - b.ts);
  const minutes = {};
  for (const k of dayKeys) if (daily[k]) minutes[k] = Math.round(daily[k] / 6) / 10;
  return { days: dayKeys.length, runs: runs.map(({ ts, ...r }) => r), minutes_per_day: minutes };
}
/** Input, microphone calibration and settings: for "why does the mic miss notes". */
export function setupInfo({ piano = {}, lat = {}, settings = {}, micOn, input }) {
  const r = (v, d = 2) => (typeof v === 'number' ? Math.round(v * 10 ** d) / 10 ** d : undefined);
  const o = {
    input,
    mic_on: !!micOn,
    mic_sensitivity: r(settings.micSens),
    calibration: {
      done: !!piano.done,
      tune_cents: piano.tune,
      knock: r(piano.knock),
      noise_db: r(piano.noiseDb, 1),
      notes_heard: piano.notes,
      sub2: r(piano.sub2),
      sub3: r(piano.sub3),
    },
    latency_ms: Object.fromEntries(
      Object.entries(lat)
        .filter(([, v]) => typeof v === 'number')
        .map(([k, v]) => [k, Math.round(v * 1000)]),
    ),
    settings: {
      mode: settings.mode,
      speed: settings.speed,
      hand: settings.hand,
      hint: settings.hint,
      labels: settings.labels,
      sound: settings.sound,
      auto_speed: settings.autoSpeed,
      latency_auto: settings.latAuto,
    },
  };
  return JSON.parse(JSON.stringify(o)); // drops undefined
}

/**
 * Data for the piano-roll image: written notes (outlined) and what was played (filled).
 * run: snapshotRun() output. Returns { beats, bpb, lo, hi, written, played, truncated }.
 */
export function rollData(run, maxBeats = 96) {
  const bps = run.bps || 1;
  const st = new Map(run.notes.map(n => [n.t + '|' + n.m, n]));
  const written = [],
    played = [];
  let end = 0;
  for (const n of run.pieceNotes) {
    if (n.t >= maxBeats) continue;
    const r = st.get(n.t + '|' + n.m);
    written.push({ t: n.t, d: n.d, m: n.m });
    end = Math.max(end, n.t + n.d);
    if (!r) continue;
    if (r.st === 1) {
      const held = r.held != null ? Math.max(0.2, r.held * bps) : n.d;
      played.push({ t: n.t + (r.dt || 0) * bps, d: Math.min(held, n.d * 1.5), m: n.m, kind: 'ok' });
    } else played.push({ t: n.t, d: n.d, m: n.m, kind: 'miss' });
  }
  for (const w of run.wrongs || [])
    if (w.beat < maxBeats) played.push({ t: w.beat, d: 0.5, m: w.played, kind: 'wrong' });
  const ms = [...written, ...played].map(n => n.m);
  let lo = Math.min(...ms) - 1,
    hi = Math.max(...ms) + 1;
  while (hi - lo < 11) {
    lo--;
    hi++;
  }
  const bpb = run.beatsPerBar || 4;
  const total = run.pieceNotes.reduce((a, n) => Math.max(a, n.t + n.d), 0);
  return {
    beats: Math.max(bpb, Math.ceil(end / bpb) * bpb),
    bpb,
    lo,
    hi,
    written,
    played,
    truncated: total > maxBeats,
  };
}

/** Joins int16 chunks, resamples (box filter) to `dst` Hz. */
export function downsampleInt16(chunks, srcRate, dst = AUDIO_RATE) {
  let len = 0;
  for (const c of chunks) len += c.length;
  const all = new Int16Array(len);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  if (srcRate <= dst) return all;
  const ratio = srcRate / dst,
    n = Math.floor(len / ratio),
    out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio),
      b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b; j++) s += all[j];
    out[i] = Math.round(s / (b - a));
  }
  return out;
}
/** 16-bit mono PCM WAV file bytes. */
export function encodeWav(samples, rate = AUDIO_RATE) {
  const n = samples.length,
    buf = new ArrayBuffer(44 + n * 2),
    v = new DataView(buf);
  const str = (off, s) => [...s].forEach((c, i) => v.setUint8(off + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, samples[i], true);
  return new Uint8Array(buf);
}
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const imagePart = b64 => ({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64 } });
export const audioPart = b64 => ({ type: 'input_audio', input_audio: { data: b64, format: 'wav' } });

/** Content of a user turn: the question (+ text extras as JSON); an array of parts when media is attached. */
export function turnContent(question, extras, media) {
  let text = question;
  for (const [name, data] of Object.entries(extras || {}))
    text += `\n\n[Attached: ${name}]\n${JSON.stringify(data)}`;
  return media && media.length ? [{ type: 'text', text }, ...media] : text;
}
/** Plain text of a turn (media dropped). */
export function textOfContent(c) {
  if (!Array.isArray(c)) return String(c || '');
  const t = c
    .filter(p => p && p.type === 'text')
    .map(p => p.text)
    .join('\n');
  return c.length > 1 ? t + '\n[image/audio attachment left out of older turns]' : t;
}
/** For the "What is sent" box: replaces the big base64 payloads by a short description. */
export function describeMedia(messages) {
  return messages.map(m =>
    Array.isArray(m.content)
      ? {
          ...m,
          content: m.content.map(p =>
            p.type === 'image_url'
              ? { type: 'image_url', note: 'piano-roll PNG image, ' + kb(p.image_url.url.length * 0.75) }
              : p.type === 'input_audio'
                ? { type: 'input_audio', note: 'WAV recording, ' + kb(p.input_audio.data.length * 0.75) }
                : p,
          ),
        }
      : m,
  );
}
export function kb(bytes) {
  return bytes >= 1048576
    ? (bytes / 1048576).toFixed(1) + ' MB'
    : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
