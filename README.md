# OpenKeys 🎹

A free piano trainer that runs entirely in the browser: one `index.html`, no build step, no server, no account.
Made for people who have never played and can't read music yet.

## Features

- **Meet your piano**: a 3-minute guided start that teaches the keyboard (black-key groups, octaves, middle C, how to find every note) while OpenKeys learns your piano: room noise (mic sensitivity), tuning, how your low notes sound, and your piano's own sound for playback. The session can be downloaded as a WAV with a labels file (Audacity format).

- **Falling notes + sheet music** in sync, keys light up, finger numbers, note names (C D E, German H, or Do Re Mi)
- **Plays with your real piano** through the microphone (pitch detection in the browser), a **MIDI keyboard** (Web MIDI), the on-screen keys or your computer keyboard
- **Wait for me** mode (pauses until you hit the right key) and **Keep tempo** mode with Perfect / Good / Early / Late feedback
- **Timing calibration** for microphone, screen and MIDI delay, plus automatic adjustment while you play
- **Guided course** of 34 steps: first notes, both hands, black keys, chords, scales, note reading, ear training and real pieces
- **Training**: note-reading drills, ear training and an adaptive sight-reading challenge with 5 levels
- **Loop practice** of chosen bars, a tempo trainer that speeds up as you get it right, and a per-bar mistakes report after each run
- **Record yourself**: listen back or save your take as a MIDI file
- **Your own music**: import MusicXML (`.musicxml`, `.mxl` from MuseScore), MIDI files, or type notes in a simple text format; share a song as a link
- **Motivation**: daily goal, streaks, 14-day chart, badges
- **Your data stays local**: everything is saved in the browser; download and load a save file to back up or move devices

## Run it

- **GitHub Pages**: Settings → Pages → Deploy from branch → `main` / root. The app is then at `https://<user>.github.io/openkeys/`.
- **Locally**: `python3 -m http.server` in this folder, then open http://localhost:8000. The microphone needs https or localhost, so opening the file directly only works without the mic.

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

## Tests

`tests/` has the Playwright scripts used during development, including a microphone test that feeds generated piano audio into Chrome as a fake mic:

```
cd tests
python3 mkwav.py mary.wav "64 62 60 62 64 64 64 62 62 62 64 67 67 64 62 60 62 64 64 64 64 62 62 64 62 60" 0.55
python3 mkxml.py
(cd .. && python3 -m http.server 8123 &)
python3 tmic.py mary.wav s_mary 20      # mic detection
python3 t2.py                           # features
python3 t3.py                           # timing / calibration
python3 mkreal.py r.wav "38 50 57 38" 1.1 && python3 tlow.py r.wav "D2 D3 A3 D2" 8   # realistic low notes (HPF=, DETUNE=, SEED= env vars)
python3 mkreal.py tour.wav "60 36 38 40 43 45 48 50 55 57 64 67 72 79 84" 3.4 5.0 && python3 ttour.py   # full setup run
```

They need `pip install playwright numpy` and `playwright install chromium` (or set `CHROME=/path/to/chrome`).

## Credits

- Piano samples: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm (CC BY 3.0), loaded from the Tone.js project's hosting.
- Clef glyphs: Noto Music (Google Fonts).
- All built-in songs are traditional or public domain.
