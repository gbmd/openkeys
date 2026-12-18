<div align="center">

# OpenKeys 🎹

**A free piano trainer that listens to your real piano, right in the browser.**
No install, no account, no subscription. Your progress stays on your device.

[**▶ Open the app**](https://gbmd.github.io/openkeys/) ·
[How it works](docs/ARCHITECTURE.md) ·
[AI coach](docs/AI_COACH.md) ·
[Contributing](CONTRIBUTING.md)

[![CI](https://github.com/gbmd/openkeys/actions/workflows/ci.yml/badge.svg)](https://github.com/gbmd/openkeys/actions/workflows/ci.yml)
[![Pages](https://github.com/gbmd/openkeys/actions/workflows/pages.yml/badge.svg)](https://github.com/gbmd/openkeys/actions/workflows/pages.yml)
![No build step](https://img.shields.io/badge/build-none-4fa3ff)
![Runs offline-first](https://img.shields.io/badge/data-stays%20on%20your%20device-3ddc84)

<img src="docs/images/desktop-play.png" alt="OpenKeys playing Ode to Joy with both hands: sheet music on top, falling notes, lit keys" width="760">

</div>

Made for people who have never played and can't read music yet. Put your phone or laptop on the piano,
let OpenKeys hear you, and follow the course from "find middle C" to Für Elise.

<p align="center">
  <img src="docs/images/phone-start.png" alt="Start screen with hand position hint" width="190">
  <img src="docs/images/phone-play.png" alt="Playing the Minuet in G with sheet music and falling notes" width="190">
  <img src="docs/images/phone-course.png" alt="Practice sheet with daily goal and course" width="190">
  <img src="docs/images/phone-setup.png" alt="Meet your piano: black-key groups" width="190">
</p>

## Features

**Learn**
- **Meet your piano**: a 3-minute guided start. You learn the keyboard (black-key groups, octaves, middle C, how to find every note) while OpenKeys learns your piano: room noise, tuning, how your low notes sound and how your piano sounds.
- **Guided course** of 34 steps: first notes, both hands, black keys, chords, scales, note reading, ear training and real pieces.
- **Training**: note-reading drills, ear training and an adaptive sight-reading challenge with 5 levels.
- **Hand position hints** before every piece: which finger goes on which key.

**Play**
- **Your real piano** through the microphone (pitch detection in the browser, tuned to your piano and room), a **MIDI keyboard**, the on-screen keys or your computer keyboard.
- **Falling notes + sheet music** in sync, keys light up, finger numbers, note names (C D E, German H, or Do Re Mi).
- **Wait for me** mode (pauses until you hit the right key) and **Keep tempo** mode with Perfect / Good / Early / Late feedback.
- **Hands-free buttons**: answer dialogs like *Again* or *Next* by playing a key.
- **Timing calibration** for mic, screen and MIDI delay.

**Practise smarter**
- **Loop** chosen bars, a **tempo trainer** that speeds up as you get it right, and a **mistakes-per-bar** report after each run.
- **Record yourself**: listen back or save your take as a MIDI file.
- **AI coach (optional)**: bring your own [OpenRouter](https://openrouter.ai) key and get short, specific advice with one-tap actions and a follow-up chat. Only a note-and-timing summary is sent by default; you choose what else to attach. See [docs/AI_COACH.md](docs/AI_COACH.md).
- **Motivation**: daily goal, streaks, 14-day chart, badges.

**Your music, your data**
- **Import** MusicXML (`.musicxml`, `.mxl` from MuseScore) and MIDI files, or type notes in a simple text format. Share a song as a link.
- **Everything is stored in your browser** (with persistent-storage protection). Download a save file to back up or move devices.
- **"Matched to my piano"** playback: a synth that imitates your piano's sound from a few measured numbers. No recorded audio is ever played back or uploaded.

## Use it

Open **https://gbmd.github.io/openkeys/** in Chrome, Edge, Firefox or Safari, on a phone, tablet or laptop.
For the microphone, allow access when asked and put the device close to the piano. A MIDI keyboard works in Chrome and Edge.
You can also install it as an app from the browser menu.

## Write your own songs

```
title: My song
bpm: 90
meter: 4/4

RH: C4 D4 E4:2 | C4+E4+G4:4 | R:1 G4@5 F4@4 E4@3
LH: C3:4 | C3:4 | G2:4
```

- `C4` note (middle C = C4, no number = octave 4), `F#4` / `Bb3` sharp and flat
- `meter:` time signature (`3/4`, `6/8` …). An upbeat starts with a rest: `R:2 G4 | …` in 3/4
- `:2` length in beats = quarter notes (`:1/2`, `:3/2` …), default 1
- `C4+E4+G4` chord, `R` rest, `@3` finger number
- `RH:` / `LH:` start a hand's line; both hands run in parallel. `|` bar lines are optional, `//` comments.

## Develop

Plain ES modules, no build step: the repo is the site.

```
npm install
npm run dev          # local server on http://localhost:8123
npm run check        # lint + formatting + unit tests
```

Project layout, tests, the recording replay tools and the checks that run before commits and in CI are described in
[CONTRIBUTING.md](CONTRIBUTING.md). How the app works inside (data flow, note detection, saved data) is in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Privacy

OpenKeys has no server. Settings, progress and your songs live in your browser's storage. Microphone audio is analysed
on your device and never uploaded. The optional AI coach sends a summary of your playing (and only the attachments you
tick) to OpenRouter with your own key. See [SECURITY.md](SECURITY.md).

## Credits

- Piano samples: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm (CC BY 3.0), loaded from the Tone.js project's hosting.
- Clef glyphs: Noto Music (Google Fonts).
- All built-in songs are traditional or public domain.
