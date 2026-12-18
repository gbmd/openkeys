# Changelog

## Unreleased

- **Time signature** on the staff and next to the tempo; the song editor, the text format (`meter: 6/8`), share links and
  the MusicXML / MIDI import know it. 6/8, 3/8 and 2/2 scores no longer get wrong bar lines.
- **Bars add up**: rests are drawn, notes held over a bar line are tied, bar lines stand in front of the first note
  instead of going through it, and the piece ends with a final bar line.
- Happy Birthday and Für Elise start with their upbeat (all bar lines were one beat off); imported pieces with an upbeat
  too. Note-reading drills have four notes per bar.
- The count-in clicks until the first note; a line starting with a rest (`R:2 ...`) is no longer read as "right hand".

## 0.5.0 (December 2026)

- **AI coach**: bring-your-own OpenRouter key; short advice with one-tap actions (loop bars, open a piece, practise
  an exercise, change settings), a follow-up chat and opt-in attachments (key presses, history, setup, piano-roll
  image, recording of the run). Robust against cut-off answers from "thinking" models.
- **Note detection**: expected-note verification, key-knock and overtone rules, adaptive room-noise model with
  spectral subtraction, onset detection above 150 Hz, click and thump rejection. Tested against a real phone
  recording (15/15 notes) and synthetic noisy rooms (ghost notes 15 → 0).
- **Meet your piano**: guided keyboard intro that calibrates sensitivity, tuning, key knock, room noise and the
  piano's timbre; downloadable session recording with labels.
- **Matched to my piano**: playback synth built from measured partials, decay and inharmonicity (no recorded audio).
- **Hand position hints**, **hands-free buttons** (play a key to answer dialogs), **persistent storage** button, web
  app manifest.
- **Project**: split into ES modules (no build step), Vitest unit tests, Playwright browser tests with a fake
  microphone, ESLint/Prettier, pre-commit with gitleaks, CI and Pages deploy workflows, Dependabot.

## 0.3.0

- Course, daily goal, streaks and badges; loops, tempo trainer and mistakes-per-bar report; Perfect/Early/Late
  feedback; recording and MIDI export; MusicXML import; ear training; adaptive sight-reading; grand-piano samples;
  timing calibration.

## 0.1.0

- First single-file version: falling notes, sheet music, microphone and MIDI input, built-in lessons and songs,
  song editor, MIDI import, save files.
