const { chromium }=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch();
  try{
    for(const width of [1440,390]){
      const p=await browser.newPage({viewport:{width,height:850}});
      p.setDefaultTimeout(9000);
      const errors=[];
      p.on("pageerror",e=>errors.push(e.message));
      await p.goto(new URL("size-match.html",process.argv[2]).href);
      await p.locator(".search-summary[data-status=ready]").waitFor({state:"attached"});
      const input=p.locator(".global-search-input");
      const button=p.getByRole("button",{name:"AI 查询",exact:true});
      const bar=p.locator(".smart-summary"),requests=[];
      await p.route("**/listing-checker/api/vehicle-plan",async route=>{
        const text=route.request().postDataJSON().text;
        requests.push(text);
        if(text==="测试失败")return route.fulfill({status:502,json:{detail:"模型暂不可用"}});
        if(text==="慢请求")await new Promise(resolve=>setTimeout(resolve,500));
        await route.fulfill({json:text.includes("2010")?{
          filters:[["year",">","2010"]],order:"",direction:"desc",limit:0,group:"make"
        }:text.includes("福特")?{
          filters:[["make","=","Ford"],["body","=","Hatchback"]],order:"",direction:"desc",limit:0,group:""
        }:{filters:[["size","=","PK-S"]],order:"width",direction:"desc",limit:10,group:""}});
      });
      await input.fill("Audi RS 3");
      await p.locator("#global-search-options [role=option]").first().waitFor();
      await input.press("ArrowDown");
      await input.dispatchEvent("compositionstart");
      await input.press("Enter");
      await input.dispatchEvent("compositionend");
      assert.equal(requests.length,0);
      await input.fill("US 福特两厢车");
      await input.press("Enter");
      await bar.filter({hasText:"匹配 42 条"}).waitFor();
      assert.match(await input.inputValue(),/^(US )?福特两厢车$/);
      assert.equal(requests[0],"福特两厢车");
      assert.equal(await p.locator("dialog[open]").count(),0);
      await input.fill("最宽的十个 PK-S 记录");
      await button.click();
      const submit=p.locator("[data-smart-car]");
      await p.locator(".lens-on .lens-drop").waitFor();
      assert.equal(requests.length,1);
      await submit.click();
      await bar.filter({hasText:"匹配 227 条"}).waitFor();
      const rows=p.locator("tr.vehicle-detail-row:not(.source-detail-row)");
      if(width===1440){
        assert.equal(await rows.count(),10);
        assert.match(await rows.first().innerText(),/Silverado/);
      }
      await bar.getByText("追问").click();
      await input.fill("只保留2010年以后的，按品牌统计");
      await input.press("Enter");
      await bar.filter({hasText:"匹配 4 条"}).waitFor();
      assert.equal(await bar.locator("option").count(),3);
      await bar.getByText("清除").click();
      await bar.waitFor({state:"hidden"});
      assert.equal(requests.length,3);
      await input.fill("测试失败");
      await button.click();
      await submit.click();
      await p.getByText("模型暂不可用").waitFor();
      await p.locator("[data-exit-ai]").click();
      assert.equal(await input.inputValue(),"测试失败");
      await input.fill("慢请求");
      await Promise.all([p.waitForRequest("**/api/vehicle-plan"),input.press("Enter")]);
      await input.fill("Ford");
      await p.waitForTimeout(650);
      assert.equal(await input.inputValue(),"Ford");
      assert.equal(await bar.isVisible(),false);
      assert.equal(requests.length,5);
      let photos=0;
      await p.route("**/listing-checker/api/vehicle-photo",async route=>{
        photos++;
        assert.match(route.request().headers()["content-type"],/multipart/);
        await route.fulfill({json:{make:"Ford",model:"F-150",evidence:"车头特征",plan:{
          filters:[["make","=","Ford"],["model","=","F-150"]],order:"",direction:"desc",limit:0
        }}});
      });
      await input.fill("");
      await button.click();
      const image=p.locator(".lens-drop img");
      const png=await p.screenshot({clip:{x:0,y:0,width:60,height:60}});
      await p.locator("[data-car-image]").setInputFiles({name:"car.png",mimeType:"image/png",buffer:png});
      await image.waitFor();
      await p.locator("[data-remove-image]").click();
      await image.waitFor({state:"hidden"});
      await p.locator(".lens-drop").evaluate((el,data)=>{
        const transfer=new DataTransfer();
        transfer.items.add(new File([Uint8Array.from(data)],"car.png",{type:"image/png"}));
        el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:transfer}));
      },[...png]);
      await image.waitFor();
      assert.equal(photos,0);
      await submit.click();
      await p.locator(".lens-evidence").filter({hasText:"车头特征"}).waitFor();
      await bar.filter({hasText:"F-150"}).waitFor();
      assert.equal(photos,1);
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log(JSON.stringify({desktop:true,mobile:true,inline:true,cancellation:true,photo:true}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
