const {chromium}=require("playwright");
const assert=require("node:assert/strict");

async function test(base){
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(8500);
    const go=name=>p.goto(new URL(name,base).href);
    const el=q=>p.locator(q);
    const waitForMarket=code=>p.waitForFunction(code=>document.querySelector(".mw-title small")?.textContent.startsWith(code)
      && document.querySelector('.search-summary[data-status="ready"]') && document.querySelector("[data-open-model]"),code);
    await go("size-match.html");
    await waitForMarket("US");
    await el(".global-search-input").tap();
    await el(".global-search [data-market-code=RU]").tap();
    await waitForMarket("RU");
    assert.equal(await el("dialog[open]").count(),0);
    await el(".global-search [data-market-code=US]").tap();
    await waitForMarket("US");
    await el(".global-search-input").blur();
    await el("[data-menu=filters]").tap();
    assert.equal(await el(".match-fields:visible").count(),0);
    await el(".car-spec-filter summary").tap();
    await el(".car-ranges input").first().fill("520");
    await el(".car-ranges input").first().blur();
    await p.waitForFunction(()=>document.querySelector(".mw-title").innerText.includes("1 项筛选"));
    await el(".car-filter-actions button").last().tap();
    await el("[data-menu=more]").tap();
    assert.equal(await el(".match-density:visible").count(),0);
    await el('[data-pane=more] [data-market-code=EU]').tap();
    await waitForMarket("EU");
    await el(".global-search-input").fill("RU Lada");
    await waitForMarket("RU");
    assert.equal(await el(".global-search-input").inputValue(),"Lada");
    await el(".global-search-input").fill("US PKXXL680");
    await waitForMarket("US");
    await p.waitForFunction(()=>document.querySelector(".match-basis").textContent.includes("皮卡") && document.querySelector(".model-name"));
    await p.waitForFunction(()=>document.querySelector(".model-card")?.innerText.includes("680"));
    const matches=await p.evaluate(async()=>{
      const suggest=name=>FitMatch.suggest({model_name:name,market:"US"});
      const ford=await suggest("2023-2026 Ford F-250/F-350 SuperCrew LB8.001");
      const conflict=await suggest("2023 Toyota Avalon.003");
      const errors=await suggest("Chevolet Avalanche 2012");
      return {ford,conflict,errors,alias:FitMatch.size("pkxxl_680"),near:FitMatch.pattern("GEN-3XXL-545"),
        sizes:FitCatalog.patterns.filter(i=>i.size).length,models:FitCatalog.patterns.filter(i=>i.model).length};
    });
    assert.equal(matches.alias,"PK-XXL-680");
    assert.equal(matches.near.basis,"相近");
    assert.match(matches.ford.dimension,/Crew 8/);
    assert.equal(matches.conflict.dimension,undefined);
    assert.equal(matches.errors.model,"Avalanche");
    await go(matches.ford.href);
    await el("[data-suggested]").waitFor();
    assert.equal(await el("[data-suggested]").count(),1);
    for(const name of ["size-ref","product-fitment","eu-generations","size-chart","pickup-sales"]){
      await go(name+".html?store=US");
      await el(".mw-title").waitFor();
      assert.equal(await el(".mw-tabs button").count(),2);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
      if(name==="size-ref"){
        await el(".mw-search input").fill("PKXXL680");
        await p.waitForFunction(()=>document.querySelectorAll("[data-ref-rule]").length===1);
      }
      if(name==="product-fitment"||name==="eu-generations"){
        const surface=name==="product-fitment"?".grid":".sheet";
        await el("tbody tr").first().waitFor();
        const n=await el("tbody tr").count();
        await el(surface).evaluate(e=>e.scrollTop=e.scrollHeight);
        await p.waitForFunction(n=>document.querySelectorAll("tbody tr").length>n,n);
      }
      await el(".mw-head button").last().tap();
      await el(".mw-panel").waitFor();
      await p.keyboard.press("Escape");
    }
    assert.deepEqual(errors,[]);
    return {sizes:matches.sizes,models:matches.models,markets:["US","EU","RU"],extraPages:5,continuous:true};
  }finally{await browser.close()}
}
test(process.argv[2]).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error);process.exitCode=1});
