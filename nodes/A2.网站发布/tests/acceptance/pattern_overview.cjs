const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {execFileSync}=require("node:child_process");

(async()=>{
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(10000);
    const url=new URL("custom-analysis.html",process.argv[2]);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const el=s=>page.locator(s);
    const html=await (await page.request.get(url.href)).text();
    const records=JSON.parse(html.match(/<script id="pattern-board-data"[^>]*>(.*?)<\/script>/s)[1]);
    const hail=records.find(r=>r.id==="HAIL-3XL");
    const photo=await (await page.request.get(new URL(hail.thumbnail,url).href)).body();
    const thumbs=Object.fromEntries(["LEFT","FRONT","RIGHT","REAR","LEFT_FRONT_HIGH","RIGHT_REAR_LOW"].map(k=>[k,k]));
    const sample={thumbs,size:"3XL",series:"HAIL",cloth:"3XL_HAIL-sewing",market:"US",rating:"待评估",pending:true,
      current:"v1",versions:[{id:"v1",assets:thumbs,thumbs,recognition:{},meta:{},warnings:[]}],
      model:{id:"fixture"},vehicle:{},links:[],model_name:"Sample One",id:"hint"};
    const items=[sample,{...sample,id:"actual",model_name:"Sample Two",pattern_id:hail.id,edition:hail.fitment.pdf_sha256},
      {...sample,id:"old",pattern_id:hail.id,edition:"previous"},
      {...sample,id:"other",model_name:"Other Fit",size:"5XL",cloth:"5XL_HAIL-sewing"}];
    let offline=false;
    await page.route("**/api/v1/cover-fits/**",async route=>{
      const path=new URL(route.request().url()).pathname;
      if(offline)return route.fulfill({status:503,json:{error:"offline"}});
      if(path.endsWith("/drawings"))return route.fulfill({json:{items:[]}});
      if(path.endsWith("/health"))return route.fulfill({json:{level:0,patterns:[{id:hail.id}]}});
      if(path.includes("/assets/"))return route.fulfill({body:photo,contentType:"image/png"});
      if(path.endsWith("/resolve")){
        const {offset}=route.request().postDataJSON();
        return route.fulfill({json:{total:items.length,items:items.slice(offset,offset+2),directory:{},stats:{},filters:{}}});
      }
      return route.fulfill({json:items.find(i=>path.endsWith("/"+i.id))});
    });
    await page.goto(url.href);
    assert.equal(await el("#casePivot").count(),0);
    await el('[data-id="HAIL-3XL"]').first().waitFor();
    await page.waitForFunction(()=>window.fitOverview?.find("hint"));
    await page.evaluate(()=>window.fitOverview.show("hint"));
    assert.match(await el("#currentLabel").innerText(),/HAIL-3XL/);
    assert.match(await el("#overviewSizes").innerText(),/505 cm/);
    assert.match(await el("#drawingFacts").innerText(),/厘米/);
    assert.equal(await page.evaluate(()=>FitLinks.standardTitle({vehicle:{make:"Nissan",model:"Frontier",year:2021,
      cab_oem:"Crew",bed_label:"5",vehicle_id:"v"},links:[{vehicle_id:"v",type:"精确模拟"}]})),"2021 Nissan Frontier · Crew · 5 ft");
    assert.match(await el("#overviewFit").innerText(),/版型待核/);
    assert.equal(await el("#overviewFit option").count(),2);
    await el('[data-angle="REAR"]').click();
    await el(".fit-photo").click();
    await el("#fitLightbox[open]").waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await el(".fit-photo").evaluate(e=>e===document.activeElement));
    await el("#sizesTab").click();
    await page.waitForFunction(()=>document.querySelectorAll("#sizeRows .size-row").length>1);
    await el("#sizeSearch").fill("3XL");
    await el("#sizeRows .size-drawing .fit-count").first().evaluate(r=>r.closest("details").open=true);
    await el("#sizeRows .size-drawing .fit-count").first().click();
    await el("#reportCurrent:enabled").waitFor();
    const download=async selector=>{
      const [d]=await Promise.all([page.waitForEvent("download",{timeout:30000}),el(selector).click()]);
      return d.path();
    };
    const pdf=fs.readFileSync(await download("#reportCurrent"));
    const pages=await page.evaluate(async data=>{
      const doc=await PDFLib.PDFDocument.load(data);
      for(const p of doc.getPages()){
        const factor=p.node.get(PDFLib.PDFName.of("UserUnit"))?.asNumber()||1;
        if(Math.max(p.getWidth(),p.getHeight())*factor>842)throw Error("Oversized report page");
      }
      return doc.getPageCount();
    },pdf.toString("base64"));
    assert.equal(pages,3);
    async function checkOrder(bytes,expected){
      const order=await page.evaluate(async data=>{
        const doc=await PDFLib.PDFDocument.load(data);
        return doc.getPages().map(p=>{
          const objects=p.node.Resources().lookup(PDFLib.PDFName.of("XObject"));
          return objects.lookup(objects.keys()[0]).dict.get(PDFLib.PDFName.of("Subtype")).toString();
        });
      },bytes.toString("base64"));
      assert.deepEqual(order,expected);
    }
    await checkOrder(pdf,["/Form","/Image","/Image"]);
    await el("#pattern-reset").click();
    await checkOrder(fs.readFileSync(await download("#reportMerge")),["/Form","/Form","/Image","/Image","/Image"]);
    await el("#sizePivot").selectOption("3XL");
    await el("#fitPivot").selectOption("has");
    assert.equal(await el(".pattern-choice").count(),1);
    const zip=await download("#reportBatch");
    execFileSync("python",["-c","import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None and len(z.namelist())==1 and z.namelist()[0].startswith('HAIL-3XL-')",zip]);
    await el("#pattern-reset").click();
    await el("#pattern-search").fill("Other Fit");
    assert.match(await el("#currentLabel").innerText(),/HAIL-5XL/);
    await el("#pattern-search").fill("Bronco");
    assert.ok(await el("#reportCurrent").isDisabled());
    await page.setViewportSize({width:390,height:844});
    await page.goto(url.href+"?project=hail");
    assert.equal(await el("#casePivot").count(),0);
    await page.waitForFunction(()=>window.fitOverview?.find("hint"));
    await page.evaluate(()=>window.fitOverview.show("hint"));
    await el(".fit-photo").click();
    await el(".picture-sheet").waitFor();
    await page.goBack();
    await el(".picture-sheet").waitFor({state:"hidden"});
    await el("#pattern-viewport img").waitFor();
    await page.goBack();
    await el(".pattern-card").first().waitFor();
    offline=true;
    await page.reload();
    await el("#retryCases").waitFor();
    assert.ok(await el("#reportBatch").isDisabled());
    assert.ok(await el("#pdfBatch").isEnabled());
    offline=false;
    await el("#retryCases").click();
    await el("#reportBatch:enabled").waitFor();
    await el("#caseToggle").click();
    await el("#mpEditor").waitFor();
    assert.ok(await el("#pattern-board").isHidden());
    assert.equal(await el("[data-fit]").count(),4);
    await el("#mpFitMode").selectOption("stale");
    assert.equal(await el("[data-fit]").count(),1);
    await el("#mpDrawingMode").selectOption("none");
    assert.equal(await el('[data-drawing="HAIL-3XL"]').count(),0);
    assert.equal(await el("#mpNew").count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el("#sizesTab").click();
    await el("#sizeLibrary").waitFor();
    assert.ok(await el("#fitManager").isHidden());
    assert.ok(await el("#sizeRows .size-row").count()>1);
    await page.goto(new URL("fit-gallery.html?series=HAIL",url).href);
    await el("#fitManager article").first().waitFor();
    assert.equal(new URL(page.url()).pathname,url.pathname);
    assert.equal(new URL(page.url()).searchParams.get("series"),"HAIL");
    assert.ok(await el("#addCases").isHidden());
    assert.ok(await el("#upload").evaluate(b=>b.hidden));
    await el('[data-overview="hint"]').click();
    await el("#pattern-viewport img").waitFor();
    assert.ok(await el("#fitManager").isHidden());
    await el(".case-facts a.fit-teaser").click();
    await el("#drawer #stage img").waitFor();
    assert.equal(await el("#editForm").count(),0);
    await page.keyboard.press("Escape");
    await el("#drawer").waitFor({state:"hidden"});
    assert.match(await el("#overviewFit").innerText(),/版型待核/);
    assert.equal(await page.evaluate(()=>SiteUI.groups.flatMap(g=>g[1]).filter(r=>r[2].endsWith("/fit-gallery.html")).length),0);
    items.push({...items[1],id:"alternate",model_name:"Sample Two.002"});
    await page.goto(url.href+"?project=hail");
    await el("#reportMerge:enabled").waitFor();
    await el("#reportMerge").click();
    const choice=el("#fitExportChoices");
    await choice.waitFor();
    assert.equal(await choice.locator("input").count(),2);
    assert.ok(await choice.locator("button").last().isDisabled());
    assert.ok(await choice.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await page.keyboard.press("Escape");
    await choice.waitFor({state:"hidden"});
    await el("#reportMerge").click();
    await choice.locator('input[value="alternate"]').check();
    await checkOrder(fs.readFileSync(await download("#fitExportChoices button:last-child")),["/Form","/Form","/Image","/Image","/Image"]);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({edition:true,pagination:true,linkedSizes:true,pages,batch:true,back:true,retry:true}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

