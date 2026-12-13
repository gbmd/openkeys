// Setup recording helpers: WAV export of the calibration session and the clean-up of old sample data.
import { IDB } from '../state/idb.js';

/** Older versions stored recorded notes for playback. They are not used any more: delete them. */
export async function dropOldSamples() {
  try {
    if (typeof indexedDB !== 'undefined' && (await IDB.get('pianoSamples')) !== undefined)
      await IDB.del('pianoSamples');
  } catch (e) {}
}
dropOldSamples();
export function wavBlob(chunks, sr) {
  const n = chunks.reduce((a, c) => a + c.length, 0),
    buf = new ArrayBuffer(44 + n * 2),
    v = new DataView(buf);
  const w = (o, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) {
    new Int16Array(buf, o, c.length).set(c);
    o += c.length * 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}
