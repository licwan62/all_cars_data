const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");
const { chromium } = require(require.resolve("playwright", {
  paths: [path.resolve(__dirname, "../../tests")]
}));

async function measure() {
  const { folder, files } = JSON.parse(fs.readFileSync(0, "utf8"));
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  try {
    const page = await browser.newPage();
    const metrics = [];
    for (const file of files) {
      await page.goto(pathToFileURL(path.join(folder, file)).href);
      const rows = await page.evaluate(async () => {
        await document.fonts.ready;
        const output = [];
        for (const block of document.querySelectorAll("article > section")) {
          const body = block.querySelector("tbody");
          const chrome = Math.ceil(body.getBoundingClientRect().top - block.getBoundingClientRect().top) + 9;
          for (const row of body.rows) row.style.removeProperty("--row-height");
          for (const row of body.rows) output.push([Math.ceil(row.getBoundingClientRect().height), chrome]);
        }
        return output;
      });
      metrics.push(...rows);
    }
    process.stdout.write(JSON.stringify(metrics));
  } finally {
    await browser.close();
  }
}
measure().catch(error => { console.error(error); process.exitCode = 1; });

