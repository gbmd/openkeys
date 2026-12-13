import struct, json, sys, time
from playwright.sync_api import sync_playwright
import os
HERE=os.path.dirname(os.path.abspath(__file__))
CHROME=os.environ.get("CHROME") or None  # default: Playwright's bundled Chromium

URL = "http://localhost:8123/index.html"
OUT = HERE+"/"

def vlq(n):
    b = [n & 0x7f]; n >>= 7
    while n: b.insert(0, (n & 0x7f) | 0x80); n >>= 7
    return bytes(b)

def make_midi(path):
    ppq = 480
    def track(notes, tempo=False):
        ev = b""
        if tempo: ev += vlq(0) + b"\xff\x51\x03" + (500000).to_bytes(3, "big")
        evs = []
        for t, d, m in notes:
            evs.append((int(t*ppq), b"\x90" + bytes([m, 90])))
            evs.append((int((t+d)*ppq), b"\x80" + bytes([m, 0])))
        evs.sort(key=lambda e: (e[0], e[1][0] != 0x80))
        last = 0
        for tk, e in evs:
            ev += vlq(tk-last) + e; last = tk
        ev += vlq(0) + b"\xff\x2f\x00"
        return b"MTrk" + struct.pack(">I", len(ev)) + ev
    rh = [(i, 1, m) for i, m in enumerate([64,64,65,67,67,65,64,62,60,60,62,64])]
    lh = [(0, 4, 48), (4, 4, 43), (8, 4, 48)]
    data = b"MThd" + struct.pack(">IHHH", 6, 1, 3, ppq) + track([], True) + track(rh) + track(lh)
    open(path, "wb").write(data)

make_midi(OUT + "ode.mid")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, has_touch=True)
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(800)
    pg.screenshot(path=OUT + "01_help.png")
    pg.click("text=Skip for now"); pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + "02_start.png")

    # round trip of all builtin songs
    rt = pg.evaluate("""() => BUILTIN.filter(s=>!s.gen).map(s=>{
        const txt=toNotation(s,true); const p=parseNotation(txt);
        const key=n=>n.t.toFixed(3)+'/'+n.m+'/'+n.h;
        const a=s.notes.map(key).join(','), b=p.notes.map(key).join(',');
        return [s.id, s.notes.length, p.notes.length, a===b, p.errors.length];
    })""")
    print("roundtrip", rt)

    # play Mary with keyboard-sourced notes
    pg.evaluate("loadSong(findSong('s_mary')); start();")
    pg.wait_for_timeout(1500)
    pg.screenshot(path=OUT + "03_playing.png")
    steps = pg.evaluate("G.steps.map(s=>s.notes.map(n=>n.m))")
    pg.evaluate("noteOn(61,'key')")  # wrong note
    for st in steps:
        for m in st:
            pg.evaluate(f"noteOn({m},'key'); noteOff({m},'key')")
        pg.wait_for_timeout(60)
    pg.evaluate("G.beat=G.endBeat-0.2")
    pg.wait_for_timeout(800)
    print("after mary", pg.evaluate("({hits:G.hits,wrong:G.wrong,fin:G.finished,res:!document.querySelector('#sRes').hidden, prog:state.progress.s_mary})"))
    pg.screenshot(path=OUT + "04_results.png")

    # play mode with perfectly timed keys
    pg.evaluate("closeSheets(); settings.mode='play'; loadSong(findSong('s_ode')); start(); const bps=bpsNow(), b0=G.beat; for(const n of G.notes){ setTimeout(()=>{noteOn(n.m,'key'); setTimeout(()=>noteOff(n.m,'key'),80);}, (n.t-b0)/bps*1000+20); }")
    pg.wait_for_timeout(23000)
    print("play mode ode", pg.evaluate("({hits:G.hits,wrong:G.wrong,missed:G.missed,fin:G.finished,acc:document.querySelector('#rAcc').textContent})"))
    pg.evaluate("settings.mode='wait'")
    # midi import via file input
    pg.evaluate("closeSheets()")
    pg.set_input_files("#file", OUT + "ode.mid")
    pg.wait_for_timeout(500)
    print("midi import", pg.evaluate("({title:G.song.title,bpm:G.song.bpm,n:G.song.notes.length,src:G.song.src, hands:[...new Set(G.song.notes.map(n=>n.h))]})"))

    # Für Elise both hands drawing, desktop-ish landscape
    pg.set_viewport_size({"width": 844, "height": 390})
    pg.evaluate("loadSong(findSong('s_elise')); start();")
    pg.wait_for_timeout(2200)
    pg.screenshot(path=OUT + "05_elise_landscape.png")
    pg.set_viewport_size({"width": 390, "height": 760})
    pg.evaluate("loadSong(findSong('d4')); start();")
    pg.wait_for_timeout(4200)
    pg.screenshot(path=OUT + "06_drill.png")
    pg.evaluate("pause(); openSheet('sLib')")
    pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + "07_lib.png")
    pg.evaluate("openEditor(findSong('s_ode2'))")
    pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + "08_editor.png")
    pg.evaluate("openSheet('sSet')")
    pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + "09_settings.png", full_page=True)
    # play mode with chord lesson
    pg.evaluate("closeSheets(); settings.mode='play'; loadSong(findSong('l7')); start();")
    pg.wait_for_timeout(5500)
    pg.screenshot(path=OUT + "10_playmode.png")
    print("playmode", pg.evaluate("({beat:G.beat,missed:G.missed})"))
    # export save and reimport
    save = pg.evaluate("JSON.stringify({app:'openkeys',v:1,settings,progress:state.progress,custom:state.custom,stats:state.stats})")
    open(OUT + "save.json", "w").write(save)
    pg.evaluate("localStorage.clear(); state.custom=[]; state.progress={};")
    pg.set_input_files("#file", OUT + "save.json")
    pg.wait_for_timeout(400)
    print("reimport", pg.evaluate("({custom:state.custom.length, prog:Object.keys(state.progress)})"))
    # share link
    link = pg.evaluate("location.href.split('#')[0]+'#s='+b64e(JSON.stringify({t:'Shared Ü',b:77,m:3,s:'C4 E4 G4:2 | R C5:3'}))")
    pg.goto(link); pg.wait_for_timeout(800)
    print("share", pg.evaluate("({t:G.song.title,b:G.song.bpm,n:G.song.notes.length, hash:location.hash})"))
    print("ERRORS", errs)
    b.close()
