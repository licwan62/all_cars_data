"""Run against localhost only. No live auth or writes. Use previously verified 303 sample DB."""
import json,os,sys,threading,io,shutil,time,uuid
from pathlib import Path
from werkzeug.serving import make_server
from flask import send_from_directory,Response,request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[3]
work=root/"work/f1"
stage=work/"browser"/"car"
sys.path[:0]=[str(root/"nodes/A2.网站发布/src"),str(root/"nodes/F1.套车效果图库/src/service")]
from tools.fit_gallery import install_gallery
for name,digest in json.loads((work/"live/release-manifest.json").read_bytes())["files"].items():
    dest=stage/name
    if not dest.exists() or name.endswith((".js",".html",".css")):
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(work/"live/car"/name,dest)
install_gallery(stage)
home=Path(os.environ.get("F1_RESTORE_TEST") or (work/"qa.txt").read_text("utf8"))
os.environ.update(CAR_DATA=str(stage/"data/generated"),PRODUCT_CENTER=str(work/"base"),FIT_DATA=str(home),FIT_PATTERNS=str(work/"patterns.json"))
import server as s
s.urlopen=lambda *a,**kw:io.BytesIO(b'{"name":"qa","role":"admin"}')
@s.app.get("/car/<path:name>")
def site(name):
    if name.endswith(".html"):
        text=(stage/name).read_text("utf8")
        return Response(text.replace("</title>",'</title><link href="/ecs-quick-nav.css" rel="stylesheet"><script defer src="/ecs-quick-nav.js"></script>',1),mimetype="text/html")
    return send_from_directory(stage,name)
@s.app.get("/ecs-quick-nav.<ext>")
def navigation(ext):
    return send_from_directory(root/"scripts/ecs-navigation","ecs-quick-nav."+ext)
@s.app.get("/api/v1/vehicle-configs/resolve")
def photos():
    return s.specs().search(request.args)
@s.app.get("/api/v1/vehicle-configs/<vid>/images")
def empty(vid):
    return dict(items=[])
import logging
logging.getLogger("werkzeug").setLevel(logging.ERROR)
server=make_server("127.0.0.1",0,s.app,threaded=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
url="http://127.0.0.1:%d/car/"%server.server_port
report=Path(os.getenv("F1_UI_REPORT",root/"reports/website/F1"))
report.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch()
    ctx=b.new_context(locale="zh-CN",timezone_id="Asia/Shanghai",reduced_motion="reduce")
    p=ctx.new_page()
    errors=[]
    p.on("pageerror",lambda error:errors.append(str(error)))
    p.set_default_timeout(6500)
    def go(path):
        p.goto(url+path)
    def snap(name):
        p.screenshot(path=report/(name+".png"))
    try:
        if os.getenv("F1_RESTORE_TEST"):
            import restore_browser
            restore_browser.run(p,ctx,url,report,s,home)
            assert not errors,errors
            sys.exit(0)
        for w,h in [(1920,1080),(1536,864),(1280,720),(700,860),(390,844)]:
            p.set_viewport_size(dict(width=w,height=h))
            go("fit-gallery.html")
            p.wait_for_selector("[data-open] img")
            p.wait_for_function("document.querySelector('[data-open] img').naturalWidth>0")
            snap(str(w))
            print(w,p.evaluate("({width:document.documentElement.scrollWidth, resources:performance.getEntriesByType('resource').length,bytes:performance.getEntriesByType('resource').reduce((n,r)=>n+r.transferSize,0)})"))
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            if w<=700:
                p.locator("#toggle").click()
                assert p.locator("#q").is_visible()
                p.keyboard.press("Escape")
                p.click("#actions")
                p.locator("#upload").click()
                p.wait_for_selector("#folderBtn")
                p.go_back()
                p.wait_for_selector("[data-open]")
            row=p.locator("[data-open]").first
            row.focus()
            p.keyboard.press("Enter")
            p.wait_for_selector("#stage img")
            p.click("#caseTools")
            p.locator("#plus").click()
            assert p.locator("#drawer").is_visible()
            snap(str(w)+"-detail")
            p.keyboard.press("Escape")
            p.wait_for_selector("#drawer",state="hidden")
            assert row.evaluate("el=>el===document.activeElement")
            row.click()
            p.wait_for_selector("#stage img")
            if w<=760:
                assert p.locator("#drawer").bounding_box()["width"]==w
                p.click("#sheet [data-close]")
            else:
                p.mouse.click(2,214)
            p.wait_for_selector("#drawer",state="hidden")
            assert not p.locator("#drawer").is_visible()
            p.evaluate("SiteUI.set('dark')")
            snap(str(w)+"-dark")
            p.evaluate("SiteUI.set('light')")
        p.set_viewport_size(dict(width=1280,height=780))
        go("fit-gallery.html?pattern_id=GEN-PK-S")
        p.locator("[data-open]").first.click()
        p.click("#caseTools")
        p.locator("#correct").click()
        p.wait_for_selector("[data-candidate]")
        snap("picker")
        assert p.locator("[data-candidate]").count()==3
        p.select_option("#v_cab_oem","King")
        p.wait_for_function("document.querySelectorAll('[data-candidate]').length===1")
        assert "5" not in p.locator("#v_bed_label").inner_text()
        p.select_option("#v_cab_oem","")
        p.wait_for_function("document.querySelectorAll('[data-candidate]').length===3")
        p.locator("[data-candidate]").first.click()
        p.wait_for_selector("#chosen strong")
        p.fill("#basis","验收 CAB / BED")
        p.locator("#impact").click()
        p.wait_for_selector("#apply")
        snap("impact")
        p.locator("#apply").click()
        p.wait_for_selector("#pop",state="hidden")
        p.wait_for_function("document.querySelector('#sheet').innerText.includes('推荐 PK-S')")
        p.keyboard.press("Escape")
        go("custom-analysis.html?pattern_id=GEN-PK-S#patterns")
        p.wait_for_selector(".fit-links a")
        print("pattern",p.locator(".fit-links").inner_text()[:130])
        snap("pattern")
        go("size-ref.html?store=US&q=PK-S")
        p.locator("[data-ref-rule]").first.click()
        p.wait_for_selector(".fit-links a")
        print("size",p.locator(".fit-links").inner_text()[:130])
        snap("size")
        go("store-groups.html?store=TM&q=PK-S")
        p.locator(".ref-shipment").first.get_by_text("套车效果",exact=True).click()
        p.wait_for_selector(".fit-links a")
        print("shop",p.locator(".fit-links").first.inner_text()[:150])
        go("size-match.html?view=full&q=2021%20Nissan%20Frontier")
        p.wait_for_selector("tr.vehicle-detail-row")
        p.locator("tr.vehicle-detail-row [data-model-cell]").first.click()
        p.wait_for_selector(".fit-links a")
        print("match",p.locator(".fit-links").first.inner_text()[:150])
        snap("match")
        assert not errors,errors
    finally:
        print("errors",errors[:5])
        print(p.locator("body").inner_text()[-480:])
        snap("restore-last" if os.getenv("F1_RESTORE_TEST") else "last")
        b.close()
