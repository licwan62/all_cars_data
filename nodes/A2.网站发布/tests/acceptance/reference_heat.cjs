const assert=require("node:assert/strict");
const {chromium}=require("playwright");

(async()=>{
  const browser=await chromium.launch();
  const checked={};
  try{
    for(const width of [1360,390]){
      const phone=width<760;
      const page=await browser.newPage({viewport:{width,height:840},isMobile:phone,hasTouch:phone,reducedMotion:"reduce"});
      page.setDefaultTimeout(6000);
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      const el=s=>page.locator(s);
      const open=key=>page.goto(new URL("size-ref.html?store="+key,process.argv[2]).href);
      const heat=await (await page.request.get(new URL("data/generated/size-reference-heat.json",process.argv[2]).href)).json();
      assert.equal(heat.step_mm,50);
      for(const key of ["US","EU","RU","TM"]){
        await open(key);
        await el(".rh-pool").first().waitFor();
        const rows=el(".rh-row");
        const total=Object.values(heat.sources[key]).flatMap(b=>Object.values(b)).reduce((a,b)=>a+b,0);
        const distribution=heat.distribution[key];
        const numeric=values=>Object.values(values).reduce((a,b)=>a+b,0);
        const full=Object.values(distribution.categories).flatMap(c=>Object.values(c)).reduce((n,row)=>n+numeric(row),0);
        const unmatched=Object.values(distribution.categories).reduce((n,c)=>n+numeric(c.unmatched||{}),0);
        assert.equal(full,total+unmatched);
        assert.equal(await el(".lo-summary b").first().textContent(),full.toLocaleString("en-US"));
        assert.equal(await el('[data-list="miss"] b').textContent(),unmatched.toLocaleString("en-US"));
        assert.equal(await rows.count(),Object.keys(heat.sources[key]).length);
        assert.equal(await el(".rh-count b").evaluateAll(nodes=>nodes.reduce((sum,n)=>sum+Number(n.textContent.replaceAll(",","")),0)),total);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        const codeFor=size=>el('.rh-open[aria-label="查看 '+size+' 的规则"] .rh-code').first().textContent();
        if(key==="US"){
          assert.deepEqual(await el(".rh-title h3").allTextContents(),["两厢车","Minivan","三厢车","跑车","老爷车","越野车","皮卡"]);
          for(const [size,code] of Object.entries({"2M":"H1","5XL":"V3","3M":"S1","3M-0":"C1","4L-0":"L2",YL:"Y3","PK-M":"P1"}))
            assert.equal(await codeFor(size),code);
          if(!phone){
            await el("[data-ref-query]").fill("c1");
            assert.equal(await rows.count(),1);
            assert.equal(await page.evaluate(()=>SiteCommon.referenceExport().rows[0]["尺码代码"]),"C1");
          }
        }
        if(key==="RU")assert.equal(await codeFor("2S"),"H0");
        if(key==="EU"){
          assert.equal(await codeFor("2S"),"H1");
          assert.equal(await codeFor("4S"),"L0");
          assert.match(await el('.rh-open[aria-label="查看 2L+ 的规则"]').innerText(),/代码待核/);
        }
        checked[key]=total;
      }
      await open("US");
      await el('[data-pool="S"]').click();
      assert.equal(await el('.lo-legend [aria-pressed="true"]').getAttribute("data-class"),"三厢车");
      const sedan=heat.distribution.US.categories["三厢车"];
      const expected=Object.values(sedan).flatMap(v=>Object.values(v)).reduce((s,v)=>s+v,0);
      assert.equal(await el(".lo-summary b").first().textContent(),expected.toLocaleString("en-US"));
      const band=el('.lo-range[aria-label^="S3 ·"]');
      await band.click();
      const rule=await band.getAttribute("data-rule");
      const stats=heat.distribution.US.within["三厢车"][rule];
      const closeList=async()=>{
        await page.keyboard.press("Escape");
        await page.waitForFunction(()=>!document.querySelector(".ref-dialog[open]")&&!history.state?.refSheet);
      };
      const verifyList=async count=>{
        await el(".mv-list .mv-results summary").first().waitFor();
        assert.ok((await el(".mv-info").textContent()).startsWith(count.toLocaleString("en-US")+" 条"));
        assert.ok(await el(".mv-list").evaluate(n=>n.scrollWidth<=n.clientWidth+1));
      };
      await verifyList(Object.values(stats).reduce((s,n)=>s+n,0));
      await el('[data-kind="same"]').click();
      await verifyList(stats.same);
      await el(".mv-results summary").first().click();
      await el(".mv-record").first().waitFor();
      await closeList();
      assert.deepEqual(await el(".lo-readout b").allTextContents(),[Object.values(stats).reduce((s,n)=>s+n,0),stats.same,stats.other,stats.unmatched||0].map(String));
      await el(".lo-bars").press("Home");
      assert.equal(await el(".lo-bars").getAttribute("aria-valuenow"),"0");
      await el(".lo-bars").press("ArrowRight");
      assert.equal(await el(".lo-bars").getAttribute("aria-valuenow"),"1");
      await el(".lo-fold").click();
      assert.ok(await el(".lo-body").isHidden());
      await el(".lo-fold").click();
      await el('[data-class=""]').click();
      const peak=Number(await el(".lo-bars").getAttribute("aria-valuenow"));
      const count=Number((await el('[data-list="bin"] b').textContent()).replaceAll(",",""));
      await el('[data-index="'+peak+'"]').locator("span").first().click();
      await verifyList(count);
      await closeList();
      for(const [key,name,other] of [["H","两厢车","V"],["V","Minivan","H"]]){
        await el('[data-class="'+name+'"]').click();
        const grouped=heat.distribution.US.categories[name];
        const total=Object.values(grouped).flatMap(b=>Object.values(b)).reduce((s,n)=>s+n,0);
        assert.equal(await el('[data-list="total"] b').innerText(),total.toLocaleString("en-US"));
        assert.ok((await el(".lo-range b").allTextContents()).every(code=>code.startsWith(key)));
        const shared=el('[data-list="shared"]');
        const amount=Number(await shared.locator("b").innerText());
        await shared.click();
        await verifyList(amount);
        assert.ok((await el(".mv-results summary span:last-child small").allTextContents()).every(t=>t.startsWith(other)));
        await closeList();
        const counter=el(".rh-count").first();
        const n=Number(await counter.locator("b").innerText());
        await counter.click();
        await verifyList(n);
        await closeList();
      }
      await el('[data-class=""]').click();
      assert.ok(await el(".rh-pool").count()>1);
      const pool=el('[data-pool="Y"]');
      await pool.click();
      assert.equal(await el(".rh-pool").count(),1);
      const row=el('.rh-open[aria-label="查看 YL 的规则"]');
      const before=await row.locator(".rh-chart").innerHTML();
      await row.press("Enter");
      const dialog=el("dialog.ref-dialog[open]");
      await dialog.waitFor();
      assert.equal(await dialog.locator(".rh-code").innerText(),"Y3");
      const rect=await dialog.boundingBox();
      if(!phone)assert.equal(Math.round(rect.x+rect.width),width);
      else assert.ok(rect.y>0);
      await dialog.locator("summary").first().click();
      assert.equal(await dialog.locator(".rh-bin b").evaluateAll(nodes=>nodes.reduce((s,n)=>s+Number(n.textContent),0)),
        Number((await row.locator(".rh-count b").innerText()).replaceAll(",","")));
      const item=el(".rh-bin").first();
      const qty=Number(await item.locator("b").textContent());
      await item.click();
      await verifyList(qty);
      await el("[data-mv-dismiss]").click();
      await dialog.locator(".rh-bin").first().waitFor();
      if(phone)await page.goBack();
      else await page.mouse.click(6,350);
      await dialog.waitFor({state:"hidden"});
      await page.waitForFunction(()=>document.activeElement?.classList.contains("rh-open"));
      await row.press("Enter");
      await page.keyboard.press("Escape");
      await dialog.waitFor({state:"hidden"});
      if(!phone){
        await el("[data-ref-query]").fill("YL");
        assert.equal(await row.locator(".rh-chart").innerHTML(),before);
        const download=page.waitForEvent("download");
        await el(".rh-export").click();
        assert.ok((await download).suggestedFilename().endsWith(".csv"));
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log(JSON.stringify(checked));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
