import sys,os
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); CHROME=os.environ.get("CHROME") or None
wav=sys.argv[1]; src=sys.argv[2]; wait=float(sys.argv[3]) if len(sys.argv)>3 else 16
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-audio-capture="+os.path.join(HERE,wav),"--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760}); ctx.grant_permissions(["microphone"],origin="http://localhost:8123")
    pg=ctx.new_page(); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("http://localhost:8123/index.html"); pg.wait_for_timeout(500); pg.click("text=Skip for now")
    pg.evaluate("window.LOG=[]; const o=window.noteOn; window.noteOn=function(m,s,v){ const r=o(m,s,v); if(s==='mic') LOG.push(nm(m)+(G.pressed.get(m)||{kind:'?'}).kind[0]); return r; }")
    pg.click("#bMic"); pg.wait_for_timeout(500)
    pg.evaluate(f"state.custom=[{{id:'tlow',title:'low',bpm:60,beatsPerBar:4,src:'LH: {src}'}}]; settings.octTol=false; loadSong(findSong('tlow')); start();")
    pg.wait_for_timeout(int(wait*1000))
    print(pg.evaluate("({hits:G.hits,wrong:G.wrong,step:G.stepIdx+'/'+G.steps.length})"), ' '.join(pg.evaluate("LOG")))
    print("ERR",errs); b.close()
