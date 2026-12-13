import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIX, URL, CHROME
# Household noises (glass clinks, thuds) must not press dialog buttons; a real piano E4 must.
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        "--use-file-for-fake-audio-capture=" + os.path.join(FIX, "clinks_then_e4.wav") + "%noloop", "--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 390, "height": 760}); ctx.grant_permissions(["microphone"], origin=URL.rsplit("/", 1)[0])
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(600); pg.click("text=Skip for now"); pg.wait_for_timeout(300)
    pg.evaluate("window.CL=[]; const st=window.start, ls=window.listen; document.querySelectorAll('#msg button').forEach(b=>b.addEventListener('click',()=>CL.push([Math.round(performance.now()), b.textContent])))")
    pg.evaluate("Mic.start()"); t0 = pg.evaluate("performance.now()")
    pg.wait_for_timeout(8800)
    print("pressed by noises (want none):", pg.evaluate("CL"))
    pg.wait_for_timeout(2500)
    print("pressed after E4 (want Listen):", pg.evaluate("CL.map(c=>c[1])"), "demo:", pg.evaluate("G.demo"))
    print("ERR", errs); b.close()
