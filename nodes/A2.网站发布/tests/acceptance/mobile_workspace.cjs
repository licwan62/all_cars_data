// Run on the release candidate. To include the F1 service, use a verified local
// restore with --with-gallery. Browser operations are read-only.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");

async function check(base,withGallery) {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(8000);
    const errors=[];
    p.on("pageerror",err=>errors.push(err.message));
    const el=s=>p.locator(s);
    const go=path=>p.goto(new URL(path,base).href);
    const tap=(host,name)=>el(host+" .mw-tabs").getByRole("button",{name,exact:true}).tap();
    const home=()=>el(".mw-tabs:visible").getByRole("button",{name:"查车型"}).tap();
    async function layout(){
      await el(".mw-title:visible").first().waitFor();
      assert.equal(await el(".mw-head:visible>button").count(),3);
      assert.deepEqual(await el(".mw-tabs:visible>button").allTextContents(),["查车型","版型"]);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await go("custom-analysis.html?project=hail");
    await el(".pattern-card").first().waitFor();
    await layout();
    await p.evaluate(()=>scrollTo(0,700));
    await el(".mw-search.mw-away").waitFor({state:"attached"});
    await p.evaluate(()=>scrollTo(0,620));
    await el(".mw-search:not(.mw-away)").waitFor();
    await el(".pattern-card").nth(3).tap();
    await el("#pattern-viewport img").waitFor();
    assert.equal(await el(".mw-search:visible").count(),0);
    await el(".mw-title").tap();
    await el(".mw-panel").waitFor();
    await p.touchscreen.tap(50,140);
    await el(".mw-panel").waitFor({state:"detached"});
    await el("#optionsButton").tap();
    await el("#pattern-enlarge").tap();
    await el(".picture-sheet").waitFor();
    await p.goBack();
    await el(".picture-sheet").waitFor({state:"hidden"});
    assert.ok(await el("#pattern-viewport img").isVisible());
    await el(".mw-head>button").first().tap();
    await p.waitForFunction(()=>Math.abs(scrollY-620)<3);
    await home();
    await el(".global-search-input").fill("Ford");
    await el(".global-search-input").press("Enter");
    await el(".global-search-input").blur();
    await el("[data-open-model]").first().waitFor();
    await layout();
    await el(".size-results-wrap").evaluate(e=>e.scrollTop=930);
    await el(".mw-search.mw-away").waitFor({state:"attached"});
    await tap("body","版型");
    await p.waitForFunction(()=>Math.abs(scrollY-620)<3);
    assert.match(await el(".mw-title").innerText(),/防冰雹通用/);
    await home();
    await p.waitForFunction(()=>document.querySelector(".size-results-wrap")?.scrollTop===930);
    assert.equal(await el(".global-search-input").inputValue(),"Ford");
    await el(".mw-tabs").getByRole("button",{name:"查车型"}).tap();
    await el('[data-menu="filters"]').tap();
    await el('[data-pane="filters"]').waitFor();
    assert.equal(await el(".mw-tabs:visible").count(),0);
    await p.keyboard.press("Escape");
    await el('[data-pane="filters"]').waitFor({state:"hidden"});
    if(withGallery){
      await go("fit-gallery.html?series=HAIL");
      await el("article").first().waitFor();
      await layout();
      assert.equal(new URL(p.url()).pathname,"/car/custom-analysis.html");
      await el("#caseSearch").fill("PK-XXL-680");
      await p.waitForFunction(()=>document.querySelectorAll("article").length===1);
      await el("article").tap();
      await el("#stage img").waitFor();
      await layout();
      const caseUrl=p.url();
      await el("#stage").tap();
      await el(".picture-sheet").waitFor();
      await p.keyboard.press("ArrowRight");
      assert.match(await el(".picture-sheet .record-labels").innerText(),/2 \/ /);
      await p.goBack();
      await el(".picture-sheet").waitFor({state:"detached"});
      assert.ok(await el("#drawer").isVisible());
      for(const layer of ["#caseMenu","#pop"]){
        await el("#caseTools").tap();
        if(layer==="#pop" && await el("#audit").count())await el("#audit").tap();
        else if(layer==="#pop"){await p.keyboard.press("Escape");break}
        await el(layer).waitFor();
        await p.goBack();
        await el(layer).waitFor({state:"hidden"});
        assert.equal(p.url(),caseUrl);
        assert.ok(await el("#drawer").isVisible());
      }
      await tap("#drawer","版型");
      await el(".fit-teaser").first().waitFor();
      assert.match(await el(".mw-title").innerText(),/PKXXL-680/);
      assert.match(await el("#overviewFit").innerText(),/待核|精确模拟|同代参考|相似参考/);
      await el(".fit-teaser").first().tap();
      await el("#drawer #stage img").waitFor();
      await p.goBack();
      await el("#drawer").waitFor({state:"hidden"});
      assert.match(await el(".mw-title").innerText(),/PKXXL-680/);
      await home();
      await el("[data-size-row]").first().waitFor();
      assert.match(await el("#card-model-title").textContent(),/F-250/);
      assert.ok(await el("[data-size-row]").count()>1);
      await tap(".model-detail-sheet","套车效果");
      await el("#stage img").waitFor();
      await el("#drawer [data-close]").click();
      await el("#drawer").waitFor({state:"hidden"});
      assert.ok(await el("#fitManager").isVisible());
      await go("custom-analysis.html?pattern_id=HAIL-3XL");
      await el(".fit-teaser").first().waitFor();
      await home();
      assert.ok(await el(".mw-panel .mw-action").count()>1);
    }
    assert.deepEqual(errors,[]);
    return {tabs:true,search:true,scroll:true,detail:true,sheets:true,gallery:withGallery};
  } finally {await browser.close()}
}
check(process.argv[2],process.argv.includes("--with-gallery")).then(result=>console.log(JSON.stringify(result)))
  .catch(error=>{console.error(error);process.exitCode=1});
