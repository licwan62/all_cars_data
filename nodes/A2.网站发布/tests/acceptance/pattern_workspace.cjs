const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(new URL("custom-analysis.html", process.argv[2]).href);
    const el = selector => page.locator(selector);
    const click = selector => el(selector).click();
    await click(".ui-switch");
    await el("#site-directory a[aria-current]").waitFor();
    await page.keyboard.press("Escape");
    const options = () => click("#optionsButton");
    await options();
    await click('#patternMenu [data-ui-mode="dark"]');
    assert.equal(await el("html").getAttribute("data-site-theme"),"dark");
    await page.keyboard.press("/");
    assert.ok(await el("#pattern-search").evaluate(e=>e===document.activeElement));
    await el("#pattern-search").fill("Bronco");
    assert.equal(await el(".pattern-choice").count(),2);
    await el(".pattern-choice").last().press("Enter");
    await click(".pattern-source summary");
    assert.match(await el("#pattern-parameters").innerText(), /PAT-002/);
    await options();
    await click("#pattern-enlarge");
    await click("#pattern-zoom-in");
    assert.equal(await el("#pattern-zoom-value").innerText(),"125%");
    await page.mouse.click(2,2);
    assert.equal(await el("#pattern-dialog").isVisible(),false);
    await options();
    await click("#pattern-enlarge");
    await page.keyboard.press("Escape");
    assert.ok(await el("#optionsButton").evaluate(e=>e===document.activeElement));
    await click("#pattern-pdf-tab");
    await el("#pattern-viewport iframe").waitFor();
    await click("#pattern-full-tab");
    async function download(selector) {
      await options();
      const [file] = await Promise.all([page.waitForEvent("download"),click(selector)]);
      return fs.readFileSync(await file.path());
    }
    assert.equal((await download("#pattern-download")).subarray(0,4).toString(),"%PDF");
    async function batch(count) {
      const [file]=await Promise.all([page.waitForEvent("download",{timeout:20000}),click("#pdfBatch")]);
      const verify = `import zipfile,sys
with zipfile.ZipFile(sys.argv[1]) as z:
 assert len(set(z.namelist()))==len(z.infolist())==int(sys.argv[2])
 assert z.testzip() is None
 assert all(z.read(n).startswith(b'%PDF-') for n in z.namelist())
 if len(z.infolist())==2: assert all(n.startswith(('PAT-001_', 'PAT-002_')) for n in z.namelist())`;
      require("node:child_process").execFileSync("python",["-c",verify,await file.path(),String(count)]);
    }
    await batch(2);
    assert.equal(JSON.parse(await download("#pattern-json-export")).pattern_count,2);
    assert.match((await download("#pattern-export")).toString(),/Bronco/);
    await click("#pattern-reset");
    await batch(await el(".pattern-choice").count());
    await click("#sizesTab");
    await el("#sizeRows .size-row").first().waitFor();
    assert.ok(await el("#pdfBatch").isEnabled());
    await click("#drawingsTab");
    await options();
    await click("#pattern-gallery-toggle");
    const first = await el(".pattern-card").count();
    await el(".pattern-card").last().scrollIntoViewIfNeeded();
    await page.waitForFunction(n=>document.querySelectorAll(".pattern-card").length>n,first);
    await click("#pattern-gallery-close");
    for (const width of [1280,1024,768,390,320]) {
      await page.setViewportSize({width,height:844});
      for (const mode of ["reports","patterns"]) {
        await options();
        await click('.modes a[href="#'+mode+'"]');
        await el("#"+mode).waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width)+mode);
      }
    }
    await options();
    await click('.modes a[href="#reports"]');
    await el("#lookup").fill("Mustang");
    await el("#document table").first().waitFor({state:"attached"});
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({reports:true, exports:["CSV","JSON","PDF","ZIP"], gallery:true, dark:true, mobile:true}));
  } finally { await browser.close(); }
})();
