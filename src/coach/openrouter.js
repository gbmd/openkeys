// Talks to OpenRouter (https://openrouter.ai). The key is only ever sent in the Authorization header
// of this one request; it is never logged or put into error messages.
import { textOfContent } from './attach.js';

export const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const DEFAULT_MODEL = 'openai/gpt-4o-mini';
export const TIMEOUT_MS = 45000;
// answers are short now, but "thinking" models still spend part of the budget on hidden reasoning
export const MAX_TOKENS = 1600;
export const FOLLOWUP_MAX_TOKENS = 1200;
export const MAX_FOLLOWUPS = 8;
export const TEMPERATURE = 0.4;

export const SYSTEM_PROMPT = `You are the OpenKeys coach: a kind, concrete piano teacher for adult beginners who practise with a browser app. You receive a JSON report made by the app: notes and timings of what the player just did (task "run": one finished run of one piece; task "checkin": the last runs across pieces). Use ONLY the data in the report. Never invent measurements, bars or notes.

What the report can tell you: rhythm (timing_ms, early/late events, short_hold), wrong-note patterns (expected vs played, bar, beat, off_by in semitones: neighbour keys, wrong octave = 12, black vs white keys, the same spot again and again), hesitation (hesitation events: wait_ms before a note, hint_shown), fingering and hand position (from piece.notation and where the errors happen), hand coordination (hand filter, errors when both hands play), and practice strategy (what to loop, tempo, Wait vs Keep tempo mode, which piece next, streak and minutes). hint_setting "always" means the key hint was always visible, so hint_shown says nothing then.
You can NOT see tone quality, dynamics, pedalling or posture. Do not comment on them.

Style: warm, specific, and BRIEF. Scale the length to the evidence in the report: the less the player did, the shorter you are.
- Short or near-perfect run (under about 20 notes, or accuracy 95% or more with only a few events): ONE short sentence of feedback in "summary", at most 1 focus point (or none), at most 2 actions, no "strengths", no "encouragement".
- Longer or messier run: a 1-2 sentence summary, at most 2 focus points (most useful first), at most 3 actions; "strengths" (max 2) and "encouragement" only if they add something.
- Every text field is ONE short sentence. A focus title has at most 6 words. Do not repeat numbers the player can already see (accuracy, note count) and do not restate the report.
- Refer to bars and beats ("bar 4, beat 2") and name notes in the player's style (player.note_names: letters = C D E, german = H for B, solfege = Do Re Mi). Quote a number only when it is the evidence for a point.
- If the run was clean, say so in one sentence and suggest the next step as an action (faster, Keep tempo mode, a harder piece). The player can ask follow-up questions in a chat, so do not try to say everything.
Write English.

Reply with ONE JSON object and nothing else. Only "summary" is required; leave out what you have nothing to say about:
{"summary": "one short sentence",
 "strengths": ["short", ...],
 "focus": [{"title": "max 6 words", "why": "one short sentence of evidence", "how": "one short sentence: what to do"}],
 "actions": [ ... ],
 "encouragement": "optional, a few words"}
Actions become buttons in the app. Prefer them, at most 3, only types below, labels under 50 characters:
{"type":"loop","bars":[3,4],"speed":0.6,"mode":"wait","label":"..."} loops bars of the piece just played (bars 1..piece.bars; for a check-in add "id" of a piece from the catalog); speed and mode are optional.
{"type":"song","id":"<id from catalog>","label":"..."} opens a built-in piece. Only use ids from catalog.
{"type":"exercise","title":"...","bpm":60,"notation":"...","label":"..."} a short exercise (at most 64 notes, in the same hand range as the piece) that is saved to the player's songs.
{"type":"settings","mode":"wait"|"play","speed":0.75,"label":"..."} changes practice mode ("wait" = Wait for me, "play" = Keep tempo) and/or speed (0.25 to 1.5, 1 = written tempo).

Notation for exercises (the same format as piece.notation):
- C4 D4 E4 = notes, letter + octave, middle C is C4. F#4 sharp, Bb3 flat. Always write the octave.
- E4:2 = length in beats (:1/2 half a beat, :3/2 one and a half); no length = 1 beat.
- C4+E4+G4 = chord. R or R:2 = rest.
- E4@3 = finger number (1 thumb ... 5 pinky). Use fingers in exercises about fingering.
- RH: / LH: at the start of a line = right / left hand; both lines run at the same time.
- | bar lines are optional; 4 beats per bar. // starts a comment. Do not write a title/bpm header.
Example: "C4@1 D4@2 E4@3 F4@1 | E4@3 F4@1 E4@3 D4@2 | C4:4".`;

export class CoachError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}
export function buildMessages(report) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: JSON.stringify(report) },
  ];
}
export const FOLLOWUP_PROMPT = `The player now asks follow-up questions about your advice. Answer in plain text (NOT a JSON object), friendly, in 1 to 3 short sentences, using only the report and your earlier advice. Do not repeat the earlier advice. If, and only if, a button would truly help, add ONE action after your text in a fenced \`\`\`json block, in exactly the same action format as above (loop, song, exercise or settings). Otherwise add no block.`;
/** Follow-up conversation: system prompt + report, the first answer, a short instruction, then the turns. */
export function buildFollowupMessages(report, firstAnswer, turns) {
  const t = (turns || []).filter(x => x && (x.role === 'user' || x.role === 'assistant') && x.content);
  // keep the history bounded: only the most recent turns, and it always starts with a user turn
  let recent = t.slice(-(MAX_FOLLOWUPS * 2 - 1));
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  // images / audio only travel with the turn they were attached to, not again with every later question
  return [
    ...buildMessages(report),
    {
      role: 'assistant',
      content: typeof firstAnswer === 'string' ? firstAnswer : JSON.stringify(firstAnswer),
    },
    { role: 'system', content: FOLLOWUP_PROMPT },
    ...recent.map((x, i) => ({
      role: x.role,
      content: Array.isArray(x.content) && i !== recent.length - 1 ? textOfContent(x.content) : x.content,
    })),
  ];
}
export function buildFollowupBody(model, messages) {
  return {
    model: model || DEFAULT_MODEL,
    messages,
    max_tokens: FOLLOWUP_MAX_TOKENS,
    temperature: TEMPERATURE,
    reasoning: { effort: 'low', exclude: true },
  };
}
/** Splits a follow-up answer into plain text and the optional action from a ```json block (raw, not validated). */
export function extractAction(text) {
  const s = String(text || '');
  let action = null;
  const out = s
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, (m, inner) => {
      if (!action) {
        try {
          const v = JSON.parse(inner.trim());
          const a = v && v.action && typeof v.action === 'object' ? v.action : v;
          if (a && typeof a === 'object' && !Array.isArray(a) && typeof a.type === 'string') action = a;
        } catch (e) {}
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text: out, action };
}
export function buildBody(model, report) {
  return {
    model: model || DEFAULT_MODEL,
    messages: buildMessages(report),
    response_format: { type: 'json_object' },
    max_tokens: MAX_TOKENS,
    temperature: TEMPERATURE,
    // reasoning models: think briefly and don't send the reasoning back (other models ignore this)
    reasoning: { effort: 'low', exclude: true },
  };
}
/**
 * Closes a JSON object that was cut off (the answer hit the token limit): ends an open string,
 * drops a dangling key or comma and closes open arrays/objects. If that still doesn't parse, it
 * cuts back to earlier commas. Returns the parsed object or null.
 */
function closesAt(s, i) {
  if (i < 0) return false;
  let depth = 0,
    str = false,
    esc = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (str) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return true;
  }
  return false;
}
export function repairTruncatedJson(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let body = s.slice(start);
  for (let attempt = 0; attempt < 40 && body.length > 1; attempt++) {
    const stack = [];
    let str = false,
      esc = false;
    for (const c of body) {
      if (str) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') str = false;
      } else if (c === '"') str = true;
      else if (c === '{' || c === '[') stack.push(c);
      else if (c === '}' || c === ']') stack.pop();
    }
    let t = body;
    if (str) t += esc ? '\\"' : '"';
    t = t
      .replace(/\s+$/, '')
      .replace(/,$/, '')
      .replace(/,?\s*"[^"]*"\s*:$/, '');
    const closed =
      t +
      stack
        .reverse()
        .map(c => (c === '{' ? '}' : ']'))
        .join('');
    try {
      const v = JSON.parse(closed);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch (e) {}
    const cut = body.lastIndexOf(',');
    if (cut <= 0) break;
    body = body.slice(0, cut);
  }
  return null;
}
/** Parses a model answer: plain JSON, a ```json fence, the first balanced {...} block, or a cut-off answer. */
export function extractJson(text) {
  if (text && typeof text === 'object') return text;
  const s = String(text || '').trim();
  const tryParse = t => {
    try {
      const v = JSON.parse(t);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch (e) {
      return null;
    }
  };
  let v = tryParse(s);
  if (v) return v;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (fence && (v = tryParse(fence[1].trim()))) return v;
  // an answer whose first object never closes was cut off: repair it instead of picking an inner object
  if (!closesAt(s, s.indexOf('{'))) return repairTruncatedJson(s);
  for (let i = s.indexOf('{'); i >= 0; i = s.indexOf('{', i + 1)) {
    let depth = 0,
      str = false,
      esc = false;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (str) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') str = false;
      } else if (c === '"') str = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        if ((v = tryParse(s.slice(i, j + 1)))) return v;
        break;
      }
    }
  }
  return repairTruncatedJson(s);
}
export function httpError(status, detail) {
  const d = detail ? ` (${String(detail).slice(0, 160)})` : '';
  if (status === 401 || status === 403)
    return new CoachError(
      'OpenRouter did not accept your key (401). Check it in Settings → AI coach, or create a new one at openrouter.ai/keys.',
      'auth',
    );
  if (status === 402)
    return new CoachError(
      'Your OpenRouter account has no credit left (402). Add some at openrouter.ai/credits, or choose a free model in Settings → AI coach.',
      'credit',
    );
  if (status === 404 || status === 400)
    return new CoachError(
      `OpenRouter does not know this model or rejected the request (${status}). Check the model name in Settings → AI coach.${d}`,
      'model',
    );
  if (status === 429)
    return new CoachError(
      'Too many requests (429). Wait a minute and try again, or pick another model.',
      'rate',
    );
  return new CoachError(`OpenRouter had a problem (${status}). Try again in a moment.${d}`, 'server');
}
/** The model or provider refused a request that carried an image and / or audio. */
export function mediaError(kinds) {
  const need = kinds.includes('audio')
    ? 'a model that can listen to audio (for example google/gemini-2.5-flash or openai/gpt-4o-audio-preview)'
    : 'a model that can see images (for example openai/gpt-4o or google/gemini-2.5-flash)';
  return new CoachError(
    `This model could not take the ${kinds.join(' and ')} you attached. Choose ${need} in Settings → AI coach, or switch the attachment off and ask again.`,
    'media',
  );
}
/** 'image' / 'audio' parts used in a message list's last user turn. */
export function mediaKinds(messages) {
  const last = [...messages].reverse().find(m => m.role === 'user');
  const out = [];
  if (last && Array.isArray(last.content))
    for (const p of last.content) {
      const k = p.type === 'image_url' ? 'image' : p.type === 'input_audio' ? 'audio' : null;
      if (k && !out.includes(k)) out.push(k);
    }
  return out;
}
function textOf(data) {
  const c =
    data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (Array.isArray(c)) return c.map(p => (p && p.text) || '').join('');
  return typeof c === 'string' ? c : '';
}
/** POSTs a chat request and resolves to { data, text, cutOff }. Maps every failure to a CoachError. */
async function post(body, { key, referer, signal, timeoutMs = TIMEOUT_MS, fetchFn, media }) {
  if (!key) throw new CoachError('No OpenRouter key yet. Add one in Settings → AI coach.', 'nokey');
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  const onAbort = () => ctl.abort();
  if (signal) signal.aborted ? ctl.abort() : signal.addEventListener('abort', onAbort);
  try {
    let res;
    try {
      res = await (fetchFn || fetch)(ENDPOINT, {
        method: 'POST',
        signal: ctl.signal,
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
          'HTTP-Referer': referer || 'https://gbmd.github.io/openkeys/',
          'X-Title': 'OpenKeys',
        },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (timedOut)
        throw new CoachError(
          `The coach took longer than ${Math.round(timeoutMs / 1000)} seconds. Try again.`,
          'timeout',
        );
      if (signal && signal.aborted) throw new CoachError('Cancelled.', 'abort');
      throw new CoachError(
        "Couldn't reach OpenRouter. Check your internet connection (or an ad blocker) and try again.",
        'network',
      );
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {}
    const errMsg = data && data.error && (data.error.message || data.error);
    if (!res.ok) {
      if (media && [400, 404, 415, 422].includes(res.status)) throw mediaError(media);
      throw httpError(res.status, typeof errMsg === 'string' ? errMsg : '');
    }
    if (data && data.error)
      throw httpError(+data.error.code || 500, typeof errMsg === 'string' ? errMsg : '');
    const cutOff = !!(data && data.choices && data.choices[0] && data.choices[0].finish_reason === 'length');
    return { data, text: textOf(data), cutOff };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
/**
 * Sends the report and resolves to the parsed JSON answer (not yet validated).
 * @param {{key: string, model?: string, report: object, referer?: string, signal?: AbortSignal, timeoutMs?: number, fetchFn?: Function}} o
 */
export async function askCoach({ model, report, ...rest }) {
  const { text, cutOff } = await post(buildBody(model, report), rest);
  const out = extractJson(text);
  if (!out)
    throw new CoachError(
      cutOff
        ? 'The answer was cut off before it was complete. Try again, or pick a model without long "thinking" in Settings → AI coach.'
        : 'The coach answered, but not in a form I can read. Try again or pick another model.',
      'format',
    );
  return out;
}
/** Sends the conversation so far; resolves to the answer text (plain text, maybe with a ```json block). */
export async function askFollowup({ model, messages, ...rest }) {
  const kinds = mediaKinds(messages);
  const { text, cutOff } = await post(buildFollowupBody(model, messages), {
    ...rest,
    media: kinds.length ? kinds : null,
  });
  if (!text.trim())
    throw new CoachError(
      cutOff
        ? 'The answer was cut off before it was complete. Try again, or pick a model without long "thinking" in Settings → AI coach.'
        : 'The coach sent an empty answer. Try again.',
      'format',
    );
  return text;
}
