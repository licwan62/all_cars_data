"""Point only at a verified backup. All browser writes go to a disposable independent database."""
import os,sys,tempfile,shutil,json,io,hashlib,zipfile
from pathlib import Path
src=Path(__file__).resolve().parents[1]/"src"
sys.path.insert(0,str(src))
from backup import verify,backup

def run(p,ctx,url,report,s,home):
    p.set_default_timeout(10000)
    target=p.request.get(url.replace("/car/",s.BASE)+"?q=Frontier").json()["items"][0]
    assert target["pending"] and not target["links"]
    for width,height in [(1536,864),(390,844)]:
        p.set_viewport_size(dict(width=width,height=height))
        p.goto(url+"fit-gallery.html?series=HAIL")
        p.wait_for_selector("article img")
        p.wait_for_function("document.querySelector('article img').naturalWidth>0")
        if width<=760:
            assert p.locator("article").count()==12
            p.evaluate("window.scrollTo(0,document.body.scrollHeight)")
            p.wait_for_function("document.querySelectorAll('article').length===35")
        assert p.locator("article").count()==35
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert "35 待核" in p.locator("#stats").inner_text()
        p.screenshot(path=report/("HAIL-"+str(width)+".png"))
        print("restored",width,p.evaluate("({bytes:performance.getEntriesByType('resource').reduce((n,a)=>n+a.transferSize,0),requests:performance.getEntriesByType('resource').length,thumbnails:document.images.length})"))
    p.set_viewport_size(dict(width=1440,height=960))
    p.goto(url+"fit-gallery.html?fit_id="+target["id"])
    p.click("#editForm summary")
    p.locator("#pat").select_option("PAT-001")
    p.click("#save")
    p.wait_for_function("document.querySelector('#sheet').innerText.includes('PAT-001')")
    pages=[]
    for path,click in [
        ("size-match.html?view=full&q=2021%20Nissan%20Frontier","tr.vehicle-detail-row [data-model-cell]"),
        ("size-ref.html?store=US&q=PK-S","[data-ref-rule]"),
        ("store-groups.html?store=TM&q=PK-S",".ref-shipment button:text-is('套车效果')"),
        ("custom-analysis.html?pattern_id=PAT-001#patterns","")]:
        tab=ctx.new_page()
        tab.set_default_timeout(12000)
        tab.goto(url+path)
        if click:
            tab.locator(click).first.click()
        tab.wait_for_selector(".fit-links a")
        pages.append(tab)
    def check(expected):
        for tab,n in zip(pages,expected):
            if tab is pages[0] and n==0:
                # The vehicle sheet keeps drawing references but omits empty fit controls.
                tab.wait_for_function("""() => {
                    const block=document.querySelector('.vehicle-detail-drawer .fit-links');
                    return block?.fitContext?.stats.fits===0 && !block.querySelector('.fit-total,.fit-teaser');
                }""")
                continue
            tab.wait_for_function("n=>document.querySelector('.fit-links')?.innerText.includes('套车效果 · '+n+' ↗')",arg=n)
        print("match/size/store/pattern",expected)
    check([1,4,4,1])
    for index in (0,1):
        p.click("#caseTools")
        p.locator("#correct").click()
        p.locator("[data-candidate]").nth(index).click()
        p.wait_for_selector("#chosen strong")
        p.fill("#basis","隔离恢复演练")
        p.click("#impact")
        p.click("#apply")
        p.wait_for_selector("#pop",state="hidden")
        p.wait_for_function("t=>document.querySelector('#sheet').innerText.includes(t)",arg="推荐 "+("PK-S" if index==0 else "PK-M"))
        check([1-index,4,4,1])
        pages[3].wait_for_function("t=>document.querySelector('.fit-links').innerText.includes(t)",arg="Crew · "+("5" if index==0 else "6"))
    p.click("#editForm summary")
    p.locator("#pat").select_option("HAIL-PKS")
    p.click("#save")
    check([0,4,4,0])
    pages[3].goto(url+"custom-analysis.html?pattern_id=HAIL-PKS#patterns")
    check([0,4,4,4])
    p.on("dialog",lambda d:d.accept())
    p.click("#caseTools")
    p.click("#trash")
    check([0,3,3,3])
    snap=home.parent/(home.name+"-deleted")
    backup(home,snap)
    state=verify(snap)
    assert sum(f["deleted"] for f in state["fit"])==1
    p.goto(url+"fit-gallery.html?view=trash")
    p.locator("article").first.click()
    p.click("#caseTools")
    p.click("#trash")
    check([0,4,4,4])
    for tab in pages:
        tab.close()
    p.goto(url+"fit-gallery.html?size=PK-S")
    p.wait_for_selector("article")
    p.click("#actions")
    p.click("#selectMode")
    p.locator("[data-pick]").nth(0).check()
    p.locator("[data-pick]").nth(1).check()
    p.click("#compare")
    p.select_option("#side","FRONT")
    p.click("#more")
    p.wait_for_function("Array.from(document.querySelectorAll('#panel .stage img')).every(i=>i.naturalWidth>0)")
    assert p.locator("#panel .stage img").count()==2
    p.screenshot(path=report/"compare.png")
    p.keyboard.press("Escape")
    p.goto(url+"fit-gallery.html?view=upload")
    raw=next((home.parent/"sample").glob("*Frontier*/SIX_VIEWS.svg"))
    p.locator("#singles").set_input_files(str(raw))
    p.wait_for_selector("[data-choose]",timeout=30000)
    p.locator("[data-choose]").first.click()
    p.wait_for_selector("[data-candidate]")
    assert p.locator("[data-candidate]").count()==3
    p.screenshot(path=report/"import.png")
    p.keyboard.press("Escape")
    p.goto(url+"fit-gallery.html?fit_id="+target["id"])
    p.click("#caseTools")
    p.click("#newVersion")
    p.locator("#singles").set_input_files(str(raw))
    p.get_by_text("同组合 · 新版",exact=False).first.wait_for(timeout=30000)
    p.locator("[data-submit]").first.click()
    p.get_by_text("已保存 ↗",exact=True).first.wait_for()
    p.goto(url+"fit-gallery.html?fit_id="+target["id"])
    p.get_by_text("模拟版本 · 2",exact=True).wait_for()
    p.click("#versions summary")
    p.locator("[data-current]").first.click()
    p.wait_for_function("document.querySelectorAll('[data-current]').length===1")
    again=home.parent/(home.name+"-versions")
    backup(home,again)
    state=verify(again)
    assert sum(len(f["versions"]) for f in state["fit"])==36
    print("Upload + review + version recovery OK")


if __name__=="__main__":
    base=Path(sys.argv[1]).resolve()
    snapshot=verify(base)
    root=src.parents[2]
    temp=Path(tempfile.mkdtemp(dir=root/"work/f1",prefix="restore-"))
    shutil.copyfile(base/"gallery.sqlite3",temp/"gallery.sqlite3")
    (temp/"objects").mkdir()
    for key in snapshot["assets"]:
        os.link(base/"objects"/key,temp/"objects"/key)
    os.environ["F1_RESTORE_TEST"]=str(temp)
    import browser
