# Security and privacy

## What OpenKeys stores and sends

- **No server, no account.** The app is a static site. Settings, progress, history, your songs and the piano
  calibration are stored in your browser (localStorage and IndexedDB) and nowhere else.
- **Microphone audio** is analysed on your device. It is never uploaded. During "Meet your piano" the session is
  recorded locally so you can download it (Settings → Your data → Setup recording); it is not sent anywhere.
- **Save files** you download contain progress, settings and your songs, but never your OpenRouter key.
- **AI coach (optional, off by default):** your OpenRouter key is stored in your browser and sent only to
  `openrouter.ai`. A coach request contains a summary of your playing (notes, timings, mistakes) and only the extras
  you tick (key presses, history, setup, a piano-roll image or a recording of the last run). "What is sent" in the
  coach sheet shows exactly that. OpenRouter forwards it to the model provider you chose.
- **Third-party requests:** grand-piano samples from `tonejs.github.io` (when that sound is selected) and the Noto Music
  font from Google Fonts.

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's
[private vulnerability reporting](https://github.com/gbmd/openkeys/security/advisories/new) for this repository, or
contact the maintainer directly. Include steps to reproduce and the browser you used.

## Secrets in the repository

A gitleaks scan runs on every commit (pre-commit) and on the full history in CI.
