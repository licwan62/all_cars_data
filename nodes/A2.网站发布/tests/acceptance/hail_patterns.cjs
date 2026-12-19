const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { chromium } = require("playwright");

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = new URL("custom-analysis.html?project=hail", process.argv[2]);
    await page.goto(url.href);
    const project = page.getByRole("button", { name: "防冰雹通用", exact: true });
    assert.equal(await project.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".pattern-group-label").innerText(), "防冰雹通用 (17)");
    const choices = page.locator(".pattern-choice");
    assert.equal(await choices.count(), 17);
    const records = await page.evaluate(() => JSON.parse(document.querySelector("#pattern-board-data").textContent));
    const patterns = records.filter(record => record.project === "hail");
    assert.equal(patterns.length, 17);
    for (const code of ["3XXL-520","3XXL-550","YM"]) assert.ok(patterns.some(r=>r.id==="HAIL-"+code));
    for (const record of patterns) {
      assert.equal(record.fitment.fitment_status, "暂定");
      const pdf = await page.request.get(new URL(record.pdf, url).href);
      assert.equal(pdf.status(), 200);
      assert.match(pdf.headers()["content-type"], /^application\/pdf/);
      assert.equal(sha256(await pdf.body()), record.fitment.pdf_sha256, record.pdf_file);
      const image = await page.request.get(new URL(record.thumbnail, url).href);
      assert.equal(image.status(), 200);
    }

    await page.locator("#pattern-search").fill("PKXXL-680");
    assert.equal(await choices.count(), 1);
    await choices.press("Enter");
    const panel = page.locator("#currentLabel");
    await panel.getByText("暂定", { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector("#pattern-viewport img")?.naturalWidth > 0);
    const selected = patterns.find(record => record.id === "HAIL-PKXXL-680");
    await page.locator("#pattern-pdf-tab").click();
    assert.equal(await page.locator("#pattern-viewport iframe").getAttribute("src"), selected.pdf);
    await page.locator("#optionsButton").click();
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.locator("#pattern-download").click(),
    ]);
    assert.equal(download.suggestedFilename(), selected.pdf_file);
    assert.equal(sha256(await readFile(await download.path())), selected.fitment.pdf_sha256);

    await page.setViewportSize({ width: 320, height: 780 });
    await page.locator("#openDirectory").click();
    await page.locator("#pattern-reset").click();
    assert.equal(await choices.count(), records.length);
    await project.press("Enter");
    assert.equal(await choices.count(), 17);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.keyboard.press("Escape");
    await page.locator("#optionsButton").click();
    await page.locator("#pattern-gallery-toggle").click();
    assert.equal(await page.locator(".pattern-card .pattern-warning").count(), 8);
    await page.locator(".pattern-card").last().scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelectorAll(".pattern-card .pattern-warning").length>=16);
    await page.locator(".pattern-card").last().scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelectorAll(".pattern-card .pattern-warning").length===17);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ pdfs: patterns.length, provisional: true, download: true, mobile: true }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
