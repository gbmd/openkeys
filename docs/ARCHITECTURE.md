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

| Folder | What lives there |
| --- | --- |
| `src/music/` | Note names, the text song format (`parseNotation` / `toNotation`) |
| `src/content/` | Built-in lessons, songs, drills, course order, badges, exercise generators |
| `src/import/` | MIDI file and MusicXML / .mxl readers |
| `src/state/` | Saved state (localStorage), progress and badges, IndexedDB, persistent storage |
| `src/audio/` | Output (synth, samples, the user's own piano), DSP, the pure `Detector`, the microphone |
| `src/input/` | Pointer/computer keyboard and Web MIDI input |
| `src/engine/` | Practice engine (timing, judging, loops, latency), calibration, recordings |
| `src/render/` | Canvas drawing: falling notes, keyboard, grand staff |
| `src/ui/` | Sheets and dialogs: library, editor, import/export, loop, settings wiring, the setup tour |

## Note detection (`src/audio/detector.js`)

Pure code, no Web Audio, so it runs in the browser and in Node:

1. **Onsets** from the RMS envelope.
2. **Expected notes first**: the engine tells the detector which notes it waits for. If one of them is
   clearly present in the spectrum (`notePresent`), it is reported directly. This is robust against key
   knocks, hum and quiet high notes.
3. **YIN pitch** for everything else, with a longer second look for low notes, an overtone check that
   moves octave/fifth errors down (`lowFix`), a tonal-share gate, and rules against knocks (learned
   frequency), overtones of a ringing note and double triggers.

`tests/tools/replay.mjs` runs the detector over a recording, so real-world audio from
"Meet your piano" (WAV + labels) can be used to tune it.

## Saved data

- `localStorage["openkeys.v1"]`: settings, progress, stats, badges, custom songs, latency and piano calibration.
- IndexedDB `openkeys/kv`: recorded piano samples (`pianoSamples`) and the last setup recording (`calibWav`, `calibLabels`).

## Debugging

`window.OpenKeys` holds every module. On localhost (or with `?debug`) all exports are also live globals,
so `G`, `settings`, `loadSong(findSong('s_mary'))` etc. work in the console. `hooks.onNote = (m, src, result) => …`
observes every judged note.
