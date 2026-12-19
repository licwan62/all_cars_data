const {chromium}=require("playwright");
const assert=require("node:assert/strict");
async function check(base){
 const b=await chromium.launch();
 try {
  const result={};
  for(const mobile of [false,true]){
   const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},isMobile:mobile,hasTouch:mobile});
   const errors=[];
   p.on("pageerror",e=>errors.push(e.message));
   p.setDefaultTimeout(5000);
   await p.goto(new URL("size-match.html?view=compressed&q=Audi%20S3%202020",base).href);
   const input=p.locator(".global-search-input"), opts=p.locator("#global-search-options");
   const mark=p.locator(mobile?".card-year-hits mark":"tr.year-hit mark");
   await mark.first().waitFor();
   assert.deepEqual(await mark.allTextContents(),["2020"]);
   if(process.env.IMAGE_PROOF)await p.screenshot({path:process.env.IMAGE_PROOF.replace(".png",mobile?"-mobile.png":"-desktop.png")});
   if(!mobile){
    const toggle=p.locator("[data-source-toggle]").first();
    assert.equal(await p.locator(".source-detail-row").count(),3);
    await toggle.click();
    assert.equal(await p.locator(".source-detail-row").count(),0);
    await toggle.click();
    await mark.first().waitFor();
   }
   await input.fill("Audi S3 车长=447");
   const pick=opts.getByText('L-MM="4478"',{exact:false}).first();
   await pick.waitFor();
   if(mobile)await pick.tap();else await pick.click();
   assert.match(await input.inputValue(),/4478/);
   await opts.waitFor({state:"hidden"});
   await p.waitForFunction(()=>document.querySelector("tr.year-hit mark,.card-year-hits mark")?.textContent==="2017-2020");
   await input.fill("Audi S3 年款=202");
   await opts.waitFor();
   if(mobile){
    const box=await opts.boundingBox(),search=await input.boundingBox();
    assert.ok(box.y+box.height<=search.y,"搜索候选应向上展开");
    await p.touchscreen.tap(4,90);
   }else await p.mouse.click(20,102);
   await opts.waitFor({state:"hidden"});
   await input.focus();
   await opts.waitFor();
   await input.blur();
   await opts.waitFor({state:"hidden"});
   await input.fill("Audi S3 ");
   const field=opts.getByText("年款 · YEAR=",{exact:true});
   if(mobile)await field.tap();else await field.click();
   assert.equal(await input.inputValue(),"Audi S3 YEAR=");
   await opts.getByText('YEAR="2020"',{exact:false}).first().waitFor();
   await input.fill("Audi S3 2020");
   await input.press("Enter");
   await p.waitForFunction(()=>document.querySelector("tr.year-hit mark,.card-year-hits mark")?.textContent==="2020");
   assert.equal(await opts.isVisible(),false);
   await input.fill("Audi");
   await p.waitForFunction(()=>!document.querySelector(".year-hit,.card-year-hits"));
   assert.deepEqual(errors,[]);
   result[mobile?"mobile":"desktop"]=true;
   await p.close();
  }
  return result;
 }finally{await b.close()}
}
check(process.argv[2]).then(v=>console.log(JSON.stringify(v))).catch(e=>{console.error(e);process.exitCode=1});

