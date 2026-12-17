const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function verify(base) {
  const browser = await chromium.launch();
  const checks = {};
  try {
    const page = await browser.newPage({viewport:{width:1440,height:960}});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    const go = path => page.goto(new URL(path, base).href);
    const input = page.locator(".global-search-input");
    let cells = "tr.vehicle-detail-row:not(.source-detail-row) [data-model-cell]";
    async function search(query, models) {
      await input.fill(query);
      await page.waitForFunction(({cells,models}) => {
        const names = new Set([...document.querySelectorAll(cells)].map(el => el.textContent.trim()));
        return names.size === models.length && models.every(m => names.has(m));
      }, {cells,models});
      checks[query] = await page.locator(cells).count();
    }
    await go("index.html");
    await page.locator('a[href="size-match.html"]:visible').first().click();
    await input.waitFor();
    await go("size-match.html?view=compressed");
    await page.waitForSelector('.search-summary[data-status="ready"][data-view-mode="compressed"]');
    await search("Audi S3", ["A3/S3", "A3/S3/RS3", "S3"]);
    await search("Audi S3 2020", ["A3/S3/RS3"]);
    assert.equal(checks["Audi S3 2020"], 1);
    await search("Audi RSQ8", ["Q8/RS Q8", "Q8/SQ8/RS Q8"]);
    await search("Audi RS 3", ["A3/S3/RS3"]);
    await search("Audi SQ5", ["Q5/SQ5", "SQ5"]);
    await search("Audi RS3", ["A3/S3/RS3"]);
    await search("Ford F-150", ["F-150"]);
    await go("size-match.html?view=full&q=Audi%20S3");
    await page.waitForSelector('.search-summary[data-status="ready"][data-view-mode="full"]');
    await search("Audi S 3", ["A3/S3", "A3/S3/RS3", "S3"]);
    await page.setViewportSize({width:390,height:844});
    await page.locator('.match-workspace[data-view="list"] .mw-search .global-search-input').waitFor();
    cells = ".model-identity .model-name";
    await search("RS 3", ["A3/S3/RS3"]);
    // The phone shell now enters the same global vehicle search through its bottom tab.
    await go("custom-analysis.html");
    await page.locator('.mw-tabs').getByRole('button',{name:'查车型'}).click();
    await page.waitForURL("**/size-match.html*");
    await input.fill("Audi RS");
    await page.locator("#global-search-options").getByText("Audi RS3", {exact:true}).first().waitFor();
    await search("Audi RS 3", ["A3/S3/RS3"]);
    await input.press("Enter");
    assert.equal(await input.inputValue(),"Audi RS 3");
    // Wide layouts still use the floating global search.
    await page.setViewportSize({width:1440,height:960});
    await go("custom-analysis.html");
    await page.locator('[data-island="search"]').click();
    const global = page.getByRole("combobox",{name:"全局搜索"});
    await global.fill("Audi RS");
    await page.locator("#ci-search-hits").getByText("Audi RS3", {exact:true}).waitFor();
    await global.fill("Audi RS 3");
    await global.press("Enter");
    await page.waitForURL("**/size-match.html?**");
    await page.waitForSelector('.search-summary[data-status="ready"]');
    cells = "tr.vehicle-detail-row:not(.source-detail-row) [data-model-cell]";
    assert.equal(await input.inputValue(), "Audi RS 3");
    assert.deepEqual([...new Set(await page.locator(cells).allTextContents())], ["A3/S3/RS3"]);
    assert.deepEqual(errors, []);
    return {...checks, mobile:true, navigation:true};
  } finally {
    await browser.close();
  }
}
verify(process.argv[2]).then(result => console.log(JSON.stringify(result))).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
