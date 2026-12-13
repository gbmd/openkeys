import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIX, URL, CHROME
# Dialog buttons get piano keys: C = 1st, E = 2nd, G = 3rd button.
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        "--use-file-for-fake-audio-capture=" + os.path.join(FIX, "choice_e4.wav") + "%noloop", "--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 390, "height": 760}); ctx.grant_permissions(["microphone"], origin=URL.rsplit("/", 1)[0])
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(600); pg.click("text=Skip for now"); pg.wait_for_timeout(300)
    print("caps on start dialog:", pg.evaluate("[...document.querySelectorAll('#msg .keycap')].map(k=>k.textContent)"))
    # 1) computer keyboard: E = 2nd button (Listen)
    pg.wait_for_timeout(800); pg.keyboard.press("d")  # D key = E4
    pg.wait_for_timeout(500); print("E via keyboard -> listening demo:", pg.evaluate("G.demo&&G.playing"))
    pg.evaluate("pause()"); pg.wait_for_timeout(300)
    # 2) results dialog: C = Again
    pg.evaluate("loadSong(findSong('l1')); start(); G.steps.forEach(s=>s.notes.forEach(n=>{noteOn(n.m,'key');noteOff(n.m,'key')})); G.beat=G.endBeat")
    pg.wait_for_timeout(1200)
    print("results caps:", pg.evaluate("[...document.querySelectorAll('#sRes .keycap')].map(k=>k.parentElement.firstChild.textContent.trim()+' '+k.textContent)"))
    pg.screenshot(path=FIX + "/keychoice_results.png")
    pg.evaluate("noteOn(60,'key')"); pg.wait_for_timeout(500)
    print("C -> Again (playing again):", pg.evaluate("G.playing && document.querySelector('#sRes').hidden"))
    pg.evaluate("pause(); loadSong(findSong('s_mary'))"); pg.wait_for_timeout(300)
    # 3) real audio: microphone hears an E4 while the start dialog is open -> Listen
    pg.evaluate("Mic.start()"); pg.wait_for_timeout(5000)
    print("E4 via mic -> listening demo:", pg.evaluate("G.demo&&G.playing"), "via", pg.evaluate("Mic.lastVia"))
    print("ERR", errs); b.close()
