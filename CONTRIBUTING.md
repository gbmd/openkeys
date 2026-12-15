# Contributing to OpenKeys

Thanks for helping! Bug reports, recordings of pianos the detector struggles with, new songs and code are all welcome.

## Getting started

```
git clone https://github.com/gbmd/openkeys && cd openkeys
npm install
npm run dev                 # http://localhost:8123 (the microphone needs localhost or https)
```

There is no build step: `index.html` loads `src/main.js` as an ES module and GitHub Pages serves the repo as it is.
On localhost (or with `?debug`) every module export is a live global in the browser console, e.g. `G`, `settings`,
`loadSong(findSong('s_mary'))`.

## Project layout

```
index.html          markup only
css/app.css         styles
src/main.js         entry point and frame loop
src/music/          note names, text song format, hand positions
src/content/        built-in songs, lessons, course, badges
src/import/         MIDI and MusicXML readers
src/state/          saved state, progress, history, IndexedDB
src/coach/          AI coach: report builder, OpenRouter client, answer validator, attachments
src/audio/          sound output, piano-matched synth, DSP, note detector, noise model, microphone
src/input/          screen / computer keyboard, MIDI
src/engine/         practice engine, calibration, recordings
src/render/         canvas drawing
src/ui/             dialogs, library, editor, setup tour, key-choice buttons, controls
tests/unit/         Vitest unit tests
tests/e2e/          browser tests with a fake microphone (Playwright, Python)
tests/tools/        fixture generators, recording replay and evaluation tools
docs/               architecture, AI coach design, images
```

## Checks

```
npm run check        # ESLint (no warnings), Prettier, Vitest
pip install pre-commit && pre-commit install   # once per clone
pre-commit run --all-files                     # gitleaks, file checks, ruff, eslint, prettier
```

Unit tests also run on `git push`. CI runs lint, formatting, unit tests, a gitleaks scan of the whole history, ruff on
the Python tools and HTML validation on every push and pull request.

### Browser tests

```
pip install playwright numpy && playwright install chromium
npm run fixtures     # generate test audio and scores into tests/fixtures/
npm run dev &        # or: python3 -m http.server 8123
npm run test:e2e     # mic detection, low notes, features, timing, setup tour, key buttons, coach
```

They feed generated piano audio into Chrome as a fake microphone. Set `CHROME=/path/to/chrome` to use an installed
Chrome, and `OPENKEYS_URL` to test another server.

## Note detection and real recordings

The detector (`src/audio/detector.js`) is pure code and runs in Node, so it can be tested against recordings:

```
node tests/tools/replay.mjs setup.wav setup-labels.txt            # what the detector hears, per asked note
node tests/tools/replay.mjs setup.wav setup-labels.txt --free     # without knowing the expected note
node tests/tools/eval-noise.mjs                                   # noise robustness report (after npm run fixtures)
node tests/tools/timbre.mjs setup.wav setup-labels.txt            # fit the piano-matched synth model
```

`setup.wav` and its labels come from the app: **Settings → Your data → Setup recording** after running
"Meet your piano". If the app mishears your piano, attaching that recording to an issue is the most useful thing you
can do. Please never commit other people's recordings; `tests/fixtures/` is git-ignored.

## Pull requests

- Keep changes focused; describe what you changed and how you tested it.
- Add or update unit tests for pure logic (`src/music`, `src/audio/detector.js`, `src/coach`, …).
- For detection changes, include before/after numbers from `replay.mjs` / `eval-noise.mjs`.
- Built-in songs must be traditional or in the public domain.
