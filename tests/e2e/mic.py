import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIX, URL, CHROME
wav, song, wait = sys.argv[1], sys.argv[2], float(sys.argv[3])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-audio-capture="+os.path.join(FIX,wav),"--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760}); ctx.grant_permissions(["microphone"],origin=URL.rsplit("/",1)[0])
    pg=ctx.new_page(); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(500)
    pg.click("text=Skip for now")
    pg.evaluate("window.LOG=[]; hooks.onNote=(m,src,kind)=>{ if(src==='mic') LOG.push([Math.round(performance.now()),nm(m),Mic.cents,kind]); }")
    pg.click("#bMic"); pg.wait_for_timeout(800)
    pg.evaluate(f"loadSong(findSong('{song}')); start();")
    pg.wait_for_timeout(int(wait*1000))
    r=pg.evaluate("({micOn:Mic.on, sr:AC.sampleRate, hits:G.hits, wrong:G.wrong, step:G.stepIdx, steps:G.steps.length, fin:G.finished, log:LOG})")
    print({k:v for k,v in r.items() if k!='log'})
    print(" ".join(f"{x[0]%100000}:{x[1]}{x[3][0]}" for x in r["log"]))
    pg.screenshot(path=os.path.join(FIX,f"mic_{song}.png"))
    print("ERR",errs)
    b.close()
