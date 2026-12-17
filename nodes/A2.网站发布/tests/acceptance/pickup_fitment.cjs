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
      results[view] = names.length;
      const family = await open("C/K", view);
      assert.ok(family.includes("C10 (C/K)") && family.includes("K10 (C/K)"), JSON.stringify(family));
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
