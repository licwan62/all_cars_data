// Isolated browser regression for shipment imports, using explicit fixture records.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require(process.env.SIZE_MATCH_PLAYWRIGHT || 'playwright');
const project = path.resolve(__dirname, '../..');

(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.SIZE_MATCH_CHROMIUM});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const config = require('../../data/batch-fitment.json');
    const aliases = require('../../data/vehicle-name-aliases.json');
    const origin = {a0_version:'fixture'};
    const shard = JSON.stringify({name:'US',make:'Toyota',kind:'nonpick',records:[{
      make:'Toyota',model:'Camry',year:'1992-2026',kind:'nonpick',cab:'',bed:'',
      values:{'DIMENSION-ID':'fixture-camry',SOURCE:'US',结构:'Sedan'}
    }]});
    const generated = {
      'batch-fitment':config,
      'vehicle-names':{...aliases,origin,vehicles:[{make:'Toyota',model:'Camry'}]},
      'size-match-data':{origin,sources:[{name:'US',group:'US',label:'US',make_groups:[{
        make:'Toyota',kind:'nonpick',records_path:'toyota.json',record_count:1,
        sha256:createHash('sha256').update(shard).digest('hex')
      }]}]},
      'size-rules':{source:{version:'fixture'},regions:{US:{rows:[{尺码:'3XL'}]}}},
      'store-groups':{source:{version:'fixture'},stores:{}}
    };
    await page.route('http://fixture/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/') return route.fulfill({contentType:'text/html',body:
        '<meta charset="utf-8"><button data-batch-fitment>批量分析</button>' +
        ['viewer-data.js','viewer-rules.js','batch-fitment-data.js','batch-fitment-report.js','batch-fitment.js']
          .map(name => `<script src="/assets/app/${name}"></script>`).join('')});
      if (pathname.startsWith('/assets/')) return route.fulfill({contentType:'text/javascript',body:
        await fs.readFile(path.join(project,'src/site_overrides',pathname))});
      const name = path.basename(pathname,'.json');
      return route.fulfill({contentType:'application/json',body:name === 'toyota' ? shard : JSON.stringify(generated[name])});
    });
    await page.goto('http://fixture/');
    await page.locator('[data-batch-fitment]').click();
    await page.locator('[data-paste]').waitFor({timeout:5000}).catch(async error => {
      throw new Error(`${error.message}\n${await page.locator('body').innerText()}\n${errors.join('\n')}`);
    });
    await page.locator('[data-paste]').fill('链接,SKU,车型,版本,结构,年份,尺码,定制版型,发货类型,发货数量,发货时间\n' +
      ['Toyota Camry','ToyotaCamry','丰田凯美瑞','佳美'].map(model => `普通车,,${model},,Sedan,1992-2026,3XL,,新发货,25,`).join('\n'));
    await page.locator('[data-action="preview"]').click();
    assert.equal(await page.locator('[data-map="车厂"]').inputValue(),'-1');
    await page.locator('[data-action="begin"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-confirm-row]').length === 4);
    const rows = await page.locator('.bf-table tbody tr').allTextContents();
    assert.equal(rows.length,4);
    for (const row of rows) assert.match(row,/ToyotaCamrySedan1992-20263XL\s*待确认/);
    await page.locator('[data-open-row]').first().click();
    assert.match(await page.locator('[data-row-detail]').textContent(),/Toyota Camry/);
    assert.deepEqual(errors,[]);
    console.log('PASS: shipment CSV without make column; combined, compact and Chinese aliases; original cells retained');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
