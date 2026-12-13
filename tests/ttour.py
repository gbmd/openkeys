import os, json
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); CHROME=os.environ.get("CHROME") or None
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-audio-capture="+os.path.join(HERE,"tour.wav")+"%noloop","--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760},device_scale_factor=2,accept_downloads=True); ctx.grant_permissions(["microphone"],origin="http://localhost:8123")
    pg=ctx.new_page(); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
    pg.goto("http://localhost:8123/index.html"); pg.wait_for_timeout(600)
    pg.screenshot(path=HERE+"/tour0.png")
    pg.click("#hTour"); pg.wait_for_timeout(300); pg.click("#msg button.pri"); pg.wait_for_timeout(300)
    pg.screenshot(path=HERE+"/tour1.png")
    pg.click("#msg button.pri"); pg.wait_for_timeout(300); pg.screenshot(path=HERE+"/tour2.png")
    pg.click("#msg button.pri"); pg.wait_for_timeout(300)
    pg.click("#msg button.pri")  # start listening
    pg.wait_for_timeout(9000); pg.screenshot(path=HERE+"/tour3.png")
    pg.wait_for_timeout(52000)
    print(pg.evaluate("({msg:document.querySelector('#msg').innerText, piano:state.piano, sens:settings.micSens, sound:settings.piano, mine:MINE.buf.size, labels:TOUR.labels.length})"))
    pg.screenshot(path=HERE+"/tour4.png")
    with pg.expect_download() as d1: pg.click("text=Download recording")
    d1.value.save_as(HERE+"/calib.wav")
    pg.wait_for_timeout(1500)
    print("wav bytes", os.path.getsize(HERE+"/calib.wav"))
    print(pg.evaluate("TOUR.lab.split('\\n').slice(0,14).join(' | ')"))
    pg.click("text=Done"); pg.wait_for_timeout(500)
    print(pg.evaluate("({song:G.song.id, kb:[G.kbLo,G.kbHi], tour:TOUR.on})"))
    print("ERR",errs); b.close()
