"""Run all browser tests. Expects a static server on OPENKEYS_URL (default http://localhost:8123/)
and fixtures from `npm run fixtures`. Prints each test's output; exits non-zero on a crash."""
import os, subprocess, sys
E2E = os.path.dirname(os.path.abspath(__file__))
TESTS = [
    ["mic.py", "mary.wav", "s_mary", "19"],
    ["mic.py", "chords.wav", "l7", "16"],
    ["low_notes.py", "low_phone.wav", "D2 D3 A3 D2 A2 G2 G3 D3 D2 C2 C3 E2 E3 D2", "19"],
    ["features.py"],
    ["timing.py"],
    ["setup_tour.py"],
    ["key_choice.py"],
    ["key_choice_noise.py"],
    ["coach.py"],
]
failed = 0
for t in TESTS:
    print(f"\n=== {' '.join(t)} ===", flush=True)
    r = subprocess.run([sys.executable, os.path.join(E2E, t[0]), *t[1:]], timeout=400)
    failed += r.returncode != 0
sys.exit(1 if failed else 0)
