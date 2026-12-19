const {chromium}=require("playwright");
const assert=require("node:assert/strict");

(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[],requests=[];
    const go=path=>p.goto(new URL(path,process.argv[2]).href);
    const el=s=>p.locator(s);
    p.setDefaultTimeout(7500);
    p.on("pageerror",e=>errors.push(e.message));
    const samples=["YL","3XL"].map((size,index)=>({
      id:"case"+index,model_name:"Sample "+index,size,market:"US",series:"HAIL",vehicle:{},links:[],
      pending:true,current:"v1",versions:[],thumbs:{LEFT:"test"},cloth:size+"_HAIL-sewing"
    }));
    await p.route("**/api/v1/cover-fits/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path.endsWith("/resolve")){
        const q=req.postDataJSON();
        requests.push(q);
        const items=samples.filter(r=>!q.size||q.size===r.size);
        return route.fulfill({json:{items,total:items.length,stats:{},filters:{size:["YL","3XL"]},directory:{YL:1,"3XL":1}}});
      }
      return route.fulfill({json:{items:[],level:0,patterns:[]}});
    });
    await go("size-match.html?view=compressed&q=Acura%20ADX");
    const cell=el(".fitment-trigger").first();
    await cell.waitFor();
    assert.equal(await cell.locator(".size-code-tag").innerText(),"Y3");
    await cell.click();
    await el(".detail-fitment-title .size-code-tag").waitFor();
    assert.match(await el(".fitment-detail-chart").first().textContent(),/YL · Y3/);
    await p.keyboard.press("Escape");
    for(const [q,size,code] of [["s3","3XL","S3"],["Audi S3","3M","S1"],["P0","PK-S","P0"],["Y3","YL","Y3"]]){
      await el(".global-search-input").fill(q);
      if(q==="Y3")await el(".global-search-input").press("Enter");
      await p.waitForFunction(([size,code])=>{
        const nodes=Array.from(document.querySelectorAll(".fitment-trigger b"));
        return nodes.length&&nodes.every(n=>n.firstChild.textContent.trim()===size&&n.querySelector(".size-code-tag")?.textContent===code);
      },[size,code]);
    }
    assert.ok(await p.evaluate(()=>Object.entries(SizeCodes).length>0&&SizeCodes.raw("H1","EU")==="2S"&&SizeCodes.code("2S","RU")==="H0"));
    for(const [market,code,expected] of [["EU","H1","2S"],["RU","H0","2S"]]){
      await go("size-match.html?view=full&market="+market+"&q="+code);
      await cell.waitFor();
      assert.equal(await cell.locator("b").evaluate(n=>n.firstChild.textContent.trim()),expected);
      assert.equal(await cell.locator(".size-code-tag").innerText(),code);
    }
    await go("custom-analysis.html#patterns");
    await el("#pattern-search").fill("Y3");
    await el('[data-id="HAIL-YL"]').first().waitFor();
    await el('[data-id="HAIL-YL"]').first().click();
    assert.match(await el(".linked-sizes").innerText(),/YL · Y3/);
    await el("#sizesTab").click();
    await el("#sizeSearch").fill("y3");
    await p.waitForFunction(()=>document.querySelectorAll("#sizeRows .size-row").length===1);
    assert.match(await el("#sizeRows summary").innerText(),/YL · Y3/);
    await go("custom-analysis.html#fits");
    await el("#mapFitSearch").fill("y3");
    await el("#mpSearch").fill("Y3");
    assert.equal(await el("#mpFits [data-fit]").count(),1);
    assert.match(await el("#mpFits").innerText(),/YL · Y3/);
    assert.match(await el("#mpDrawings").innerText(),/HAIL-YL/);
    await el("#mpGallery").click();
    await el("#caseSearch").fill("Y3");
    await p.waitForFunction(()=>document.querySelectorAll("#content [data-open]").length===1);
    assert.equal(requests.at(-1).size,"YL");
    assert.match(await el("#content").innerText(),/YL · Y3/);
    await go("product-fitment.html#tm");
    await el("#q").fill("y3");
    await el("tbody .size").first().waitFor();
    assert.match(await el("tbody .size").first().innerText(),/YL · Y3/);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({matching:true,model:true,patterns:true,library:true,gallery:true,batch:true}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
