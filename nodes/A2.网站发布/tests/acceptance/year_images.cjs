const { chromium } = require("playwright");
const assert = require("node:assert/strict");
async function verify(base){
 const browser=await chromium.launch();
 try {
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(6000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  const photo=(year,n,body="Sedan")=>({year,sha:String(n).repeat(64),body});
  await p.route("**/ru-delivery/tasks",r=>r.fulfill({json:[{id:"test",make:"Cadillac",model:"DeVille",category:"老车",
   images:[photo("2002",1),photo("2004",2),photo("1998–1999",3),photo("2002",1),photo("2003",4,"Wagon"),photo("1991",5)]}]}));
  await p.route("**/ru-delivery/rows",r=>r.fulfill({json:[]}));
  await p.route("**/api/v1/assets",r=>r.fulfill({json:{items:[]}}));
  await p.route("**/ru-delivery/*/*",r=>{
    const n=r.request().url().split("/").pop()[0];
    if(n==="5")return r.fulfill({status:404});
    return r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 96"><rect width="180" height="96" fill="#edf2fb"/><path d="M20 57L45 51L63 32H112L137 51L161 57V71H20Z" fill="'+["","#174777","#5e768c","#8a4732"][n]+'"/><circle cx="47" cy="70" r="10"/><circle cx="136" cy="70" r="10"/></svg>'});
  });
  await p.goto(new URL("size-match.html?view=compressed&q=Cadillac%20DeVille",base).href);
  const card=p.locator(".model-photo.photo-stack").first();
  await card.waitFor();
  const expectYear=year=>p.waitForFunction(y=>document.querySelector(".model-photo span")?.textContent===y,year);
  await expectYear("2004");
  const session=await p.context().newCDPSession(p);
  async function swipe(dir){
    const {x,y,width,height}=await card.boundingBox();
    for(const [type,f] of [["touchStart",-.28],["touchMove",.1],["touchMove",.28],["touchEnd",0]]){
      // Finish the drag at rest so Chromium does not consume the following tap to stop a fling.
      if(type==="touchEnd")await p.waitForTimeout(150);
      await session.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x+width*(.5+f*dir),y:y+height*.5}]});
    }
  }
  await swipe(-1);await expectYear("2002");
  await swipe(-1);await expectYear("1999 代表");
  await swipe(-1);await expectYear("2004");
  await swipe(1);await expectYear("1999 代表");
  assert.equal(await p.locator("dialog[open]").count(),0);
  await card.tap();
  await p.locator(".model-detail-sheet").waitFor();
  assert.equal(await p.locator(".picture-sheet,.model-lightbox").count(),0);
  const thumbs=p.locator(".year-cover:visible");
  async function checkLayout(){
    await thumbs.first().waitFor();
    assert.equal(await thumbs.count(),1);
    assert.equal(await thumbs.first().textContent(),"3 张");
    assert.equal(await p.locator("[data-year-row]").count(),0);
    const compact=await p.locator(".year-entry").evaluateAll(nodes=>nodes.every(el=>
      el.offsetHeight<=78 && el.scrollWidth<=el.clientWidth && el.querySelectorAll(".year-cover").length<=1));
    assert.ok(compact);
  }
  await checkLayout();
  assert.deepEqual(await p.evaluate(()=>window.VehicleImages.candidates([
    {sha:"a".repeat(64),year:"2024-2025"},
    {sha:"b".repeat(64),year:"2024-2025",reference_year:"2024"}
  ]).map(item=>item.year)),["2024","2025"]);
  const compressed=p.locator("[data-size-row]");
  const full=p.locator("[data-year-row]");
  const groups=await compressed.count();
  const groupLabel=await compressed.first().innerText();
  assert.ok(groupLabel.includes("2005"));
  if(process.env.IMAGE_PROOF)await p.screenshot({path:process.env.IMAGE_PROOF});
  await thumbs.first().tap();
  assert.equal(await p.locator(".picture-sheet,.model-lightbox").count(),0);
  await full.first().waitFor();
  assert.equal(await full.count(),parseInt(groupLabel.match(/(\d+) 条/)[1]));
  const fullThumbs=p.locator(".model-records .year-cover:visible");
  await fullThumbs.nth(1).waitFor();
  assert.equal(await fullThumbs.count(),2);
  assert.equal(await fullThumbs.first().textContent(),"2 张");
  assert.match(await full.first().innerText(),/2000–2005/);
  assert.equal(await full.first().locator(".year-dimensions").count(),1);
  await fullThumbs.first().tap();
  await p.locator('.inline-vehicle [data-detail-panel="fitment"]').waitFor();
  assert.equal(await p.locator(".picture-sheet,.model-lightbox").count(),0);
  await p.locator('[data-detail-tab=vehicle]').tap();
  const infoPhoto=p.locator(".info-photo");
  await infoPhoto.tap();
  const gallery=p.locator(".picture-sheet");
  await gallery.waitFor();
  assert.match(await gallery.innerText(),/2004[\s\S]*1 \/ 2/);
  await p.keyboard.press("ArrowRight");
  assert.match(await gallery.innerText(),/2002/);
  await p.goBack();
  await gallery.waitFor({state:"detached"});
  assert.ok(await infoPhoto.isVisible());
  await infoPhoto.tap();
  await gallery.waitFor();
  await gallery.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  const gesture=(type,points)=>session.send("Input.dispatchTouchEvent",{type:"touch"+type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))});
  await gesture("Start",[[150,403],[230,403]]);
  for(let n=1;n<=5;n++)await gesture("Move",[[150-14*n,403],[230+14*n,403]]);
  await gesture("End",[]);
  assert.ok(await gallery.locator("img").evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a>2));
  await gesture("Start",[[185,310]]);
  await gesture("Move",[[185,400]]);
  await gesture("Move",[[185,630]]);
  await gesture("End",[]);
  await gallery.waitFor({state:"detached"});
  assert.ok(await p.locator(".model-records").isVisible());
  await p.keyboard.press("Escape");
  await p.locator(".model-records").waitFor({state:"detached"});
  await compressed.first().waitFor();
  assert.equal(await compressed.count(),groups);
  await p.locator("[data-card-year]").selectOption("2002");
  await thumbs.first().waitFor();
  assert.match(await thumbs.first().getAttribute("aria-label"),/共 1 张图，首图 2002/);
  await p.locator("[data-card-year]").selectOption("1994");
  assert.equal(await thumbs.count(),0);
  await p.keyboard.press("Escape");
  // Closing the mobile detail pops its history entry asynchronously.
  await p.waitForFunction(()=>!document.querySelector(".model-detail-sheet[open]") && !history.state?.vehicleSheet);
  await p.setViewportSize({width:1440,height:980});
  await p.goto(new URL("size-match.html?view=compressed&q=Cadillac%20DeVille",base).href);
  // The published compressed view defaults to collapsed source rows.
  const parent=p.locator("tr.has-sources").filter({hasText:/2005/}).first();
  const toggle=parent.locator("[data-source-toggle]");
  if(await toggle.getAttribute("aria-expanded")==="false")await toggle.click();
  await p.locator("tr.source-detail-row").filter({hasText:/2000[-–]2005/}).first().scrollIntoViewIfNeeded();
  await p.locator(".record-image.photo-stack").first().waitFor();
  await p.locator("tr.has-sources").first().scrollIntoViewIfNeeded();
  await p.locator('[data-result-view="list"]').click();
  await card.waitFor();
  await card.press("ArrowLeft");
  await expectYear("1999 代表");
  await p.locator("[data-open-model]").first().click();
  await checkLayout();
  await thumbs.first().click();
  await p.locator(".model-lightbox").waitFor();
  assert.equal(await p.locator(".model-lightbox output").innerText(),"1 / 3");
  await p.keyboard.press("Escape");
  assert.deepEqual(errors,[]);
  return {mobileSwipe:true,photoTray:true,pinch:true,loop:true,yearFilter:true,desktop:true,compactDimensions:true,compressedPhotos:true,fullRowPhotos:true,singleYearFirst:true,fixture:"Cadillac DeVille"};
 }finally{await browser.close()}
}
verify(process.argv[2]).then(v=>console.log(JSON.stringify(v))).catch(e=>{console.error(e);process.exitCode=1});



