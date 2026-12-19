const assert=require("node:assert/strict");
const {chromium}=require("playwright");

async function check(base){
  const b=await chromium.launch();
  try{
    const errors=[];
    async function phone(){
      const page=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      page.on("pageerror",e=>errors.push(e.message));
      page.setDefaultTimeout(8500);
      return page;
    }
    let p=await phone();
    const go=path=>p.goto(new URL(path,base).href);
    const el=s=>p.locator(s);
    let sizes=el("[data-size-row]"),full=el("[data-year-row]");
    for(const mode of ["compressed","full"]){
      await go("size-match.html?q=Acura%20Integra&view="+mode);
      await el("[data-open-model]").first().tap();
      await sizes.first().waitFor();
      assert.equal(await sizes.count(),5);
      assert.equal(await full.count(),0);
      assert.match(await sizes.first().innerText(),/2023–2026/);
      await sizes.first().tap();
      assert.equal(await full.count(),2);
      assert.match(await full.nth(1).innerText(),/Type S/);
      assert.match(await full.first().innerText(),/471.9 × 182.9 × 141/);
      const sheet=el(".model-records:modal");
      assert.equal(await sheet.count(),1);
      assert.ok(await el(".model-detail-sheet .model-filters").isVisible());
      const marker=()=>p.evaluate(()=>[history.length,history.state.carSheet]);
      const before=await marker();
      assert.ok(before[1]);
      for(const row of [full.first(),full.nth(1)]){
        await row.tap();
        await el(".inline-vehicle[open]").waitFor();
        assert.equal(await el(".vehicle-detail-drawer:modal").count(),0);
        assert.equal(await row.getAttribute("aria-expanded"),"true");
        assert.deepEqual(await marker(),before);
      }
      await p.goBack();
      await el(".model-records").waitFor({state:"detached"});
      assert.equal(await full.count(),0);
      assert.ok(await sizes.first().evaluate(row=>row===document.activeElement));
      assert.equal(await sizes.count(),5);
      await el(".model-detail-sheet [data-close-model]").click();
      await p.waitForFunction(()=>!history.state?.vehicleSheet);
    }
    await p.setViewportSize({width:375,height:540});
    await go("size-match.html?q=Ford%20Mustang&view=full");
    const cards=el(".size-results-wrap");
    await el("[data-open-model]").first().waitFor();
    await cards.evaluate(list=>list.scrollTop=list.scrollHeight);
    await el("[data-open-model]").first().tap();
    await sizes.first().waitFor();
    const years=el(".model-detail-sheet .model-years").first();
    const offset=await years.evaluate(list=>{list.scrollTop=list.scrollHeight;return list.scrollTop});
    assert.ok(offset>0);
    await sizes.last().tap();
    await full.first().tap();
    await el(".inline-vehicle [data-detail-tab=analysis]").tap();
    await el(".evolution-report .ev-track").first().waitFor();
    assert.equal(await el(".inline-vehicle iframe").count(),0);
    assert.equal(await el(".inline-vehicle [data-detail-tab=analysis]").innerText(),"车型演变");
    await el(".inline-vehicle [data-detail-tab=vehicle]").tap();
    assert.ok(await el(".inline-vehicle .vehicle-dimensions").isVisible());
    await p.goBack();
    await el(".model-records").waitFor({state:"detached"});
    assert.equal(await years.evaluate(list=>list.scrollTop),offset);
    assert.ok(await sizes.last().evaluate(row=>row===document.activeElement));
    await p.goBack();
    await el(".model-detail-sheet").waitFor({state:"detached"});
    await p.setViewportSize({width:390,height:844});
    const checks=await p.evaluate(async()=>{
      const match=name=>FitMatch.suggest({market:"US",model_name:name});
      const first=await match("Chevy Suburban 2015(2026).002");
      const range=await match("2023-2026 Ford F-250/F-350 SuperCrew LB8.001");
      return [first.year,first.query,range.year,FitLinks.vehicleQuery({model_name:"Chevy Suburban 2015(2026).001"})];
    });
    assert.deepEqual(checks,[2015,"2015 Chevrolet Suburban",2026,"Chevrolet Suburban 2015"]);
    await go("custom-analysis.html?pattern_id=HAIL-PKXXL-680");
    await el(".linked-sizes span").waitFor();
    assert.match(await el(".linked-sizes").innerText(),/680 cm/);
    const drawingURL=p.url();
    await el(".linked-sizes").tap();
    const summary=el(".record-sheet .size-row>summary");
    await summary.tap();
    assert.equal(await el(".record-sheet .size-drawing:visible").count(),0);
    await summary.tap();
    await el(".record-sheet .size-drawing").first().tap();
    await p.waitForFunction(()=>document.querySelector(".record-preview-inline img")?.naturalWidth>0);
    assert.equal(await el(".record-sheet").count(),1);
    assert.equal(p.url(),drawingURL);
    await p.keyboard.press("Escape");
    await el(".record-sheet").waitFor({state:"detached"});
    await el("#sizesTab").tap();
    await p.waitForFunction(()=>document.querySelectorAll("#sizeRows .size-row").length>1);
    await el(".mw-search input").fill("PKXXL680");
    await el(".size-drawing").first().waitFor();
    assert.equal(await el(".size-row").count(),1);
    assert.equal(await el(".size-drawing").count(),2);
    await el(".size-drawing").first().tap();
    await p.waitForFunction(()=>document.querySelector(".record-sheet .record-picture")?.naturalWidth>0);
    assert.match(await el(".record-labels").innerText(),/675 × 170/);
    await el(".record-dismiss").tap();
    await el(".record-sheet").waitFor({state:"detached"});
    await el(".size-row").first().waitFor();
    await el(".mw-search input").fill("");
    await el(".mw-search input").fill("PKXXL680");
    assert.equal(await el(".size-row").count(),1);
    await el("#sizeFilter").tap();
    await el("#sizeMarket").selectOption("RU");
    await el("#sizeOptions [data-done]").tap();
    assert.match(await el(".size-row").first().innerText(),/× .* cm/);
    await go("custom-analysis.html");
    await el(".mw-head button").first().tap();
    const drawer=el(".mw-navigation");
    await drawer.waitFor();
    assert.equal(await drawer.evaluate(d=>d.clientHeight===innerHeight&&getComputedStyle(d,"::backdrop").backdropFilter.includes("blur")),true);
    const history=el(".mw-recent-item");
    assert.ok((await history.count())>=2);
    const count=await history.count();
    await history.first().locator("button").tap();
    assert.equal(await history.count(),count-1);
    await el(".mw-recent-title button").tap();
    assert.equal(await history.count(),0);
    const session=await p.context().newCDPSession(p);
    for(const [type,x] of [["touchStart",340],["touchMove",230],["touchMove",100],["touchEnd",0]]){
      await session.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x,y:335}]});
    }
    await drawer.waitFor({state:"detached"});
    await session.detach();
    await el(".mw-head button").first().click();
    await drawer.waitFor();
    assert.equal(await history.count(),0);
    await el(".mw-navigation input").fill("尺码");
    assert.ok(await el(".mw-navigation .ui-entry:visible").count()>0);
    // Isolate the vertical sheet gesture from the navigation drawer's CDP touch session.
    await p.close();
    p=await phone();
    sizes=el("[data-size-row]");full=el("[data-year-row]");
    await go("size-match.html?q=Acura%20MDX&view=compressed");
    await el("[data-open-model]").first().click();
    await sizes.first().waitFor();
    assert.equal(await sizes.count(),3);
    assert.match(await el(".model-detail-sheet").innerText(),/3 条压缩 · 11 条全量/);
    for(const close of ["mask","button","esc","back","drag"]){
      await sizes.last().click();
      const grip=el(".record-grip");
      await grip.waitFor();
      assert.equal(await full.count(),6);
      if(close==="mask")await p.touchscreen.tap(40,165);
      if(close==="button")await el(".record-dismiss").tap();
      if(close==="esc"){
        await full.first().press("Enter");
        await el(".inline-vehicle[open]").waitFor();
        await p.keyboard.press("Escape");
      }
      if(close==="back")await p.goBack();
      if(close==="drag"){
        const cdp=await p.context().newCDPSession(p);
        await grip.evaluate(node=>Promise.all(node.parentElement.getAnimations().map(a=>a.finished)));
        const {y}=await grip.boundingBox();
        for(const [type,dy] of [["touchStart",6],["touchMove",45],["touchMove",140],["touchEnd",140]]){
          await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:180,y:y+dy}]});
        }
        await cdp.detach();
      }
      await el(".model-records").waitFor({state:"detached"});
      assert.ok(await sizes.last().evaluate(row=>row===document.activeElement));
    }
    await p.goBack();
    await el(".model-detail-sheet").waitFor({state:"detached"});
    // Isolated session for real touch gestures. Do not pass a CDP fling to a later test.
    await p.close();
    p=await phone();
    await go("size-match.html?q=Acura%20Legend&view=compressed");
    await el("[data-open-model]").first().tap();
    await el("[data-size-row]").first().tap();
    await el("[data-year-row]").first().tap();
    const sheet=el(".model-records");
    const selected=()=>el("[data-detail-tab][aria-pressed=true]").innerText();
    const date=el(".ev-year");
    assert.equal(await selected(),"尺码对比");
    const tabHeights=await el(".vehicle-detail-tabs button").evaluateAll(tabs=>tabs.map(n=>n.getBoundingClientRect().top));
    assert.equal(new Set(tabHeights).size,1);
    assert.equal(tabHeights.length,3);
    assert.equal(await el(".detail-action-row .vehicle-other-actions,.inline-vehicle details").count(),0);
    const state=await p.evaluate(()=>history.state.carSheet);
    const gestures=await p.context().newCDPSession(p);
    const swipe=async(x,y,dx,dy)=>{
      for(let n=0;n<=7;n++){
        await gestures.send("Input.dispatchTouchEvent",{type:n===0?"touchStart":n===7?"touchEnd":"touchMove",
          touchPoints:n===7?[]:[{x:x+dx*n/6,y:y+dy*n/6}]});
      }
      await sheet.evaluate(node=>Promise.all(node.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
    };
    await swipe(80,610,175,3);
    assert.equal(await selected(),"车辆参数");
    assert.ok(await el(".vehicle-dimensions").isVisible());
    assert.equal(await el(".inline-vehicle .fit-total:visible,.inline-vehicle .photo-head:visible").count(),0);
    await swipe(288,610,-175,1);
    await swipe(288,610,-175,1);
    assert.equal(await selected(),"车型演变");
    await el(".ev-sales").waitFor();
    assert.equal(await el(".ev-track").count(),5);
    assert.equal(await el(".inline-vehicle iframe").count(),0);
    const rest=await sheet.boundingBox();
    await swipe(159,520,2,-187);
    await el(".record-tall").waitFor();
    const top=(await sheet.boundingBox()).y;
    assert.ok(top>0 && top<55 && rest.y>150);
    await date.selectOption("1991");
    assert.equal(await el(".ev-item").count(),2);
    assert.match(await el(".ev-lengthMm strong").innerText(),/489–495/);
    const sales=async()=>Number((await el(".ev-sales strong").innerText()).replaceAll(",",""));
    const total=await sales();
    assert.ok(total>0);
    await el(".ev-scope").selectOption({label:"Coupe"});
    const coupe=await sales();
    assert.equal(await el(".ev-lengthMm strong").innerText(),"489");
    const score=await el(".ev-potential strong").innerText();
    await date.selectOption("1995");
    assert.equal(await el(".ev-potential strong").innerText(),score);
    await date.selectOption("1991");
    await el(".ev-scope").selectOption({label:"Sedan"});
    assert.equal(total,coupe+await sales());
    await swipe(180,390,2,125);
    assert.ok(Math.abs((await sheet.boundingBox()).y-rest.y)<2);
    assert.equal(await date.inputValue(),"1991");
    assert.equal(await p.evaluate(()=>history.state.carSheet),state);
    await p.goBack();
    await sheet.waitFor({state:"detached"});
    assert.ok(await el(".model-detail-sheet").isVisible());
    await gestures.detach();
    assert.deepEqual(errors,[]);
    return {compressed:5,full:16,primaryYear:2015,recordSheet:true,evolution:5,resizeAndSwipe:true,dismissModes:5,drawer:true,history:true,sizeLinks:true};
  }finally{await b.close()}
}
check(process.argv[2]).then(v=>console.log(JSON.stringify(v))).catch(e=>{console.error(e);process.exitCode=1});
