# AI Coach

**Status: implemented** (`src/coach/`, `src/ui/coach.js`; tests in `tests/unit/coach.test.js` and `tests/e2e/coach.py`). The rest of this page is the original plan; deviations are listed here.

Deviations and details:

- Report: extra fields `task` (`run` | `checkin`), `piece.bars`, `piece.notation_bars` (when the notation was cut, e.g. `"1-24 of 40"`), `run.hint_setting`, `run.event_counts`, `run.events_truncated`, `run.wait_ms` (Wait mode summary) and `off_by` (semitones) on wrong-note events. Extra event kinds: `missed`, `extra` (a note when none was expected), `early`, `short_hold` (long notes released too early, MIDI / screen / keyboard only). The notation is cut after the last whole bar that fits ~1500 characters (up to ~3000 if the loop being practised needs it). Note names in events follow the player's naming style.
- Check-in report: `recent` (last 20 runs), `pieces`, `week.minutes`, `next_in_course`, catalog; no notation.
- `loop` actions may carry an optional `id` (needed in a check-in, where there is no current piece).
- Loop passes update `G.lastRun` but are not added to `state.history` (they would flood the 8 slots); only finished runs are. There is no coach button on the loop toast; start a normal run to get one.
- "What is sent" shows the exact report and the system prompt. The sheet opens and sends right when the button is pressed (the button is the consent); the data is visible while waiting.
- The sheet opens on top of the results / Practice sheet; closing it returns there. HTTP 400/404 are reported as "model not known".
- **Brevity scaled to the run**: the prompt asks for one short sentence for short or near-perfect runs (under ~20 notes, or accuracy >= 95% with few events), at most 1 focus point and 2 actions, no strengths; longer or messier runs get at most 2 focus points and 3 actions. Every field is one short sentence, titles at most 6 words. `strengths` and `encouragement` are optional (the UI copes without them). `validate.js` enforces it: focus <= 2, actions <= 3, strengths <= 2, summary <= 220 chars, why/how <= 160, other lines <= 120. `max_tokens` 1600 for the first answer (still room for reasoning models), `reasoning: {effort:'low', exclude:true}`.
- **Follow-up chat** (below the advice in the coach sheet): text input, 3 quick-reply chips and small bubbles. Messages sent: system prompt + report, the first answer (JSON string), a short system instruction (plain text, 1-3 sentences, at most one action in a fenced ```json block), then the follow-up turns. No `response_format`; `max_tokens` 1200. An action in the block goes through `validateAction` and shows as a button under the bubble. At most 8 questions per sheet, history trimmed to the latest turns, a spinner per message, errors inline (the question returns to the input), "Stop" cancels. The conversation lives in memory only and is reset when the sheet is closed or re-asked. "What is sent" lists the follow-up messages too.
- **Attach chips** (`src/coach/attach.js`, `src/coach/roll.js`, `src/ui/coach-attach.js`): opt-in extras for the next follow-up question, off by default, each with its approximate size, reset after sending: full piece (when the report cut it), all key presses (G.take, <= 600 events, ms), more history (30 days + minutes per day), my setup (input, calibration, latency, settings), piano-roll image (900x300 PNG, written notes outlined vs played green / red / grey, sent as `image_url`), recording of the run (mic only, 16 kHz mono WAV sent as `input_audio`, from `Mic.keepStart/keepStop`: in memory only, max 90 s, never stored; goes to OpenRouter and the model provider). Text extras are appended to the question as JSON; image and audio make the user turn an array of parts and are sent only with that turn. If the API answers 400/404/415/422 to a turn with media, the message says to pick a vision / audio capable model. "What is sent" shows each attachment (media as a short description, not base64).
- Default model `openai/gpt-4o-mini`; the key and model are in `settings` (`aiKey`, `aiModel`), the key is excluded from save files and from the import.

Bring your own OpenRouter key and get advice on how to improve, based on how you actually played.

## What the advice can reasonably be about

Things the app can measure reliably, and a teacher would comment on:

| Topic                                                                                                                 | Evidence we have                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Rhythm**: rushing / dragging, uneven eighths, dotted rhythms, holding long notes too short                          | per-note timing offset (ms, Keep tempo mode), note durations from key down/up (MIDI and screen; mic only onsets) |
| **Wrong-note patterns**: neighbour keys, the same note in the wrong octave, black vs white keys, always the same spot | for every wrong note: expected note(s), played note, bar, beat                                                   |
| **Fingering and hand position**: thumb crossings in scales, stretches, jumps outside the five-finger position         | the piece's fingering + where the errors happen (e.g. always at the F after E in a C scale)                      |
| **Hesitation / reading**: long waits before certain notes, needing the key hint                                       | wait time per step (Wait mode), hint shown yes/no, drill results                                                 |
| **Hand coordination**                                                                                                 | errors when both hands play vs one hand, results with the hand filter                                            |
| **Practice strategy**: what to loop, what tempo, when to switch Wait → Keep tempo, which piece next                   | trouble bars, best scores over time, tempo trainer state, course position, streak / minutes                      |
| **Dynamics** (MIDI only)                                                                                              | velocities                                                                                                       |

Out of scope: tone quality, pedalling, posture (we can't see or measure it reliably). The prompt must say so, and the model must not invent such claims.

## What to send: a symbolic performance report, not audio

No raw audio, FFT or samples. LLMs reason well over compact structured data and badly over spectra; audio would also be large, slow, expensive and more private than needed. The app already turns sound into notes, so we send **notes and timings**:

```jsonc
{
  "app": "OpenKeys", "version": 1,
  "player": { "level_hint": "beginner", "course_step": "12/34", "streak_days": 3, "minutes_total": 95,
              "input": "mic|midi|screen", "note_names": "letters|german|solfege" },
  "piece": { "id": "s_ode", "title": "Ode to Joy", "bpm": 96, "beats_per_bar": 4, "hands": "R",
             "notation": "E4 E4 F4 G4 | G4 F4 E4 D4 | ..." },          // our text format, ≤ ~1500 chars, else first bars
  "run": { "mode": "wait|play", "speed": 0.75, "loop_bars": [4, 5] | null, "hand": "both|R|L",
           "accuracy": 86, "hits": 26, "wrong": 4, "missed": 1, "best_streak": 12,
           "timing_ms": { "mean": 42, "sd": 61, "early": 2, "late": 7 },  // play mode only
           "bars": [ { "bar": 4, "errors": 3, "mean_ms": 80 } ],          // only bars with something to say
           "events": [                                                     // capped (~80), most informative first
             { "bar": 4, "beat": 2.5, "expected": ["D4"], "played": "E4", "kind": "wrong" },
             { "bar": 6, "beat": 1, "expected": ["C4"], "kind": "late", "ms": 140 },
             { "bar": 2, "beat": 3, "expected": ["F4"], "kind": "hesitation", "wait_ms": 3200, "hint_shown": true } ] },
  "history": [ { "date": "2026-12-12", "accuracy": 71, "mode": "wait", "speed": 0.6 } ],   // last ~8 runs of this piece
  "catalog": [ { "id": "l5", "title": "5 · Black keys" }, ... ]   // ids the model may recommend
}
```

Privacy: only this report goes out (shown to the user before sending, collapsible "What is sent"). The key stays in localStorage on the device and is sent only to openrouter.ai.

## What comes back: structured, actionable JSON

Ask for JSON only (OpenRouter `response_format: {type: "json_object"}` where supported; otherwise parse the first `{…}` block):

```jsonc
{
  "summary": "one or two sentences, encouraging and specific",
  "strengths": ["…"],
  "focus": [{ "title": "Thumb under after E", "why": "4 of your 6 mistakes were at bar 3 …", "how": "…" }], // max 3
  "actions": [
    // each becomes a button in the app
    { "type": "loop", "bars": [3, 4], "speed": 0.6, "mode": "wait", "label": "Loop bars 3–4 slowly" },
    { "type": "song", "id": "sc_c", "label": "Warm up with the C scale" },
    {
      "type": "exercise",
      "title": "Thumb crossing drill",
      "bpm": 60,
      "notation": "C4@1 D4@2 E4@3 F4@1 | E4@3 F4@1 E4@3 D4@2 | C4:4",
    },
    { "type": "settings", "mode": "play", "speed": 0.75, "label": "Try Keep tempo at 75%" },
  ],
  "encouragement": "short closing line",
}
```

The app validates everything: song ids must exist, bars within range, speed 0.25–1.5, exercises must parse with `parseNotation` without errors (≤ 64 notes, range A0–C8); invalid actions are dropped silently. An exercise is offered as "Practise this" (saved to My songs when chosen).

## Where it shows up

- **Results sheet**: "🤖 Ask the coach" (after any finished run, also after loop passes via the loop's toast/results).
- **Practice sheet**: "🤖 Coach check-in" uses the last runs across pieces (overall progress, what to practise this week).
- A **Coach sheet** renders summary, strengths, focus cards, action buttons and a "What is sent" expander; a spinner while waiting; clear errors (no key, invalid key 401, rate limit 429, network).
- **Settings → AI coach**: OpenRouter key (password field, "Get a key" link to https://openrouter.ai/keys), model (default a capable, cheap model, free text allowed), "Remove key", short privacy note. Off by default: no key → buttons explain how to enable.

## Data to start recording (engine)

Per run, kept in memory and summarised into the report:

- wrong notes: `{beat, expected: [midi], played: midi}` (judge() in engine.js already knows both)
- per-step wait time in Wait mode and whether hints were visible
- note-off times for durations (G.rec already has on/off)
- per-piece run history (date, accuracy, mode, speed, loop) persisted in `state.history[songId]` (cap 8 per piece, 200 total)

## Prompting

System prompt: a kind, concrete piano teacher for adult beginners; only use the data given; no claims about tone, posture or pedal; reference bars/beats and note names in the user's naming style; max 3 focus points; prefer actions the app can do; exercises must use the documented notation (include a 6-line cheat sheet) and stay within the piece's hand range; JSON only.
Keep requests small (≈2–4k input tokens), `max_tokens` ≈ 900, `temperature` 0.4. Headers: `HTTP-Referer` = page URL, `X-Title: OpenKeys`.

## Testing

- Unit: report builder (from a synthetic run), response validator (bad ids, bad notation, out-of-range bars dropped).
- E2E: Playwright with `page.route('https://openrouter.ai/**')` returning a canned JSON response; check the coach sheet, that buttons trigger loop/song/exercise, and that the request body matches the report and has no audio.
