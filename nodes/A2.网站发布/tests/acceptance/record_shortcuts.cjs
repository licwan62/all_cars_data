const assert = require("node:assert/strict");
const {chromium} = require("playwright");

async function verify(base) {
  const browser = await chromium.launch();
  const errors = [], report = {};
  const url = view => new URL("size-match.html?view="+view+"&q=Toyota%20RAV4%202023",base).href;
  async function page(mobile=false) {
    const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
      isMobile:mobile,hasTouch:mobile,reducedMotion:"reduce"});
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(12000);
    return p;
  }
  const proof = (p,name) => process.env.RECORD_PROOF && p.screenshot({path:process.env.RECORD_PROOF+"/"+name+".png"});
  try {
    const p=await page(), el=selector=>p.locator(selector);
    await p.goto(url("compressed"));
    const parent=el("tr.has-sources").first(), source=el("tr.year-hit").first();
    const year=source.locator(".record-year"), detail=el("dialog.vehicle-detail-drawer[open]");
    await year.waitFor();
    assert.equal(await el("tr.has-sources").count(),1);
    assert.equal(await year.locator("mark").innerText(),"2023");
    assert.equal(await year.locator("small").innerText(),"2019-2025");
    assert.ok(await year.evaluate(node=>{
      const [a,b]=[...node.children].map(n=>n.getBoundingClientRect());
      return a.right<=b.left && Math.abs(a.top+a.height/2-b.top-b.height/2)<2 &&
        [...node.children].every(n=>n.clientWidth>=n.scrollWidth);
    }));
    const brand=parent.locator(".record-brand");
    await brand.hover();
    await el(".record-hint.is-open").waitFor();
    await brand.press("Enter");
    await detail.locator('[data-detail-panel="vehicle"]:visible').waitFor();
    await detail.locator(".vehicle-detail-head").click();
    assert.ok(await detail.isVisible());
    await p.mouse.click(12,365);
    await detail.waitFor({state:"hidden"});
    await p.waitForFunction(()=>document.activeElement.matches(".record-brand"));
    const fit=source.locator(".fitment-trigger");
    await fit.hover();
    await el(".fitment-axis-preview").waitFor();
    await fit.click();
    await detail.locator('[data-detail-panel="fitment"]:visible').waitFor();
    await p.keyboard.press("Escape");
    await detail.waitFor({state:"hidden"});
    await year.hover();
    await proof(p,"table");
    await year.press("Space");
    const slider=detail.locator(".ev-slider");
    await detail.locator(".ev-sales").waitFor();
    assert.equal(await slider.inputValue(),"2023");
    assert.equal(await detail.locator(".ev-year").inputValue(),"2023");
    assert.equal(await detail.locator(".ev-dates b").innerText(),"2019-2025");
    assert.equal(await detail.locator(".ev-length-range b").innerText(),"408–463 CM");
    assert.equal(await detail.locator(".ev-size-band").count(),1);
    assert.equal(await detail.locator(".ev-track .ev-period").count(),5);
    assert.equal(await detail.locator(".ev-item.is-anchor").count(),1);
    await proof(p,"evolution");
    await slider.press("Home");
    assert.equal(await detail.locator(".ev-year").inputValue(),"1996");
    assert.match(await detail.locator(".ev-cursor").innerText(),/范围外/);
    await detail.locator(".ev-year").selectOption("2024");
    await slider.press("ArrowLeft");
    assert.equal(await slider.inputValue(),"2023");
    assert.match(await detail.locator(".ev-cursor").innerText(),/范围内/);
    await p.keyboard.press("Escape");
    await detail.waitFor({state:"hidden"});
    await p.waitForFunction(()=>document.activeElement.matches(".record-year"));
    report.evolution=true;
    // The expected peer set comes directly from every make shard, independent of the table filter.
    const totals=await p.evaluate(async()=>{
      const manifest=new URL("data/generated/size-match-data.json",location.href);
      const data=await (await fetch(manifest)).json();
      const us=data.sources.find(s=>s.name==="US");
      const totals={full:0,compressed:0};
      for(const group of us.make_groups.filter(g=>g.kind==="nonpick")){
        const shard=await (await fetch(new URL(group.records_path,manifest))).json();
        for(const [key,rows] of [["compressed",shard.compressed],["full",shard.records]])
          totals[key]+=rows.filter(({values:v})=>v.SIZE==="YM"&&+v["L-MM"]>0&&+v["W-MM"]>0).length;
      }
      return totals;
    });
    const drawer=el("dialog.record-scatter-drawer");
    async function plot(row,mode,length) {
      const button=row.locator("[data-record-scatter]");
      await button.click();
      const point=drawer.locator("circle.selected-point");
      await point.waitFor();
      assert.equal(await drawer.locator("[data-scatter-series]").count(),totals[mode]);
      assert.ok(totals[mode]>1);
      assert.match(await point.getAttribute("aria-label"),new RegExp("Toyota RAV4.*长度 "+length+" cm"));
      assert.equal(await drawer.locator(".selected-label text").textContent(),"Toyota RAV4");
      await proof(p,"scatter-"+mode);
      await drawer.locator('[data-scatter-axis=y]').selectOption("H");
      await drawer.locator('[data-scatter-group-by]').selectOption("model");
      assert.match(await point.getAttribute("aria-label"),/Toyota RAV4.*高度/);
      await drawer.locator("[data-locate-point]").click();
      await point.press("Enter");
      await detail.waitFor();
      await p.keyboard.press("Escape");
      await detail.waitFor({state:"hidden"});
      assert.ok(await drawer.isVisible());
      await p.mouse.click(7,300);
      await drawer.waitFor({state:"detached"});
      assert.ok(await button.evaluate(e=>e===document.activeElement));
      assert.equal(await el(".global-search-input").inputValue(),"Toyota RAV4 2023");
    }
    await plot(source,"full",461);
    await plot(parent,"compressed",462);
    await parent.locator("[data-source-toggle]").click();
    assert.equal(await el("tr.source-detail-row").count(),0);
    await p.goto(url("full"));
    const row=el("tr.vehicle-detail-row").first();
    await row.locator(".record-year mark").waitFor();
    await plot(row,"full",461);
    report.peers=totals;
    await el("[data-result-view=scatter]").click();
    await el("[data-scatter-axis=x]").selectOption("YEAR");
    const timeline=el(".year-scan input");
    await timeline.press("Home");
    assert.equal(await el(".year-title").textContent(),"2019 年");
    await timeline.press("End");
    assert.equal(await el(".year-title").textContent(),"2025 年");
    report.timeline=true;
    const phone=await page(true), m=selector=>phone.locator(selector);
    await phone.goto(url("compressed"));
    await m("[data-year-hit]").first().tap();
    await m(".ev-slider").waitFor();
    assert.equal(await m(".ev-slider").inputValue(),"2023");
    await proof(phone,"mobile-evolution");
    await phone.keyboard.press("Escape");
    await phone.waitForFunction(()=>!document.querySelector("dialog[open]")&&!history.state?.vehicleSheet);
    await m("[data-open-model]").first().tap();
    await m("[data-size-row]").first().tap();
    const sheet=m(".model-records");
    const token=await phone.evaluate(()=>history.state.carSheet);
    const compressed=sheet.locator("[data-record-scatter]").first();
    await compressed.tap();
    await sheet.locator(".selected-point").waitFor();
    assert.equal(await sheet.locator("[data-scatter-series]").count(),totals.compressed);
    await proof(phone,"mobile-compressed");
    await compressed.tap();
    await sheet.locator("[data-year-row]").first().tap();
    await sheet.locator(".inline-vehicle [data-record-scatter]").tap();
    await sheet.locator(".inline-vehicle .selected-point").waitFor();
    assert.equal(await sheet.locator("[data-scatter-series]").count(),totals.full);
    assert.equal(await phone.evaluate(()=>history.state.carSheet),token);
    assert.ok(await sheet.locator(".record-scatter-host").evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    await proof(phone,"mobile-full");
    await phone.goBack();
    await sheet.waitFor({state:"detached"});
    assert.ok(await m(".model-detail-sheet").isVisible());
    report.mobile=true;
    assert.deepEqual(errors,[]);
    return report;
  } finally {await browser.close()}
}
verify(process.argv[2]).then(result=>console.log(JSON.stringify(result))).catch(e=>{console.error(e);process.exitCode=1});
