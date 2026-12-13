import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIX, URL, CHROME
WAV = sys.argv[1] if len(sys.argv) > 1 else "tour.wav"
LISTEN = float(sys.argv[2]) if len(sys.argv) > 2 else 61
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-audio-capture="+os.path.join(FIX,WAV)+"%noloop","--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760},device_scale_factor=2,accept_downloads=True); ctx.grant_permissions(["microphone"],origin=URL.rsplit("/",1)[0])
    pg=ctx.new_page(); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(600)
    pg.screenshot(path=FIX+"/tour0.png")
    pg.click("#hTour"); pg.wait_for_timeout(300); pg.click("#msg button.pri"); pg.wait_for_timeout(300)
    pg.screenshot(path=FIX+"/tour1.png")
    pg.click("#msg button.pri"); pg.wait_for_timeout(300); pg.screenshot(path=FIX+"/tour2.png")
    pg.click("#msg button.pri"); pg.wait_for_timeout(300)
    pg.click("#msg button.pri")  # start listening
    pg.wait_for_timeout(9000); pg.screenshot(path=FIX+"/tour3.png")
    pg.wait_for_timeout(int((LISTEN-9)*1000))
    print(pg.evaluate("({msg:document.querySelector('#msg').innerText, piano:state.piano, sens:settings.micSens, sound:settings.piano, timbre:(state.piano.timbre?state.piano.timbre.n.length:0), labels:TOUR.labels.length})"))
    pg.screenshot(path=FIX+"/tour4.png")
    with pg.expect_download() as d1: pg.click("text=Download recording")
    d1.value.save_as(FIX+"/calib.wav")
    pg.wait_for_timeout(1500)
    print("wav bytes", os.path.getsize(FIX+"/calib.wav"))
    print(pg.evaluate("TOUR.lab.split('\\n').slice(0,14).join(' | ')"))
    pg.click("text=Done"); pg.wait_for_timeout(500)
    print(pg.evaluate("({song:G.song.id, kb:[G.kbLo,G.kbHi], tour:TOUR.on})"))
    print("ERR",errs); b.close()
