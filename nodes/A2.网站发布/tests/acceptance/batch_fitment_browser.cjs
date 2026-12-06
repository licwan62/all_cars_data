"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {performance} = require("node:perf_hooks");
const {chromium} = require(process.env.SIZE_MATCH_PLAYWRIGHT || "playwright");

const args = Object.fromEntries(Array.from({length:(process.argv.length - 2) / 2}, (_, i) =>
  [process.argv[2 + i * 2].slice(2),process.argv[3 + i * 2]]));
const root = path.dirname(args.out);
const site = new URL("size-match.html", args.url).href;
const headings = "车厂,车型,结构,年份,尺码\n";
const sample = "丰田,Camry,Sedan,2017,3XL";
const failure = "</script><img src=x onerror=alert(1)>";

async function run() {
  await fs.mkdir(root, {recursive:true});
  const browser = await chromium.launch({headless:true,channel:process.env.SIZE_MATCH_BROWSER||undefined});
  const page = await browser.newPage({viewport:{width:1440,height:950}, acceptDownloads:true});
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const action = (name, tab = page) => tab.locator(`[data-action="${name}"]`);
  const body = page.locator(".bf-content");
  async function open(tab) {
    await tab.goto(site);
    await tab.getByRole("button",{name:"批量分析",exact:true}).click();
    await tab.locator("[data-paste]").waitFor();
  }
  async function preview(csv) {
    await page.locator("[data-paste]").fill(csv);
    await action("preview").click();
    await action("begin").waitFor();
  }
  async function screenshot(tab, name) {
    await tab.screenshot({path:path.join(root,name)});
  }
  const results = {};
  try {
    await open(page);
    await page.locator(".bf-file-options summary").click();
    const [template] = await Promise.all([page.waitForEvent("download"), action("template").click()]);
    const templateBytes = await fs.readFile(await template.path());
    assert.equal(template.suggestedFilename(), "车型匹配简表-已有尺码.csv");
    assert.equal(templateBytes.toString(), "\uFEFF车厂,车型,结构,年份,尺码\r\n");

    const scenario = headings + [sample, "Toyota,Camry_typo,Sedan,2017,3XL",
      "Ford,F-150,Pickup,2024,PK-L","Toyota,Camry,Sedan,1886;2017,3XL",
      `Toyota,${failure},Sedan,2022,定制`].join("\n");
    await page.locator("[data-upload]").setInputFiles({name:"验收示例-非实际发货.csv",mimeType:"text/csv",buffer:Buffer.from(scenario)});
    await action("begin").waitFor();
    await action("begin").click();
    await body.getByText("AMBIGUOUS_CONFIG",{exact:false}).waitFor();
    assert.match(await body.innerText(), /YEAR_GAP/);
    assert.equal(await action("analyze").isEnabled(), false);
    await body.locator('[data-open-row="3"]').click();
    await body.locator('input[name="车型"]').fill("Camry");
    await body.getByRole("button",{name:"保存并重新解析"}).click();
    await body.getByText("第 3 行 · 待确认").waitFor();
    await action("confirm-all").click();
    await action("exclude-all").click();
    await body.getByText("将排除 2 行").waitFor();
    await action("exclude-apply").click();
    await action("analyze").click();
    await body.getByText("尺码与覆盖范围",{exact:true}).waitFor();
    await screenshot(page,"batch-fitment-desktop.png");
    await body.locator("[data-report-view]").selectOption("车型图鉴");
    await body.locator("details.bf-car > summary").first().click();
    await body.getByText("R37a2677ca4",{exact:true}).first().waitFor();
    await body.locator(".bf-car[open] td").getByText("通过 · 201 mm",{exact:false}).first().waitFor();

    await page.locator(".bf-more summary").click();
    const [exported] = await Promise.all([page.waitForEvent("download"),action("export").click()]);
    const report = path.join(root,"批量尺码分析-示例.html");
    await exported.saveAs(report);
    const offline = await browser.newContext({offline:true, acceptDownloads:true});
    const local = await offline.newPage();
    const external = [];
    local.on("request", request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
    local.on("pageerror", error => errors.push(error.message));
    await local.goto(pathToFileURL(report).href);
    await local.locator("[data-report-view]").selectOption("审核记录");
    const review = local.locator("[data-report-body]");
    await review.getByText(failure,{exact:false}).filter({visible:true}).first().waitFor();
    assert.equal(await review.locator("img").count(), 0);
    await local.locator("[data-report-view]").selectOption("车型图鉴");
    await local.locator(".bf-car > summary").first().click();
    await local.locator("canvas").first().waitFor();
    await local.locator("[data-report-search]").fill("Camry");
    const [csv] = await Promise.all([local.waitForEvent("download"),local.locator("[data-report-csv]").click()]);
    assert.match((await fs.readFile(await csv.path(),"utf8")), /R37a2677ca4/);
    assert.deepEqual(external, []);
    results.offline = {externalRequests:external.length, file:path.basename(report)};
    await offline.close();

    if (!await page.locator(".bf-more").evaluate(el=>el.open)) await page.locator(".bf-more summary").click();
    await action("review").click();
    await body.locator("[data-filter]").selectOption("");
    await body.locator('[data-open-row="2"]').click();
    await body.locator('input[name="年份"]').fill("2016;2017");
    await body.getByRole("button",{name:"保存并重新解析"}).click();
    await body.getByText("第 2 行 · 待确认").waitFor();
    assert.equal(await action("report").count(),0);
    await action("import").click();
    await page.locator("[data-upload]").setInputFiles({name:"坏文件.csv",mimeType:"text/csv",buffer:Buffer.from('车厂,车型\nFord,"坏')});
    await page.locator(".bf-status").getByText(/未闭合/).waitFor();
    await action("resume").click();
    await body.getByText("2016;2017",{exact:true}).waitFor();
    await action("import").click();

    await page.locator(".bf-file-options:not([open]) summary").click();
    await page.locator("[data-mode]").selectOption("auto");
    await preview(headings + [sample, "Toyota,Camry,Sedan,2022,定制"].join("\n"));
    await action("begin").click();
    await page.locator(".bf-status").getByText(/明确确认忽略/).waitFor();
    await page.locator("[data-ignore-size]").check();
    await action("begin").click();
    await body.getByText("待确认 1",{exact:true}).waitFor();
    await body.getByText("定制 · 暂不分析 1",{exact:true}).waitFor();
    await action("confirm-all").click();
    await action("analyze").click();
    await body.getByText("尺码分配与拆分",{exact:true}).waitFor();
    results.auto = "读取 A0 匹配，并保留定制行";

    const compact = await browser.newPage({viewport:{width:390,height:844},isMobile:true});
    compact.on("pageerror",error => errors.push(error.message));
    await open(compact);
    assert.equal(Math.round((await compact.locator(".bf-dialog").boundingBox()).width),390);
    await screenshot(compact,"batch-fitment-mobile.png");
    await compact.close();

    if (!await page.locator(".bf-more").evaluate(el=>el.open)) await page.locator(".bf-more summary").click();
    await action("review").click();
    await action("import").click();
    await page.locator(".bf-file-options:not([open]) summary").click();
    await page.locator("[data-mode]").selectOption("existing");
    await page.locator("[data-upload]").setInputFiles({name:"5,000 行合成样例.csv",mimeType:"text/csv",
      buffer:Buffer.from(headings + Array(5000).fill(sample).join("\n"))});
    await action("begin").waitFor();
    const started = performance.now();
    await action("begin").click();
    await body.getByText("待确认 5000",{exact:true}).waitFor({timeout:90000});
    const parsed = performance.now();
    await action("confirm-all").click();
    await action("analyze").click();
    await body.getByText("尺码与覆盖范围",{exact:true}).waitFor();
    results.performance = {rows:5000, scenario:"同一真实发布车型重复 5000 行的合成输入",
      parseMs:Math.round(parsed - started), confirmAndAnalyzeMs:Math.round(performance.now() - parsed)};

    const mismatch = await browser.newPage();
    await mismatch.route(/size-match-data-01-us-nonpick-\d+-toyota\.json$/, route =>
      route.fulfill({status:200,contentType:"application/json",body:"{}"}));
    await open(mismatch);
    await mismatch.locator("[data-paste]").fill(headings + sample);
    await action("preview",mismatch).click();
    await action("begin",mismatch).click();
    await mismatch.locator(".bf-content").getByText(/VERSION_MISMATCH/).waitFor();
    await mismatch.close();
    assert.deepEqual(errors, []);
    await fs.writeFile(args.out, JSON.stringify({status:"passed",...results},null,2));
    console.log("PASS batch review, correction, exclusion, replacement, rule evidence, auto, version mismatch, offline export, mobile and 5,000 rows");
  } finally {
    if (!results.performance) await screenshot(page,"batch-fitment-last-state.png");
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1;});
