# Architecture

OpenKeys is a static web app: plain ES modules, no build step. `index.html` holds the markup,
`css/app.css` the styles and `src/main.js` is the entry point. GitHub Pages serves the repo as is.

## Data flow

```
 microphone ─► audio/mic.js ──► audio/detector.js ─┐
 MIDI keyboard ─► input/midi.js ───────────────────┼─► engine.noteOn ─► judge / score ─► ui
 screen + computer keys ─► input/keys.js ──────────┘          ▲
                                                               │ expected notes (current step)
 render/canvas.js ◄── engine state (G) ◄── main.js frame loop ─┘
```

Every animation frame `main.js` calls `advance()` (move the playhead, auto-play the other hand,
count misses), `Mic.process()` (feed the latest 4096 samples to the detector), `tourTick()`,
then `draw()` and `hud()`.

## Folders

| Folder         | What lives there                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/music/`   | Note names, the text song format (`parseNotation` / `toNotation`)                                                                                                               |
| `src/content/` | Built-in lessons, songs, drills, course order, badges, exercise generators                                                                                                      |
| `src/import/`  | MIDI file and MusicXML / .mxl readers                                                                                                                                           |
| `src/state/`   | Saved state (localStorage), progress and badges, IndexedDB, persistent storage                                                                                                  |
| `src/audio/`   | Output (synth, grand samples, the piano-matched synth), timbre analysis, DSP, the pure `Detector`, the microphone                                                               |
| `src/input/`   | Pointer/computer keyboard and Web MIDI input                                                                                                                                    |
| `src/engine/`  | Practice engine (timing, judging, loops, latency), calibration, recordings                                                                                                      |
| `src/render/`  | Canvas drawing: falling notes, keyboard, grand staff                                                                                                                            |
| `src/coach/`   | AI coach: `report.js` (run / check-in report, pure), `openrouter.js` (request, system prompt, JSON extraction, errors), `validate.js` (checks the answer against the app, pure) |
| `src/ui/`      | Sheets and dialogs: library, editor, import/export, loop, settings wiring, the setup tour                                                                                       |

## Note detection (`src/audio/detector.js`)

Pure code, no Web Audio, so it runs in the browser and in Node:

0. **Background model** (`audio/noise.js`, `ADAPT` in `detector.js`). The detector keeps a per-bin noise power
   spectrum (rumble, fan, mains hum, a fridge's tone). The setup's 3 s quiet phase learns it (`learn: true`);
   afterwards it follows the room: down fast, up slowly (and slower still while a note sounds, so a held note
   never becomes "noise"). Every spectrum the note logic looks at (`notePresent`, `tonalShare`, `subEv`,
   `lowFix`) has `k * noise` subtracted first (floored at 0), so steady hum/fan/fridge tones no longer look
   like notes and no longer dilute the tonal share of real ones. A scalar floor of the level above 150 Hz is
   tracked the same way. The profile is stored compactly in `state.piano.noise` (~600 chars) and loaded when the
   microphone starts, so the first seconds are already adapted.
1. **Onsets** from the RMS envelope of a 4th-order high-pass at 150 Hz (rumble, 50/100/150 Hz hum and the
   ~130 Hz key knock do not trigger it). "Loud" is `max(2 x background floor, 0.5 x settings.micSens threshold)`:
   in a noisy room the threshold follows the noise, in a quiet one quiet notes get through.
2. **Expected notes first**: the engine tells the detector which notes it waits for. If one of them is
   clearly present in the (noise-subtracted) spectrum (`notePresent`), it is reported directly. This is robust
   against key knocks, hum and quiet high notes.
3. **YIN pitch** for everything else, with a longer second look for low notes, an overtone check that
   moves octave/fifth errors down (`lowFix`, now also by the odd partials of the lower note, `oddPartials`),
   a tonal-share gate, and rules against knocks (learned frequency), overtones of a ringing note and double
   triggers. Pitches up to G#3 must last ~150 ms: a door thump or knock (a short low sine) dies sooner.

`tests/tools/replay.mjs` runs the detector over a recording, so real-world audio from
"Meet your piano" (WAV + labels) can be used to tune it. `tests/tools/eval-noise.mjs` scores a set of
recordings: asked notes recognised and ghosts (wrong notes, notes in silence), with the asked note expected
and in free mode. `npm run fixtures` builds noisy test recordings (`tests/tools/mknoise.py`: fan, rumble,
hum, fridge tone, babble, door bumps at several SNRs); `mknoise.py --mix` mixes a noise kind into your own
recording. Tunables: `ADAPT` (detector.js), `NOISE` (noise.js). Trade-offs: a spectrum is computed every 3rd
frame while quiet and every frame while a note sounds (~0.1 ms / frame); low pitches up to G#3 are reported
~100 ms later in free mode (expected notes are not affected).

## Piano-matched synth (`src/audio/timbre.js`, `piano-synth.js`)

"Matched to my piano" (`settings.piano === 'mine'`) never plays recorded audio. During "Meet your piano" every
captured note (0.5 s before to 2.1 s after the strike) goes through `analyzeNote()`, which keeps only numbers:

- levels of partials 1..12 relative to the strongest, extrapolated to the strike (peaks must stand 12 dB above the
  local noise floor and 6 dB above the room noise measured before the strike, so hum, rumble and the key knock are
  ignored; per-note levels are pulled towards the note's own spectral tilt);
- decay as `d1 * k^g` dB/s from a robust (Theil-Sen) line over 8-9 frames of ~0.3 s;
- the inharmonicity coefficient B from `f_k = k f0 sqrt(1 + B k^2)` (only with partials up to k >= 6);
- the hammer noise level and colour from the first 30 ms above 1.5 kHz;
- the octave actually played (setup accepts any octave of the asked note).

`buildModel()` keeps these notes (about 1 KB in `state.piano.timbre`, outliers of decay/B replaced by neighbours'
median). `timbreAt()` interpolates piecewise linearly in MIDI for every key (B and decay as ratios to register defaults,
so extrapolation follows the usual trend) and `voiceParams()` turns that into partial frequencies, gains, decays,
1-3 strings with a small detune, and velocity brightness; a gentle bass correction keeps the fundamental audible
(a phone barely hears it). `piano-synth.js` plays a voice with Web Audio: partials 1-4 as sine oscillators with
their own decay envelope (partials 1-2 on every string, for beating), partials 5-8 and 9-12 as two `PeriodicWave`
bands, plus a filtered-noise hammer; at most 18 voices (oldest stolen) and one string when 8+ notes sound.
Without a model ('mine' selected but no setup, or an old setup) the plain synth plays and Settings says to run the
setup again. `tests/tools/timbre.mjs` fits a setup WAV offline and can render the model back for comparison.

## Saved data

- `localStorage["openkeys.v1"]`: settings, progress, stats, badges, custom songs, latency and piano calibration
  (`state.piano`: tuning, knock, low-note thresholds and `noise`, the room's noise spectrum).
- `state.piano.timbre` (in the same localStorage entry): the fitted piano timbre model, about 1 KB of numbers.
- IndexedDB `openkeys/kv`: the last setup recording (`calibWav`, `calibLabels`), for download and diagnostics only. An old `pianoSamples` entry (from earlier versions) is deleted on load.

- `settings.aiKey` / `settings.aiModel`: OpenRouter key and model for the AI coach. The key is never written to save files.
- `state.history[songId]`: the last 8 runs per piece (200 in total), the coach's "how did it go before" data.

## AI coach

See [AI_COACH.md](AI_COACH.md). `engine.finish()` stores `G.lastRun = snapshotRun()` (wrong notes with expected / played / beat,
wait time per step and whether hints were visible, timing per note, note durations) and appends to `state.history`.
`ui/coach.js` builds the report (`coach/report.js`), shows it under "What is sent", calls OpenRouter
(`coach/openrouter.js`), validates the answer (`coach/validate.js`) and renders cards and action buttons.
Nothing is sent unless the user presses "Ask the coach" / "Coach check-in" and has entered a key.

## Debugging

`window.OpenKeys` holds every module. On localhost (or with `?debug`) all exports are also live globals,
so `G`, `settings`, `loadSong(findSong('s_mary'))` etc. work in the console. `hooks.onNote = (m, src, result) => …`
observes every judged note.
