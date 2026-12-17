const assert = require("node:assert/strict");
const {chromium} = require("playwright");

async function verify(base) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport:{width:1440,height:960}});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(12000);
    const cells = "tr.vehicle-detail-row:not(.source-detail-row) [data-model-cell]";
    async function open(q, view="full", selector=cells) {
      const url = new URL("size-match.html",base);
      url.search = new URLSearchParams({q,view});
      await page.goto(url.href);
      await page.locator('.search-summary[data-status="ready"][data-view-mode="'+view+'"]').waitFor({state:'attached'});
      await page.locator(selector).first().waitFor();
      return page.locator(selector).allTextContents();
    }
    const results = {};
    for (const view of ["compressed","full"]) {
      const names = await open("C10", view);
      assert.deepEqual([...new Set(names)],["C10 (C/K)"]);
      results[view] = parseInt(await page.locator(".search-summary").getAttribute("data-count"), 10);
      if (view === "full") assert.equal(results[view], 66);
      assert.deepEqual([...new Set(await open("K10", view))], ["K10 (C/K)"]);
      const family = await open("C/K", view);
      assert.ok(family.includes("C10 (C/K)"), JSON.stringify(family));
      if (view === "full") assert.equal(parseInt(await page.locator(".search-summary").getAttribute("data-count"), 10), 575);
      assert.ok(family.every(name => /^[CKRV][0-9]+ \(C\/K\)$/.test(name)));
    }
    await open("Chevrolet C10 1972");
    const c10 = page.locator('tr.vehicle-detail-row').filter({has:page.locator('.fitment-reference-point[data-length-mm="5477"]')}).first();
    await c10.waitFor();
    await c10.locator('.fit-length-line .reference-length[data-length-mm="5477"]').waitFor();
    assert.ok(await c10.locator('.fitment-actual-point[data-length-mm="5277"]').count());
    assert.match(await c10.textContent(),/PK-M/);
    await c10.locator("[data-model-cell]").click();
    await page.locator("#vehicle-detail-title").filter({hasText:"C10 (C/K)"}).waitFor();
    await page.keyboard.press("Escape");
    for (const [year, anchor, count] of [[1960,1961,2], [1966,1961,2], [1967,1972,4], [1973,1977,2], [1986,1977,2]]) {
      const hits = await open("Chevrolet C10 " + year);
      assert.equal(hits.length, count, String(year));
      if (year === 1960 || year === 1966) {
        const long = page.locator('tr.vehicle-detail-row:has(.fitment-reference-point[data-length-mm="5434"])').first();
        await long.locator('.fit-length-line .reference-length[data-length-mm="5434"]').waitFor();
        assert.ok(await long.locator('.fitment-actual-point[data-length-mm="5234"]').count());
        assert.match(await long.textContent(), /PK-M/);
        const short = page.locator('.fitment-unavailable[data-record-hint*="方头参考长"]').first();
        assert.match(await short.getAttribute("data-record-hint"), /4942|494\.2/);
        await short.click();
        await page.locator('[data-detail-panel="fitment"] .detail-empty').filter({hasText:"方头参考长"}).first().waitFor();
        await page.keyboard.press("Escape");
      }
      if (year === 1973) {
        const long = page.locator('tr.vehicle-detail-row:has(.fitment-reference-point[data-length-mm="5570"])').first();
        await long.locator('.fit-length-line .reference-length[data-length-mm="5570"]').waitFor();
        assert.ok(await long.locator('.fitment-actual-point[data-length-mm="5370"]').count());
        assert.match(await long.textContent(), /PK-M/);
      }
      await page.locator(cells).first().click();
      await page.locator(".vehicle-detail-fields").filter({hasText:anchor + " · 同代继承"}).first().waitFor();
      await page.keyboard.press("Escape");
    }
    await open("F100 1972");
    const f100 = page.locator('tr.vehicle-detail-row').filter({has:page.locator('.fitment-reference-point[data-length-mm="5338"]')}).first();
    await f100.waitFor();
    await f100.locator('.fit-length-line .reference-length[data-length-mm="5338"]').waitFor();
    assert.ok(await f100.locator('.fitment-actual-point[data-length-mm="5138"]').count());
    assert.match(await f100.textContent(),/PK-M/);
    await page.setViewportSize({width:390,height:844});
    assert.deepEqual(await open("C10","full",".model-identity .model-name"),["C10 (C/K)"]);
    const mobileFamily = await open("C/K","full",".model-identity .model-name");
    assert.ok(mobileFamily.includes("C10 (C/K)") && mobileFamily.includes("K10 (C/K)"));
    assert.deepEqual(errors,[]);
    return {...results, family:true, mobile:true, C10:5477, F100:5338};
  } finally {
    await browser.close();
  }
}
verify(process.argv[2]).then(value => console.log(JSON.stringify(value))).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
