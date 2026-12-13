"""Generate the audio and score fixtures used by the browser tests (into tests/fixtures/).

Needs: pip install numpy
"""
import os, subprocess, sys
TOOLS = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(os.path.dirname(TOOLS), "fixtures")
os.makedirs(FIX, exist_ok=True)
MARY = "64 62 60 62 64 64 64 62 62 62 64 67 67 64 62 60 62 64 64 64 64 62 62 64 62 60"
CHORDS = "60+64+67 60+65+69 59+62+67 60+64+67 60+64+67 60+65+69 59+62+67 60+64+67"
LOW = "38 50 57 38 45 43 55 50 38 36 48 40 52 38"
TOUR = "60 36 38 40 43 45 48 50 55 57 64 67 72 79 84"

def run(script, *args, env=None):
    subprocess.run([sys.executable, os.path.join(TOOLS, script), *args], check=True, env={**os.environ, **(env or {})})

run("mkwav.py", os.path.join(FIX, "mary.wav"), MARY, "0.55")
run("mkwav.py", os.path.join(FIX, "chords.wav"), CHORDS, "1.4")
run("mkreal.py", os.path.join(FIX, "low_phone.wav"), LOW, "1.1", env={"HPF": "350", "DETUNE": "-20", "SEED": "3"})
run("mkreal.py", os.path.join(FIX, "tour.wav"), TOUR, "3.4", "5.0", env={"HPF": "200", "DETUNE": "-25"})
run("mkclink.py", os.path.join(FIX, "clinks_then_e4.wav"))
run("mkxml.py")
run("mknoise.py", os.path.join(FIX, "noise"))  # noisy piano for tests/tools/eval-noise.mjs
print("fixtures written to", FIX)
