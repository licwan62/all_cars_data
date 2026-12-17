const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright");

async function verify(base) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    const results = {};
    for (const name of ["US", "TM", "EU", "RU"]) {
      await page.goto(new URL("size-match.html?view=full", base).href);
      const button = page.locator("[data-size-match-csv]:enabled");
      await button.waitFor();
      if (name === "TM") {
        await page.locator("[data-lazy-source]").selectOption("TM", {force:true});
      } else if (name !== "US") {
        await page.locator('[data-sidebar-source="'+name+'"]').dispatchEvent("click");
      }
      for (const mode of ["full", "compressed"]) {
        if (mode === "compressed") {
          await page.locator('[data-table-mode="compressed"]').dispatchEvent("click");
        }
        await button.waitFor();
        const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
        const prefix = "size-match-data-"+name+"-";
        const file = prefix+(mode === "full" ? "full-download" : mode)+".csv";
        if (mode === "full") {
          const service = await page.request.get(new URL(prefix+"full.csv", download.url()).href);
          assert.ok(service.ok());
          const header = (await service.text()).replace(/^\uFEFF/, "").split("\r\n", 1)[0].split(",");
          for (const key of ["DIMENSION-ID","MAKE","MODEL","YEAR","TYPE","CAB","BED","自动尺码","规则ID",
                             ...(name === "TM" ? ["匹配尺码"] : [])]) assert.ok(header.includes(key), name+" "+key);
        }
        assert.equal(new URL(download.url()).pathname.split("/").pop(), file);
        const data = fs.readFileSync(await download.path());
        const text = data.toString("utf8");
        assert.equal(text.charCodeAt(0), 0xfeff);
        const columns = text.slice(1).split("\r\n", 1)[0].split(",");
        const expected = ["MAKE","MODEL","版本","TYPE","SHAPE","YEAR"];
        if (name !== "EU") expected.push("CAB");
        if (["US","TM"].includes(name)) expected.push("BED");
        expected.push("销量合计");
        if (["US","TM"].includes(name)) expected.push("市场潜力");
        expected.push("L-MM","W-MM","H-MM","SIZE");
        assert.deepEqual(columns, expected);
        assert.deepEqual(data, await (await page.request.get(download.url())).body());
        results[file] = data.length;
      }
    }
    return results;
  } finally {
    await browser.close();
  }
}
verify(process.argv[2]).then(data => console.log(JSON.stringify(data))).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
