"""Shared settings for the browser tests.

Start a static server in the repo root first (npm run dev, or python3 -m http.server 8123)
and generate the audio/score fixtures with: npm run fixtures
"""
import os
FIX = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "fixtures")
URL = os.environ.get("OPENKEYS_URL", "http://localhost:8123/index.html")
CHROME = os.environ.get("CHROME") or None  # default: Playwright's bundled Chromium
