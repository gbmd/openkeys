import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIX, URL, CHROME
wav=sys.argv[1]; src=sys.argv[2]; wait=float(sys.argv[3]) if len(sys.argv)>3 else 16
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-audio-capture="+os.path.join(FIX,wav),"--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760}); ctx.grant_permissions(["microphone"],origin=URL.rsplit("/",1)[0])
    pg=ctx.new_page(); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(500); pg.click("text=Skip for now")
    pg.evaluate("window.LOG=[]; hooks.onNote=(m,s,kind)=>{ if(s==='mic') LOG.push(nm(m)+kind[0]); }")
    pg.click("#bMic"); pg.wait_for_timeout(500)
    pg.evaluate(f"state.custom=[{{id:'tlow',title:'low',bpm:60,beatsPerBar:4,src:'LH: {src}'}}]; settings.octTol=false; loadSong(findSong('tlow')); start();")
    pg.wait_for_timeout(int(wait*1000))
    print(pg.evaluate("({hits:G.hits,wrong:G.wrong,step:G.stepIdx+'/'+G.steps.length})"), ' '.join(pg.evaluate("LOG")))
    print("ERR",errs); b.close()
