# OpenKeys 🎹

A free piano trainer that runs entirely in the browser: one `index.html`, no build step, no server, no account.
Made for people who have never played and can't read music yet.

## Features

- **Meet your piano**: a 3-minute guided start that teaches the keyboard (black-key groups, octaves, middle C, how to find every note) while OpenKeys learns your piano: room noise (mic sensitivity), tuning, how your low notes sound, and your piano's sound (partials, decay, inharmonicity), which a built-in synth then imitates for playback ("Matched to my piano"; no recorded audio is ever played back). The session can be downloaded as a WAV with a labels file (Audacity format).

- **Falling notes + sheet music** in sync, keys light up, finger numbers, note names (C D E, German H, or Do Re Mi)
- **Plays with your real piano** through the microphone (pitch detection in the browser), a **MIDI keyboard** (Web MIDI), the on-screen keys or your computer keyboard
- **Wait for me** mode (pauses until you hit the right key) and **Keep tempo** mode with Perfect / Good / Early / Late feedback
- **Timing calibration** for microphone, screen and MIDI delay, plus automatic adjustment while you play
- **Guided course** of 34 steps: first notes, both hands, black keys, chords, scales, note reading, ear training and real pieces
- **Training**: note-reading drills, ear training and an adaptive sight-reading challenge with 5 levels
- **Loop practice** of chosen bars, a tempo trainer that speeds up as you get it right, and a per-bar mistakes report after each run
- **Record yourself**: listen back or save your take as a MIDI file
- **Your own music**: import MusicXML (`.musicxml`, `.mxl` from MuseScore), MIDI files, or type notes in a simple text format; share a song as a link
- **AI coach (optional)**: bring your own [OpenRouter](https://openrouter.ai) key and get advice on your last run or a check-in over recent pieces, with buttons that loop the trouble bars, open a piece or save a practice exercise. Only a short note-and-timing summary is sent (no audio), and you can see exactly what before it goes. See [docs/AI_COACH.md](docs/AI_COACH.md)
- **Motivation**: daily goal, streaks, 14-day chart, badges
- **Your data stays local**: everything is saved in the browser; download and load a save file to back up or move devices

## Run it

- **GitHub Pages**: Settings → Pages → Deploy from branch → `main` / root. No build step: the repo is the site.
- **Locally**: `npm install` once, then `npm run dev` and open http://localhost:8123.
  (Any static server works, e.g. `python3 -m http.server 8123`. The microphone needs https or localhost.)

## Project structure

```
index.html          markup only
css/app.css         styles
src/main.js         entry point and frame loop
src/music/          note names, text song format
src/content/        built-in songs, lessons, course, badges
src/import/         MIDI and MusicXML readers
src/state/          saved state, progress, IndexedDB
src/coach/          AI coach: report builder, OpenRouter client, answer validator
src/audio/          sound output, DSP, note detector, microphone
src/input/          screen / computer keyboard, MIDI
src/engine/         practice engine, calibration, recordings
src/render/         canvas drawing
src/ui/             dialogs, library, editor, setup tour, controls
tests/unit/         Vitest unit tests (npm test)
tests/e2e/          browser tests with a fake microphone (Playwright, Python)
tests/tools/        fixture generators and the recording replay tool
docs/               architecture notes
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit together.

## Development

```
npm install
npm run dev          # local server on :8123
npm test             # unit tests (Vitest)
npm run lint         # ESLint
npm run format       # Prettier
npm run fixtures     # generate test audio/scores (needs python3 + numpy)
npm run test:e2e     # browser tests (needs: pip install playwright numpy; server running)
node tests/tools/replay.mjs setup.wav setup-labels.txt   # replay a "Meet your piano" recording
node tests/tools/timbre.mjs setup.wav setup-labels.txt   # fit the piano-matched synth model to it (--render dir: WAVs + comparison)
node tests/tools/eval-noise.mjs                           # noise robustness report (after npm run fixtures)
```

### Checks before committing

```
pip install pre-commit && pre-commit install   # once per clone
pre-commit run --all-files                     # gitleaks, whitespace/YAML/JSON checks, ruff, eslint, prettier
```

Unit tests run on `git push`. CI (GitHub Actions) runs lint, prettier, unit tests, a gitleaks secret scan over the
whole history, ruff on the Python test tools and HTML validation on every push. Dependabot proposes monthly updates
for npm dev tools and actions.

## Writing songs

```
title: My song
bpm: 90
beats: 4

RH: C4 D4 E4:2 | C4+E4+G4:4 | R:1 G4@5 F4@4 E4@3
LH: C3:4 | C3:4 | G2:4
```

- `C4` note (middle C = C4, no number = octave 4), `F#4` / `Bb3` sharp and flat
- `:2` length in beats (`:1/2`, `:3/2` …), default 1
- `C4+E4+G4` chord, `R` rest, `@3` finger number
- `RH:` / `LH:` start a hand's line; both hands run in parallel. `|` bar lines are optional, `//` comments.

## Credits

- Piano samples: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm (CC BY 3.0), loaded from the Tone.js project's hosting.
- Clef glyphs: Noto Music (Google Fonts).
- All built-in songs are traditional or public domain.
