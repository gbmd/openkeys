from playwright.sync_api import sync_playwright
import os
HERE=os.path.dirname(os.path.abspath(__file__))
CHROME=os.environ.get("CHROME") or None  # default: Playwright's bundled Chromium
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--autoplay-policy=no-user-gesture-required"])
    pg=b.new_page(viewport={"width":390,"height":760}); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("http://localhost:8123/index.html"); pg.wait_for_timeout(600); pg.click("text=Skip for now")
    # player who presses exactly when the bar visually touches the keyboard (+ given delay, src)
    def run(src,delay):
        pg.evaluate(f"""closeSheets(); settings.mode='play'; settings.speed=1; loadSong(findSong('s_ode')); start();
          window.LOGT=[]; const pend=G.notes.slice();
          (function poll(){{ while(pend.length&&VB>=pend[0].t){{ const n=pend.shift(); setTimeout(()=>{{ noteOn(n.m,'{src}'); noteOff(n.m,'{src}'); }},{delay}); }} if(G.playing) requestAnimationFrame(poll); }})();""")
        pg.wait_for_timeout(24000); print(pg.evaluate("[G.hits,G.wrong,G.missed,G.notes.length]"))
        return pg.evaluate("({fin:G.finished,acc:scoreNow(),timing:document.querySelector('#rTiming').textContent,lat:{...state.lat},aud:audLat()})")
    print("mic first", run("mic",150))
    print("mic, 150ms late    ", run('mic',150))
    print("mic again (learned)", run('mic',150))
    # calibration with simulated MIDI player 80 ms late
    pg.evaluate("closeSheets(); runCal(); const c=G.calib; c.clicks.forEach(ck=>setTimeout(()=>noteOn(64,'midi'), ck-performance.now()+80));")
    pg.wait_for_timeout(8500)
    print("calib", pg.evaluate("({lat:state.lat, msg:document.querySelector('#msg').innerText})"))
    pg.evaluate("openSheet('sSet')"); print(pg.evaluate("document.querySelector('#latStat').textContent"))
    print("ERR",errs); b.close()
