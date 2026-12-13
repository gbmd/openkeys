"""AI coach: mocked OpenRouter. Checks the request (report, no audio, key only in the header), the
coach sheet, that invalid actions are dropped and that loop / song / exercise / settings buttons work."""
import json, os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import URL, CHROME

KEY = "sk-or-test-1234567890"  # gitleaks:allow (fake key for the mocked API)
CANNED = {
    "summary": "Steady run, with 3 slips around bar 2.",
    "focus": [{"title": "Bar 2 needs care", "why": "You played E4 where F4 was expected.", "how": "Loop it slowly."}],
    "actions": [
        {"type": "loop", "bars": [2, 3], "speed": 0.6, "mode": "wait", "label": "Loop bars 2-3 slowly"},
        {"type": "song", "id": "sc_c", "label": "Warm up with the C scale"},
        {"type": "exercise", "title": "Step drill", "bpm": 60, "notation": "C4@1 D4@2 E4@3 F4@1 | E4@3 D4@2 C4:2", "label": "Practise the step drill"},
        {"type": "song", "id": "does_not_exist", "label": "INVALID song"},
        {"type": "loop", "bars": [90, 99], "label": "INVALID loop"},
        {"type": "exercise", "title": "bad", "notation": "C4 Q9", "label": "INVALID exercise"},
    ],
}
SHORT = {"summary": "Clean and steady, nicely done.",
         "actions": [{"type": "settings", "mode": "play", "speed": 0.9, "label": "Try Keep tempo at 90%"}]}
FOLLOW = ("Hold each key until the next beat starts, and count the length out loud.\n\n```json\n"
          '{"type":"loop","bars":[2,3],"speed":0.6,"mode":"wait","label":"Loop bars 2-3 slowly"}\n```')
answers = {"first": CANNED}
reqs = []
fails = []
def check(name, ok, info=""):
    print(("PASS " if ok else "FAIL ") + name, info)
    if not ok: fails.append(name)

def route(r):
    reqs.append(r.request)
    b = json.loads(r.request.post_data)
    content = json.dumps(answers["first"]) if "response_format" in b else answers["follow"]
    r.fulfill(status=200, content_type="application/json",
              body=json.dumps({"choices": [{"message": {"role": "assistant", "content": content}}]}))
answers["follow"] = FOLLOW

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, has_touch=True, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append("PAGEERR " + str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "ERR_TUNNEL" not in m.text and "Failed to load resource" not in m.text else None)
    pg.route("https://openrouter.ai/**", route)
    pg.goto(URL); pg.wait_for_timeout(700)
    pg.click("text=Skip for now")

    # finish Ode to Joy in Wait mode with a few wrong notes
    pg.evaluate("closeSheets(); settings.mode='wait'; settings.speed=1; settings.hint='delay'; loadSong(findSong('s_ode')); start();")
    steps = pg.evaluate("G.steps.map(s=>s.notes.map(n=>n.m))")
    for i, st in enumerate(steps):
        if i in (5, 6, 14): pg.evaluate(f"noteOn({st[0]+1},'key'); noteOff({st[0]+1},'key')")
        for m in st: pg.evaluate(f"noteOn({m},'key'); noteOff({m},'key')")
    pg.evaluate("G.beat=G.endBeat-0.05"); pg.wait_for_timeout(700)
    check("run finished, results visible", pg.evaluate("G.finished && !document.querySelector('#sRes').hidden"))
    check("history recorded", pg.evaluate("state.history.s_ode.length")==1, pg.evaluate("JSON.stringify(state.history.s_ode)"))
    check("wrong notes logged", pg.evaluate("G.lastRun.wrongs.length")==3, pg.evaluate("JSON.stringify(G.lastRun.wrongs[0])"))
    check("coach button after Again/Next", pg.evaluate("[...document.querySelectorAll('#sRes .keycap')].every(k=>!k.closest('#rCoach'))"))

    # 1) no key -> settings explain
    pg.click("#rCoach"); pg.wait_for_timeout(300)
    check("no key opens settings at AI section", pg.evaluate("!document.querySelector('#sSet').hidden && document.querySelector('#aiHint').classList.contains('flash')"))
    check("no request without key", len(reqs) == 0)

    # 2) with key
    pg.evaluate(f"settings.aiKey='{KEY}'; settings.aiModel='openai/gpt-4o-mini'; save(); closeSheets(); openSheet('sRes')")
    pg.click("#rCoach"); pg.wait_for_selector("#coachBody .coach-card", timeout=5000)
    check("one request", len(reqs) == 1)
    rq = reqs[0]; body = json.loads(rq.post_data)
    check("endpoint+auth header", rq.url == "https://openrouter.ai/api/v1/chat/completions" and rq.headers.get("authorization") == "Bearer " + KEY)
    check("headers", rq.headers.get("x-title") == "OpenKeys" and "referer" in {k.lower() for k in rq.headers} or "http-referer" in rq.headers)
    check("body params", body["response_format"] == {"type": "json_object"} and body["max_tokens"] == 1600 and body["temperature"] == 0.4 and body["model"] == "openai/gpt-4o-mini")
    report = json.loads(body["messages"][1]["content"])
    check("key not in body", KEY not in rq.post_data)
    check("report basics", report["piece"]["id"] == "s_ode" and report["run"]["mode"] == "wait" and report["run"]["wrong"] == 3 and len(report["catalog"]) >= 30, json.dumps(report["run"])[:200])
    kinds = {e["kind"] for e in report["run"]["events"]}
    check("wrong events with expected/played", "wrong" in kinds and all("expected" in e and "played" in e for e in report["run"]["events"] if e["kind"] == "wrong"))
    check("no audio fields", not any(w in json.dumps(report).lower() for w in ["audio", "samples", "wav", "fft", "spectrum"]))
    shown = pg.evaluate("document.querySelector('#coachJson').textContent")
    check("'What is sent' shows the exact report", json.loads(shown) == report)
    check("summary rendered", "3 slips" in pg.inner_text("#coachBody .coach-sum"))
    acts = pg.eval_on_selector_all("#coachBody .row button", "b=>b.map(x=>x.textContent)")
    check("invalid actions dropped (3 buttons)", len(acts) == 3 and not any("INVALID" in a for a in acts), str(acts))
    pg.screenshot(path="/tmp/coach.png")
    check("no strengths/encouragement needed", pg.locator("#coachBody h4", has_text="Going well").count() == 0 and pg.locator("#coachBody .muted").count() == 0)
    check("chat shown with chips", pg.is_visible("#coachChat") and pg.locator("#coachChips button").count() >= 2 and pg.get_attribute("#coachQ", "placeholder").startswith("Ask a follow-up"))

    # follow-up chat: mock returns text + a json action block
    n_before = len(reqs)
    pg.fill("#coachQ", "How do I hold the note longer?"); pg.click("#coachSend")
    pg.wait_for_selector("#coachMsgs .cmsg.bot button[data-action=loop]", timeout=5000)
    check("one follow-up request", len(reqs) == n_before + 1)
    fb = json.loads(reqs[-1].post_data)
    roles = [m["role"] for m in fb["messages"]]
    check("follow-up: no response_format", "response_format" not in fb)
    check("follow-up: previous turns in the request", roles == ["system", "user", "assistant", "system", "user"]
          and json.loads(fb["messages"][1]["content"]) == report
          and json.loads(fb["messages"][2]["content"])["summary"] == CANNED["summary"]
          and fb["messages"][4]["content"] == "How do I hold the note longer?", str(roles))
    check("bubbles rendered", pg.locator("#coachMsgs .cmsg.me").inner_text() == "How do I hold the note longer?"
          and "Hold each key" in pg.locator("#coachMsgs .cmsg.bot").inner_text() and "```" not in pg.locator("#coachMsgs .cmsg.bot").inner_text())
    check("chips hidden after asking", not pg.is_visible("#coachChips"))
    sent = pg.evaluate("document.querySelector('#coachFollow').textContent")
    check("'What is sent' shows follow-up messages", "How do I hold the note longer?" in sent and not pg.evaluate("document.querySelector('#coachFollowBox').hidden"))
    # second question carries the first exchange
    pg.fill("#coachQ", "Why?"); pg.press("#coachQ", "Enter")
    pg.wait_for_function("document.querySelectorAll('#coachMsgs .cmsg.bot').length==2 && !document.querySelector('#coachMsgs .spin')", timeout=5000)
    f2 = json.loads(reqs[-1].post_data)["messages"]
    check("second follow-up has previous exchange", [m["role"] for m in f2][4:] == ["user", "assistant", "user"] and "Hold each key" in f2[5]["content"] and f2[6]["content"] == "Why?")
    pg.screenshot(path="/tmp/coach_chat_long.png")
    # the action button works
    pg.click("#coachMsgs .cmsg.bot button[data-action=loop]"); pg.wait_for_timeout(300)
    check("follow-up action runs", pg.evaluate("G.loop && G.loop.a===2 && G.loop.b===3") and pg.evaluate("document.querySelector('#sCoach').hidden"))
    pg.evaluate("pause(); clearLoop(); openSheet('sRes')")
    # error inline: the question comes back into the input
    pg.unroute("https://openrouter.ai/**")
    pg.route("https://openrouter.ai/**", lambda r: r.fulfill(status=429, content_type="application/json", body='{"error":{"message":"slow"}}'))
    pg.click("#rCoach")
    pg.wait_for_selector("#coachBody .coach-err")
    pg.unroute("https://openrouter.ai/**"); pg.route("https://openrouter.ai/**", route)
    pg.evaluate("Mic.kept = {chunks: [new Int16Array(48000), new Int16Array(48000)], len: 96000, sr: 48000}")
    pg.click("#coachBody button.pri"); pg.wait_for_selector("#coachBody .coach-card")
    check("chat reset on a new answer", pg.locator("#coachMsgs .cmsg").count() == 0)

    # attach chips: off by default, sizes shown, content in the request and in 'What is sent'
    ids = pg.eval_on_selector_all("#coachAttach button", "b=>b.map(x=>x.dataset.attach)")
    check("attach chips offered", {"keys", "history", "setup", "roll", "audio"} <= set(ids), str(ids))
    check("chips off by default", pg.eval_on_selector_all("#coachAttach button", "b=>b.every(x=>x.getAttribute('aria-pressed')==='false')"))
    check("chips show a size", all("KB" in t or "MB" in t for t in pg.eval_on_selector_all("#coachAttach button", "b=>b.map(x=>x.textContent)")))
    check("audio chip is ~0.2 MB", "Recording of the run" in pg.inner_text("#coachAttach button[data-attach=audio]"))
    n_att = len(reqs)
    pg.click("#coachAttach button[data-attach=roll]")
    check("image hint shown", "see images" in pg.inner_text("#coachAttachNote"))
    for k in ("setup", "keys", "audio"): pg.click(f"#coachAttach button[data-attach={k}]")
    check("audio privacy hint", "model provider" in pg.inner_text("#coachAttachNote"))
    pg.fill("#coachQ", "Why does the mic miss notes?"); pg.click("#coachSend")
    pg.wait_for_selector("#coachMsgs .cmsg.bot:not(:has(.spin))", timeout=5000)
    ab = json.loads(reqs[-1].post_data)
    um = ab["messages"][4]["content"]
    types = [p["type"] for p in um] if isinstance(um, list) else []
    check("multimodal user turn", types == ["text", "image_url", "input_audio"], str(types))
    check("text part has question + attachments", "Why does the mic miss notes?" in um[0]["text"] and "[Attached: my_setup]" in um[0]["text"] and "[Attached: key_presses]" in um[0]["text"])
    check("image is a PNG data URL", um[1]["image_url"]["url"].startswith("data:image/png;base64,iVBOR"))
    check("audio is a WAV", um[2]["input_audio"]["format"] == "wav" and um[2]["input_audio"]["data"].startswith("UklGR"))
    check("chips reset after sending", pg.eval_on_selector_all("#coachAttach button", "b=>b.every(x=>x.getAttribute('aria-pressed')==='false')"))
    sent = pg.evaluate("document.querySelector('#coachFollow').textContent")
    check("'What is sent' lists attachments without the base64", "my_setup" in sent and "WAV recording" in sent and "piano-roll PNG" in sent and "UklGR" not in sent, sent[:50] + str([w in sent for w in ("my_setup","WAV recording","piano-roll PNG","UklGR")]))
    check("bubble tags the attachments", "Piano-roll image" in pg.inner_text("#coachMsgs .cmsg.me small.att"))
    pg.screenshot(path="/tmp/coach_attach.png")
    # image-incapable model: API rejects -> clear message
    pg.unroute("https://openrouter.ai/**")
    pg.route("https://openrouter.ai/**", lambda r: r.fulfill(status=400, content_type="application/json", body='{"error":{"message":"no vision"}}'))
    pg.click("#coachAttach button[data-attach=roll]"); pg.fill("#coachQ", "Look"); pg.click("#coachSend")
    pg.wait_for_selector("#coachMsgs .cmsg.err")
    check("media rejection message", "see images" in pg.inner_text("#coachMsgs .cmsg.err") and pg.get_attribute("#coachAttach button[data-attach=roll]", "aria-pressed") == "true")
    pg.unroute("https://openrouter.ai/**"); pg.route("https://openrouter.ai/**", route)
    pg.evaluate("Mic.kept = null"); pg.evaluate("openCoach('run')"); pg.wait_for_selector("#coachBody .coach-card")
    pg.unroute("https://openrouter.ai/**")
    pg.route("https://openrouter.ai/**", lambda r: r.fulfill(status=429, content_type="application/json", body='{"error":{"message":"slow"}}'))
    pg.fill("#coachQ", "Why?"); pg.click("#coachSend")
    pg.wait_for_selector("#coachMsgs .cmsg.err")
    check("inline error, question kept", "Too many" in pg.inner_text("#coachMsgs .cmsg.err") and pg.input_value("#coachQ") == "Why?")
    pg.unroute("https://openrouter.ai/**"); pg.route("https://openrouter.ai/**", route)

    # screenshot: short answer + one follow-up exchange
    answers["first"] = SHORT; answers["follow"] = "Yes: try Keep tempo at a slightly slower speed first, then build up."
    pg.evaluate("closeSheets(); openSheet('sRes')"); pg.click("#rCoach"); pg.wait_for_selector("#coachChat:not([hidden])")
    pg.click("#coachChips button >> nth=2"); pg.wait_for_function("document.querySelectorAll('#coachMsgs .cmsg.bot').length==1 && !document.querySelector('#coachMsgs .spin')")
    pg.screenshot(path="/tmp/coach_chat.png")
    answers["first"] = CANNED
    pg.evaluate("closeSheets(); openSheet('sRes')"); pg.click("#rCoach"); pg.wait_for_selector("#coachBody .coach-card")

    # loop button
    pg.click("#coachBody button[data-action=loop]"); pg.wait_for_timeout(300)
    check("loop action", pg.evaluate("G.loop && G.loop.a===2 && G.loop.b===3 && settings.speed===0.6 && settings.mode==='wait' && G.playing"), pg.evaluate("JSON.stringify([G.loop,settings.speed])"))
    # song button
    pg.evaluate("pause(); clearLoop()"); pg.evaluate("openSheet('sRes')"); pg.click("#rCoach"); pg.wait_for_selector("#coachBody .coach-card")
    pg.click("#coachBody button[data-action=song]"); pg.wait_for_timeout(300)
    check("song action", pg.evaluate("G.song.id")=="sc_c" and pg.evaluate("document.querySelector('#sCoach').hidden"))
    # exercise button
    n0 = pg.evaluate("state.custom.length")
    pg.evaluate("loadSong(findSong('s_ode')); G.lastRun && 0"); pg.evaluate("openCoach('run')"); pg.wait_for_selector("#coachBody .coach-card")
    pg.click("#coachBody button[data-action=exercise]"); pg.wait_for_timeout(300)
    check("exercise saved and loaded", pg.evaluate("state.custom.length")==n0+1 and pg.evaluate("G.song.title")=="Step drill" and pg.evaluate("G.song.notes.length")==7, pg.evaluate("G.song.title"))

    # 3) check-in from the practice sheet
    pg.evaluate("openSheet('sLib')"); pg.click("text=Coach check-in"); pg.wait_for_selector("#coachBody .coach-card")
    rep2 = json.loads(json.loads(reqs[-1].post_data)["messages"][1]["content"])
    check("check-in report", rep2["task"] == "checkin" and rep2["recent"] and rep2["recent"][0]["piece"] == "s_ode", json.dumps(rep2["recent"])[:150])
    check("check-in: loop without id dropped", len(pg.eval_on_selector_all("#coachBody .row button", "b=>b")) == 2)

    # 4) errors: 401 shows a clear message
    pg.unroute("https://openrouter.ai/**")
    pg.route("https://openrouter.ai/**", lambda r: r.fulfill(status=401, content_type="application/json", body='{"error":{"message":"No auth"}}'))
    pg.evaluate("openCoach('checkin')"); pg.wait_for_selector("#coachBody .coach-err")
    check("401 message", "key" in pg.inner_text("#coachBody .coach-err").lower())
    pg.unroute("https://openrouter.ai/**")
    pg.route("https://openrouter.ai/**", lambda r: r.abort())
    pg.evaluate("openCoach('checkin')"); pg.wait_for_selector("#coachBody .coach-err")
    check("network message", "reach" in pg.inner_text("#coachBody .coach-err").lower())

    # 5) the key never goes into save files; removing it works
    pg.evaluate("closeSheets(); openSheet('sSet')")
    with pg.expect_download() as d: pg.click("#sExport")
    path = d.value.path(); txt = open(path).read()
    check("save file has history but no key", KEY not in txt and '"history"' in txt and '"s_ode"' in txt)
    pg.click("#sAiRemove"); check("remove key", pg.evaluate("settings.aiKey")=="" and pg.evaluate("document.querySelector('#sAiKey').value")=="")
    check("page errors", not errs, str(errs))
    b.close()
sys.exit(1 if fails else 0)
