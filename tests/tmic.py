import sys
from playwright.sync_api import sync_playwright
import os
HERE=os.path.dirname(os.path.abspath(__file__))
CHROME=os.environ.get("CHROME") or None  # default: Playwright's bundled Chromium
wav, song, wait = sys.argv[1], sys.argv[2], float(sys.argv[3])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-audio-capture="+os.path.join(HERE,wav),"--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760}); ctx.grant_permissions(["microphone"],origin="http://localhost:8123")
    pg=ctx.new_page(); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("http://localhost:8123/index.html"); pg.wait_for_timeout(500)
    pg.click("text=Skip for now")
    pg.evaluate("window.LOG=[]; const o=window.noteOn; window.noteOn=function(m,src,v){ if(src==='mic') { const r=o(m,src,v); LOG.push([Math.round(performance.now()),nm(m),Mic.cents,G.pressed.get(m).kind]); return r; } return o(m,src,v); }")
    pg.click("#bMic"); pg.wait_for_timeout(800)
    pg.evaluate(f"loadSong(findSong('{song}')); start();")
    pg.wait_for_timeout(int(wait*1000))
    r=pg.evaluate("({micOn:Mic.on, sr:AC.sampleRate, hits:G.hits, wrong:G.wrong, step:G.stepIdx, steps:G.steps.length, fin:G.finished, log:LOG})")
    print({k:v for k,v in r.items() if k!='log'})
    print(" ".join(f"{x[0]%100000}:{x[1]}{x[3][0]}" for x in r["log"]))
    pg.screenshot(path=os.path.join(HERE,f"mic_{song}.png"))
    print("ERR",errs)
    b.close()
