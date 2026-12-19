const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch();
  try{
    for(const mobile of [false,true]){
      const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile});
      p.setDefaultTimeout(5500);
      const errors=[],queries=[];
      p.on("pageerror",e=>errors.push(e.message));
      const el=s=>p.locator(s);
      const go=path=>p.goto(new URL(path,process.argv[2]).href);
      await p.route("**/home-changes?*",route=>{
        const params=new URL(route.request().url()).searchParams;
        queries.push(params.get("q"));
        return route.fulfill({json:params.has("id")?{body:"核对",evidence:"YL｜测试\nYM｜其他"}:
          {total:1,rows:[{id:1,title:"尺码更新",category:"US",mark:"待标记",published:"2026-12-18T00:00:00Z"}]}});
      });
      await p.route("**/api/v1/cover-fits/**",route=>route.fulfill({json:{level:0,patterns:[],items:[],total:0,stats:{},directory:{},filters:{}}}));
      await go("size-match.html?q=Acura%20ADX&view=compressed");
      if(mobile){
        await el("[data-open-model]").first().tap();
        await el("[data-size-row]").first().tap();
        await el("[data-year-row]").first().tap();
      }else await el("tr.has-sources .fitment-trigger").first().click();
      const links=el('[data-detail-panel=fitment] .size-resources a');
      await links.first().waitFor();
      assert.equal(await links.count(),3);
      const destinations=await links.evaluateAll(all=>all.map(a=>a.href));
      assert.ok(destinations.every(url=>new URL(url).searchParams.get("size")==="YL"));
      await links.first().click();
      await el("#currentLabel").getByText(/HAIL-YL/).first().waitFor();
      assert.equal(await el("#sizePivot").inputValue(),"YL");
      await el("#changesTab").click();
      await el("#changeEntries summary").click();
      await el("#changeEntries p").getByText(/YL/).first().waitFor();
      assert.ok(queries.includes("YL"));
      await el("#clearChanges").click();
      await el("#changeEntries summary").waitFor();
      assert.equal(queries.at(-1),"");
      await p.goto(destinations[1]);
      await p.waitForFunction(()=>document.querySelector("#f_size")?.value==="YL");
      assert.equal(await el("#f_market").inputValue(),"US");
      await go("size-ref.html?store=US&q=YL");
      await el('.ref-rule [aria-label="YL · 版型图"]').first().waitFor();
      assert.ok(await el(".ref-rule").first().evaluate(card=>
        card.querySelector(".size-resources").getBoundingClientRect().bottom<=card.getBoundingClientRect().bottom));
      await el(".ref-rule button").first().click();
      await el("dialog[open] .size-resources a").first().waitFor();
      await p.keyboard.press("Escape");
      await p.waitForFunction(()=>!document.querySelector(".ref-dialog[open]")&&!history.state?.refSheet);
      await go("size-ref.html?store=TM");
      await el(".ref-shipment .rh-open").first().click();
      await el("dialog[open] .ref-matches li .size-resources a").first().waitFor();
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await go("custom-analysis.html?size=YL&market=EU#patterns");
      await el("#pattern-empty").getByText("查看全部版型").waitFor();
      assert.equal(await el("#pattern-workbench:visible").count(),0);
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log(JSON.stringify({desktop:true,mobile:true}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
