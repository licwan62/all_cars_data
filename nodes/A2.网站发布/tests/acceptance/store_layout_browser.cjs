const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

async function verify(base, output) {
  const browser = await chromium.launch();
  const errors = [];
  const checks = {};
  try {
    const page = await browser.newPage({viewport: {width: 1707, height: 1253}});
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/ru-delivery/tasks", route => route.fulfill({json:[{id:"test",category:"轿车",make:"Acura",model:"Legend",images:[{year:"1986-1988",sha:"a".repeat(64)}]}]}));
    await page.route("**/ru-delivery/rows", route => route.fulfill({json:[]}));
    const go = name => page.goto(new URL(name, base).href);
    const shot = async name => {
      if (output) await page.screenshot({path: path.join(output, name + ".png")});
    };
    const ready = () => page.waitForSelector('.search-summary[data-status="ready"]');
    const rows = page.locator("tr.vehicle-detail-row");
    const verifyRows = async () => {
      const heights = await rows.evaluateAll(items => [...new Set(items.map(row => row.getBoundingClientRect().height))]);
      assert.deepEqual(heights, [32]);
      assert.equal(await page.locator("th[data-col-key=SHAPE]").count(), 1);
      assert.equal(await rows.first().locator("td.measure-value").count(), 3);
      assert.equal(await page.locator("td.measure-value > *, td.pickup-fit-cell").count(), 0);
    };
    for (const view of ["compressed", "full"]) {
      await go("size-match.html?view=" + view);
      await ready();
      assert.equal(await page.locator('.search-summary').getAttribute('data-view-mode'), view);
      for (const kind of ["nonpick", "pick"]) {
        await page.locator('[data-vehicle-kind="' + kind + '"]').click();
        await ready();
        await verifyRows();
        checks[view + "-" + kind] = await rows.count();
        if (kind === "pick") {
          assert.equal(await page.locator("th[data-col-key=TYPE]").count(), 0);
          assert.equal(await page.locator("td.shape-cell").first().getAttribute("data-shape"), "皮卡");
        }
      }
    }
    await go("size-match.html?view=compressed");
    await ready();
    await page.locator('[data-vehicle-kind="nonpick"]').click();
    await ready();
    await page.locator(".global-search-input").fill("Ford Model T");
    const modelT = rows.filter({has:page.locator("[data-model-cell]").filter({hasText:/^Model T$/})});
    await modelT.first().waitFor();
    assert.equal(await modelT.first().locator(".shape-cell").getAttribute("data-shape"), "古董车");
    await page.locator('[data-table-mode="full"]').click();
    const year1924 = modelT.filter({hasText:"1924"}).first();
    await year1924.locator("[data-model-cell]").click();
    const historyDrawer = page.locator("dialog.vehicle-detail-drawer[open]");
    const selectedYear = historyDrawer.locator(".history-curves").filter({hasText:"1924"}).first();
    await selectedYear.waitFor();
    assert.ok((await historyDrawer.boundingBox()).width <= 561);
    assert.ok(await selectedYear.locator('[data-history-col="lengthMm"] svg').isVisible());
    assert.ok(await historyDrawer.getByRole("checkbox",{name:"全年代",exact:true}).isChecked());
    for (const [name, field] of [["车宽","widthMm"],["车高","heightMm"]]) {
      const toggle = historyDrawer.getByRole("checkbox",{name,exact:true});
      const value = selectedYear.locator(`[data-history-col="${field}"] svg`);
      assert.equal(await toggle.isChecked(),false);
      assert.equal(await value.isVisible(),false);
      await toggle.check();
      assert.ok(await value.isVisible());
      await toggle.uncheck();
      assert.equal(await value.isVisible(),false);
    }
    await historyDrawer.locator("[data-detail-close]").click();
    await page.locator('[data-table-mode="compressed"]').click();
    await ready();
    await page.locator(".global-search-input").fill("");
    await ready();
    const photo = page.locator("td[data-model-cell]").filter({hasText:"Legend"}).locator(".delivery-mark").first();
    await photo.waitFor();
    assert.ok(await photo.evaluate(button => {
      const box = button.getBoundingClientRect(), cell = button.closest("td"), model = cell.getBoundingClientRect();
      return model.right - box.right >= 0 && model.right - box.right < 10 &&
        cell.nextElementSibling.getBoundingClientRect().left >= model.right - 1;
    }));
    await photo.locator("xpath=..").click({position:{x:10,y:10}});
    const imageSection = page.locator("dialog[open] [data-detail-photos]");
    await imageSection.waitFor({state:"visible"});
    assert.match(await imageSection.locator("img").first().getAttribute("src"),/\/ru-delivery\/thumb\/a{64}$/);
    assert.equal(await page.locator("dialog[open] .detail-source-list").count(),0);
    await page.locator("dialog[open] [data-detail-close]").click();
    const combined = page.locator('td[data-shape*="/"]').first();
    assert.ok((await combined.innerText()).includes("／"));
    await combined.hover();
    assert.ok(await page.locator(".size-reference-floating.is-open .shape-sketch").count() >= 2);
    const measurementAlignment = await page.locator("html").getAttribute("data-ecs-ui") === "car" ? "right" : "center";
    assert.equal(await page.locator("td.measure-value").first().evaluate(el => getComputedStyle(el).textAlign), measurementAlignment);
    await page.locator(".global-search-input").fill("BMW");
    await ready();
    const bmw600 = rows.filter({has:page.locator('[data-model-cell]').filter({hasText:/^600$/})}).first();
    assert.match(await bmw600.innerText(), /2M\s*余量过大/);
    await go("us-a6-family.html");
    assert.equal(await page.locator("details").count(),15);
    await go("size-match.html?view=full");
    await ready();
    await page.locator('[data-vehicle-kind="pick"]').click();
    await ready();
    checks.familyAndShape = true;
    const fitHeader = page.locator("th.size-heading");
    assert.equal(await fitHeader.locator(".fitment-heading button").count(),1);
    await fitHeader.locator("[data-fit-filter]").click();
    await fitHeader.locator('.fit-filter-tabs [data-size-open-filter="长度余量"]').click();
    const minMargin = fitHeader.locator('[data-size-range-filter="长度余量"][data-range-side="min"]');
    await minMargin.fill("0");
    assert.equal(await page.locator('[data-filter-chip-key="长度余量"]').count(),0);
    await fitHeader.getByRole("button",{name:"确定",exact:true}).click();
    assert.equal(await page.locator('[data-filter-chip-key="长度余量"]').count(),1);
    const makeFilter = page.getByRole("button",{name:"筛选 MAKE",exact:true});
    await makeFilter.click();
    const chooser = page.locator(".header-filter-popover");
    const makeOption = chooser.locator("[data-size-multi-filter]").first();
    const make = await makeOption.inputValue();
    const initialRows = await rows.allTextContents();
    await makeOption.check();
    assert.deepEqual(await rows.allTextContents(),initialRows);
    await chooser.getByRole("button",{name:"取消",exact:true}).click();
    await makeFilter.click();
    assert.equal(await makeOption.isChecked(),false);
    await makeOption.check();
    await chooser.getByRole("button",{name:"确定",exact:true}).click();
    assert.ok((await page.locator('[data-filter-chip-key="MAKE"]').count()) === 1);
    assert.ok((await rows.locator('td:nth-child(2)').allTextContents()).every(value=>value.includes(make)));
    await page.locator('[data-filter-chip-key="MAKE"]').click();
    const point = page.locator(".fit-length-line .actual-length").first();
    await point.waitFor({state:"visible"});
    assert.ok(await page.locator(".fit-length-line .zone-green").count()>0);
    const unitColors = [];
    for(const unit of ["mm","cm","in"]){
      await page.locator(`[data-size-unit="${unit}"]`).click();
      unitColors.push(await page.locator(".measure-value").first().evaluate(td=>getComputedStyle(td).backgroundImage));
    }
    assert.equal(new Set(unitColors).size,3);
    checks.fitmentTable = true;
    await page.locator('[data-size-unit=in]').click();
    assert.equal(await page.locator('th[data-col-key="L-IN"]').count(), 1);
    await page.locator('[data-size-unit=cm]').click();
    assert.deepEqual(await page.locator('[data-lazy-source] option').evaluateAll(opts => opts.map(o => o.value)), ["US","TM"]);
    checks.toolbar = await page.evaluate(() => [".workspace-controls", ".search-result-toolbar"].map(selector => {
      const controls = [...document.querySelector(selector).querySelectorAll("button,select")].filter(el => el.offsetWidth);
      return [...new Set(controls.map(el => Math.round(el.getBoundingClientRect().y)))];
    }));
    assert.ok(checks.toolbar.every(row => row.length === 1));
    await shot("尺码配对");
    await page.locator('[data-lazy-source]').selectOption("TM");
    await ready();
    await verifyRows();

    await go("size-match.html?view=compressed");
    await page.locator('[data-sidebar-source="EU"]').click();
    await page.locator(".global-search-input").fill("Alfa Romeo");
    await ready();
    const modelRows = model => rows.filter({has:page.locator("[data-model-cell]").filter({hasText:new RegExp("^" + model + "$")})});
    const versionIndex = await page.locator("th").evaluateAll(th => th.find(cell => cell.dataset.colKey === "版本").cellIndex);
    const version = row => row.locator("td").nth(versionIndex);
    const giulia = modelRows("Giulia").filter({hasText:"1962-1978"}).first();
    await giulia.waitFor();
    assert.equal(await version(giulia).innerText(), "");
    assert.equal(await version(modelRows("147").first()).innerText(), "");
    const alfa6 = await modelRows("6").filter({hasText:"1979-1984"}).all();
    assert.deepEqual((await Promise.all(alfa6.map(row => version(row).innerText()))).sort(), ["改款前","改款后"]);
    const target = "105 L4115 W1560 H1430";
    await giulia.locator("[data-model-cell]").click();
    const drawer = page.locator("dialog.vehicle-detail-drawer[open]");
    assert.ok((await drawer.locator(".vehicle-detail-fields").innerText()).includes(target));
    assert.equal(await drawer.getByRole("heading",{name:/^来源车型/}).count(),0);
    await drawer.locator("[data-detail-close]").click();
    await giulia.locator("[data-source-toggle]").click();
    const source = page.locator("tr.source-detail-row").filter({hasText:"1964-1969"}).first();
    assert.equal(await version(source).innerText(), "");
    await source.locator("[data-model-cell]").click();
    assert.ok((await drawer.locator(".vehicle-detail-fields").innerText()).includes(target));
    await drawer.locator("[data-detail-close]").click();
    await page.locator('[data-table-mode="full"]').click();
    await ready();
    await page.locator(".global-search-input").fill("Giulia L4115");
    await page.waitForFunction(() => document.querySelectorAll("tr.vehicle-detail-row").length === 1);
    assert.equal(await version(rows.first()).innerText(), "");
    await rows.first().locator("[data-model-cell]").click();
    assert.ok((await drawer.locator(".vehicle-detail-fields").innerText()).includes(target));
    assert.match(await drawer.innerText(), /单位为毫米/);
    assert.match(await drawer.locator(".vehicle-detail-fields").innerText(), /Giulia 1300 \(105\)/);
    await drawer.locator("[data-detail-close]").click();
    await go("size-match.html?view=compressed");
    await page.locator('[data-sidebar-source="EU"]').click();
    await page.locator(".global-search-input").fill("Bedford");
    await ready();
    const bedfordRows = rows.filter({has:page.locator("[data-model-cell]").filter({hasText:/^Blitz\b/})});
    await bedfordRows.first().waitFor();
    const blitz = await bedfordRows.all();
    const wheelbases = await Promise.all(blitz.map(row => version(row).innerText()));
    assert.ok(wheelbases.includes("短轴") && wheelbases.includes("长轴"), JSON.stringify(wheelbases));
    await page.getByRole("link",{name:"代际视图"}).click();
    await page.locator("tbody .toggle").first().waitFor();
    await page.locator("#query").fill("Bedford Blitz Bedford CF");
    const detail = page.locator("tr.child");
    await detail.first().waitFor();
    const configs = await detail.allTextContents();
    assert.ok(configs.some(t=>t.includes("短轴") && t.includes("2L+")));
    assert.ok(configs.some(t=>t.includes("长轴") && t.includes("5L")));
    assert.equal(await page.locator('td[title="高顶厢式"]').first().innerText(), "高顶厢式");
    await page.locator("#query").fill("");
    await page.locator("#scope").selectOption("2");
    assert.ok(await page.getByText("优先待核",{exact:true}).count() > 0);
    checks.euGeneration = true;
    checks.euVersions = {compressed:true, expanded:true, full:true, rawSearch:true, sizeConflict:true, wheelbase:true};

    await go("size-match.html");
    await ready();
    const measure = await page.locator(".measure-value").first().evaluate(td => {
      const s = getComputedStyle(td); return [s.fontWeight,s.borderTopWidth,s.borderLeftWidth];
    });
    assert.equal(measure[0],"700");
    assert.deepEqual(measure.slice(1), await rows.first().locator(".shape-cell").evaluate(el => [getComputedStyle(el).borderTopWidth,getComputedStyle(el).borderLeftWidth]));
    assert.equal(await rows.count(),50);
    const pageSize = page.locator("[data-result-limit]").first();
    assert.deepEqual(await pageSize.locator("option").allTextContents(),["50","100","200","500"]);
    await pageSize.selectOption("100");
    assert.equal(await rows.count(),100);
    await pageSize.selectOption("50");
    await page.locator("[data-evolution-select]").first().check();
    const actions = page.locator(".selection-actions");
    assert.equal(await actions.evaluate(el=>getComputedStyle(el).position),"fixed");
    await page.evaluate(()=>window.scrollBy(0,900));
    assert.ok(await actions.evaluate(el=>Math.abs(innerHeight-el.getBoundingClientRect().bottom)<=10));
    await page.locator("[data-evolution-clear]").click();
    await page.locator("[data-research]").selectOption("classic");
    const visibleYears = await rows.evaluateAll(items => items.map(row => row.cells[document.querySelector('th[data-col-key="YEAR"]').cellIndex].textContent));
    assert.ok(visibleYears.length && visibleYears.every(year => Number(year.match(/\d{4}/)[0]) < 1990));
    const download = page.waitForEvent("download");
    await page.locator("[data-size-match-csv]").click();
    const csv = await download;
    assert.match(csv.suggestedFilename(), /经典车/);
    const csvText = fs.readFileSync(await csv.path(),"utf8").trim();
    const total = Number((await page.locator(".search-summary").innerText()).match(/([\d,]+) 条记录/)[1].replaceAll(",",""));
    assert.equal(csvText.split("\r\n").length,total+1);
    checks.researchExportRows = total;
    await page.locator("[data-research]").selectOption("demand");
    const metrics = await rows.locator(".sales-total-cell").allTextContents();
    assert.ok(metrics.length && metrics.every(text => !text.startsWith("0/")));
    await page.locator("[data-research]").selectOption("");
    for(const button of await page.locator("[data-sidebar-source]").all()){
      assert.ok(await button.evaluate(b=>b.lastElementChild.getBoundingClientRect().right <= b.getBoundingClientRect().right-4));
    }
    await page.getByRole("button",{name:"批量分析",exact:true}).click();
    await page.locator("[data-paste]").fill("audi a5");
    const action = key => page.locator(`[data-action="${key}"]`);
    await action("preview").click();
    await action("confirm-report").click();
    const structures = page.locator("[data-report-body-type]");
    await structures.waitFor();
    const bodies = await structures.locator("option").allTextContents();
    assert.ok(bodies.length >= 3, JSON.stringify(bodies));
    await structures.selectOption({label:bodies[1]});
    checks.audiBodyFilter = bodies;
    await page.locator(".bf-more summary").click();
    await action("import").click();
    await page.locator("[data-paste]").fill("| Buick Roadmaster 1950-1953/1955-1957/1992-1996 |\n| --- |\n| Buick Roadmaster 1954/1958 |");
    await action("preview").click();
    const confirm = page.locator(".bf-table tbody tr");
    await action("confirm-report").waitFor();
    assert.deepEqual(await confirm.locator("td:last-child").allTextContents(), ["19","6"]);
    await action("confirm-report").click();
    await structures.selectOption("Sedan");
    await page.locator("[data-report-size]").selectOption("4XL-0");
    await action("apply-table").click();
    await ready();
    await rows.first().waitFor();
    const applied = await rows.allTextContents();
    assert.equal(applied.length,2);
    for (const year of ["1954","1958"]) assert.ok(applied.some(text=>text.includes("RoadmasterSedan") && text.includes(year)));
    await page.locator("[data-clear-batch]").click();
    checks.batchTable = applied.length;
    for (const [store, route] of [["US","size-ref.html"],["TM","store-groups.html"],["EU","size-ref.html"],["RU","size-ref.html"]]) {
      await go("size-ref.html?store=" + store);
      const kind = store === "TM" ? ".ref-shipment" : ".ref-rule";
      await page.locator(kind).first().waitFor();
      assert.equal(new URL(page.url()).pathname.split("/").pop(), route);
      assert.equal(await page.locator(store === "TM" ? ".ref-rule" : ".ref-shipment").count(), 0);
      assert.equal(await page.locator(".ref-scope").count(), 4);
      checks["reference-" + store] = await page.locator(kind).count();
      if (store === "TM") await shot("US-TM尺码参考");
    }
    await go("size-ref.html#TM");
    await page.waitForURL("**/store-groups.html?store=TM");
    await go("size-chart.html?store=US");
    const charts = await page.evaluate(() => window.SIZE_CHART_VIEWER.directories);
    for (const {name,files} of charts) {
      assert.ok(["US","EU","TM","RU"].includes(name.split("/")[0]));
      checks[name] = files.length;
    }
    await page.frameLocator("iframe").first().locator("main").waitFor();
    await shot("US全量尺码图");
    await page.locator("[data-chart-store]").selectOption("TM");
    assert.equal(await page.locator("iframe").count(), 5);
    const tm = page.frameLocator("iframe").first();
    const adx = tm.locator("tr").filter({has:tm.getByText("ADX", {exact:true})});
    await adx.waitFor();
    assert.deepEqual(await adx.locator("td").allInnerTexts(), ["ADX","2025-2026","","S2"]);
    const integra = tm.locator("tr").filter({has:tm.getByText("Integra", {exact:true})});
    assert.ok((await integra.allInnerTexts()).some(row => row.includes("Coupe")));
    await page.locator("[data-chart-market]").selectOption("RU");
    assert.equal(await page.locator("[data-chart-store]").inputValue(), "RU");
    for (const dir of charts.filter(c => !c.name.startsWith("TM/"))) {
      for (const file of dir.files) {
        await go("data/source/html/" + dir.name + "/" + file);
        const valid = await page.evaluate(async () => {
          await document.fonts.ready;
          const main = document.querySelector("main");
          const bottom = main.getBoundingClientRect().bottom + 1;
          return [...main.querySelectorAll("article")].every(a => a.getBoundingClientRect().bottom <= bottom)
              && [...main.querySelectorAll("td")].every(cell => cell.scrollWidth <= cell.clientWidth + 1);
        });
        assert.ok(valid, dir.name + "/" + file + " exceeds its page or cell bounds");
      }
    }
    await page.setViewportSize({width:390,height:844});
    for (const pageName of ["size-match.html","size-ref.html","size-chart.html?store=RU"]) {
      await go(pageName);
      if (pageName.startsWith("size-match")) await ready();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), pageName + " overflows on mobile");
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(checks));
  } finally {
    await browser.close();
  }
}
const [, , url, output] = process.argv;
if (output) fs.mkdirSync(output, {recursive:true});
verify(url, output).catch(error => { console.error(error); process.exitCode = 1; });

