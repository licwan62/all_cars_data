const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(new URL("model-dashboard.html?source=US&kind=nonpick&make=Toyota&model=Camry", process.argv[2]).href);
    await page.waitForURL(/size-match\.html\?.*analysis=dashboard/);
    await page.frameLocator(".analysis-drawer iframe").locator(".dashboard-kpis article").first().waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".analysis-drawer").waitFor({state:"hidden"});
    const items = await page.evaluate(() => window.SiteUI.groups.flatMap(([, entries]) => entries));
    assert.ok(!items.some(([, name, path]) => name === "车型看板" || path.endsWith("/model-dashboard.html")));
    for (const term of ["车型看板", "dashboard"]) {
      const matches = items.filter(item => item.join(" ").toLowerCase().includes(term));
      assert.deepEqual(matches.map(item => item[2]), ["/car/size-match.html"]);
    }
    const patterns = items.filter(([, name]) => name === "定制&通用版型");
    assert.deepEqual(patterns.map(item => item[2]), ["/car/custom-analysis.html"]);
    await page.goto(new URL(patterns[0][2], process.argv[2]).href);
    const counts = {};
    for (const [scope, width] of [["all", 1440], ["custom", 1440], ["general", 390]]) {
      await page.setViewportSize({width, height: 844});
      if(width <= 760)await page.locator("#openDirectory").click();
      await page.locator(`[data-pattern-scope="${scope}"]`).click();
      counts[scope] = parseInt(await page.locator("#pattern-count").innerText(), 10);
      assert.ok(counts[scope] > 0);
      await page.waitForFunction(() => document.querySelector("#pattern-board img")?.naturalWidth > 0);
    }
    assert.equal(counts.custom + counts.general, counts.all);
    console.log(JSON.stringify({ dashboard: "size-match", legacyLink: true, patterns: counts }));
  } finally {
    await browser.close();
  }
})();
