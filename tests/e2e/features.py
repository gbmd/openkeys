import os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIX, URL, CHROME
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=CHROME,args=["--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":390,"height":760},device_scale_factor=2,has_touch=True,accept_downloads=True)
    pg=ctx.new_page(); errs=[]
    pg.on("pageerror",lambda e:errs.append("PAGEERR "+str(e)))
    pg.on("console",lambda m:errs.append(m.text) if m.type=="error" and "ERR_TUNNEL" not in m.text else None)
    pg.goto(URL); pg.wait_for_timeout(700)
    pg.click("text=Skip for now")
    rt=pg.evaluate("""()=>BUILTIN.filter(s=>!s.gen).map(s=>{const p=parseNotation(toNotation(s,true));const k=n=>n.t.toFixed(3)+'/'+n.m+'/'+n.h;return [s.id,s.notes.length,s.errors.length,s.notes.map(k).join()===p.notes.map(k).join()]}).filter(x=>x[2]||!x[3])""")
    print("roundtrip problems:",rt, "count", pg.evaluate("BUILTIN.length"), "course ok", pg.evaluate("COURSE.every(id=>findSong(id))"))
    # play course step 1 perfectly in wait mode, finish
    def play_wait(sid):
        pg.evaluate(f"closeSheets(); loadSong(findSong('{sid}')); start();")
        steps=pg.evaluate("G.steps.map(s=>s.notes.map(n=>n.m))")
        for st in steps:
            for m in st: pg.evaluate(f"noteOn({m},'key'); noteOff({m},'key')")
        pg.evaluate("G.beat=G.endBeat-0.05"); pg.wait_for_timeout(600)
        return pg.evaluate("({fin:G.finished,acc:scoreNow(),take:(G.take||[]).length})")
    print("l1", play_wait("l1"))
    pg.screenshot(path=FIX+"/"+"n01_results.png")
    # download take
    with pg.expect_download() as d: pg.click("#rMidi")
    dl=d.value; dl.save_as(FIX+"/"+"take.mid"); print("take midi", dl.suggested_filename)
    # library
    pg.evaluate("closeSheets(); setLibTab('course'); openSheet('sLib')"); pg.wait_for_timeout(300)
    pg.screenshot(path=FIX+"/"+"n02_course.png")
    pg.evaluate("setLibTab('badges'); renderLib()"); pg.wait_for_timeout(200); pg.screenshot(path=FIX+"/"+"n03_badges.png")
    pg.evaluate("setLibTab('all'); renderLib()"); pg.wait_for_timeout(200); pg.screenshot(path=FIX+"/"+"n04_all.png")
    # play mode, with deliberate errors and a missed note, for timing fx + heat
    pg.evaluate("closeSheets(); settings.mode='play'; loadSong(findSong('s_ode')); start(); const bps=bpsNow(), b0=G.beat; G.notes.forEach((n,i)=>{ if(i===9) return; const off=(i%5===0?0.12:0)+(i===20?-0.2:0); setTimeout(()=>{ noteOn(i===14?n.m+1:n.m,'key'); setTimeout(()=>noteOff(n.m,'key'),60);}, ((n.t-b0)/bps+off)*1000+15); });")
    pg.wait_for_timeout(6200); pg.screenshot(path=FIX+"/"+"n05_playfx.png")
    pg.wait_for_function("G.finished", timeout=40000)
    print("play", pg.evaluate("({fin:G.finished,acc:document.querySelector('#rAcc').textContent,timing:document.querySelector('#rTiming').textContent, heat:document.querySelectorAll('#rHeat i').length, loopBtn:document.querySelector('#rLoop').textContent})"))
    pg.screenshot(path=FIX+"/"+"n06_playres.png")
    # loop via results button
    pg.click("#rLoop"); pg.wait_for_timeout(300)
    print("loop", pg.evaluate("({loop:G.loop,steps:G.steps.length,start:G.loopStart,end:G.endBeat,chip:document.querySelector('#cLoop').textContent, playing:G.playing})"))
    pg.evaluate("settings.mode='wait'; practiceChanged(); setAutoSpeed(true); start();")
    for k in range(2):
        steps=pg.evaluate("G.steps.map(s=>s.notes.map(n=>n.m))")
        for st in steps:
            for m in st: pg.evaluate(f"noteOn({m},'key'); noteOff({m},'key')")
        pg.evaluate("G.beat=G.endBeat-0.05"); pg.wait_for_timeout(500)
    print("after 2 loop passes", pg.evaluate("({pass:G.loopPass,speed:settings.speed,playing:G.playing,fin:G.finished})"))
    pg.screenshot(path=FIX+"/"+"n07_loop.png")
    pg.evaluate("clearLoop()")
    # ear training
    pg.evaluate("settings.speed=1; loadSong(findSong('ear1')); start();"); pg.wait_for_timeout(1500)
    pg.screenshot(path=FIX+"/"+"n08_ear.png")
    print("ear", pg.evaluate("({first:G.steps[0].notes[0].m, n:G.steps.length, earFor:G.earFor})"))
    # sight
    pg.evaluate("loadSong(findSong('sight')); start();"); pg.wait_for_timeout(1200)
    pg.screenshot(path=FIX+"/"+"n09_sight.png")
    for L in [1,3,4,5]:
        r=pg.evaluate(f"(()=>{{const ns=genSight({L}); const end=Math.max(...ns.filter(n=>n.h==='R').map(n=>n.t+n.d)); return [ns.length,end,ns.filter(n=>n.h==='L').length,Math.min(...ns.map(n=>n.m)),Math.max(...ns.map(n=>n.m))]}})()")
        print("sight L",L,r)
    # MusicXML import
    pg.evaluate("closeSheets()")
    pg.set_input_files("#file",FIX+"/"+"test.musicxml"); pg.wait_for_timeout(500)
    print("xml", pg.evaluate("({t:G.song.title,bpm:G.song.bpm,bpb:G.song.beatsPerBar,src:G.song.src})"))
    pg.set_input_files("#file",FIX+"/"+"test.mxl"); pg.wait_for_timeout(800)
    print("mxl", pg.evaluate("({t:G.song.title,n:G.song.notes.length})"))
    pg.set_input_files("#file",FIX+"/"+"take.mid"); pg.wait_for_timeout(500)
    print("take reimport", pg.evaluate("({t:G.song.title,n:G.song.notes.length})"))
    pg.evaluate("openSheet('sSet')"); pg.wait_for_timeout(200); pg.screenshot(path=FIX+"/"+"n10_settings.png",full_page=True)
    pg.evaluate("openEditor(findSong('s_mary'))"); pg.click("#edUp"); print("transpose", pg.evaluate("document.querySelector('#edSrc').value.slice(0,40)"))
    pg.evaluate("closeSheets(); settings.view='sheet'; loadSong(findSong('s_minuet')); start();"); pg.wait_for_timeout(1500); pg.screenshot(path=FIX+"/"+"n11_sheetonly.png")
    pg.evaluate("settings.view='both'")
    print("badges", pg.evaluate("Object.keys(state.badges)"), "daily", pg.evaluate("state.stats.daily"))
    print("ERRORS",errs)
    b.close()
