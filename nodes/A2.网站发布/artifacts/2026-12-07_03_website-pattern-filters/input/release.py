import functools
import hashlib
import http.server
import json
import re
import sys
import threading
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from playwright.sync_api import expect, sync_playwright

WORK = Path(__file__).resolve().parent
ROOT = WORK.parents[2]
PROJECT = ROOT / 'nodes/A2.网站发布'
BASELINE = PROJECT / 'artifacts/2026-12-07_02_website-patterns/extra/website.zip'
sys.path.insert(0, str(PROJECT / 'src'))
from run import RunBatch, sha256, site_file_list, source_hashes
from tools.ecs_site_install import read_release, same_files
from tools.validate_publish_site import validate_publish_site


def replace_once(page, old, new):
    pattern = re.compile(r'\r?\n'.join(re.escape(line) for line in old.split('\n')))
    updated, count = pattern.subn(lambda match: new.replace('\n', '\r\n') if '\r\n' in match[0] else new, page)
    if count != 1:
        raise ValueError(f'Expected exactly one occurrence of {old!r}')
    return updated


def update(page):
    changes = [
        ('class="action active" id="pattern-side-tab" aria-pressed="true">侧片图</button><button class="action" id="pattern-full-tab" aria-pressed="false"',
         'class="action active" id="pattern-full-tab" aria-pressed="true"'),
        ('<div class="pattern-tools"><input', '''<div class="pattern-tools">
<div class="pattern-scopes" role="group" aria-label="版型类型">
  <button class="action" type="button" data-pattern-scope="all" aria-pressed="true">全部</button>
  <button class="action" type="button" data-pattern-scope="general" aria-pressed="false">通用</button>
  <button class="action" type="button" data-pattern-scope="custom" aria-pressed="false">定制</button>
</div><input'''),
        ('aria-label="搜索定制版型"', 'aria-label="搜索版型"'),
        ('aria-label="按品牌或通用版型筛选"', 'aria-label="按品牌筛选版型"'),
        ("let visible=items,selectedId,view='side'", "let visible=items,selectedId,view='full'"),
        ("function image(r,kind='side'){\n  const ref=kind==='side'?r.side_image:r.thumbnail,img=node('img');",
         "function image(r){\n  const ref=r.thumbnail,img=node('img');"),
        ("img.alt=r.vehicle+' '+r.id+(kind==='side'?' 侧片图':' 完整版型图');", "img.alt=r.vehicle+' '+r.id+' 完整版型图';"),
        ("function preview(r,kind='side'){", "function preview(r,kind='full'){"),
        ('image(r,kind));', 'image(r));'),
        ('viewportImage=image(r,view);', 'viewportImage=image(r);'),
        ("pic.append(image(r,'full'),", 'pic.append(image(r),'),
        ('visible=items.filter(r=>(!make', 'visible=scopedItems.filter(r=>(!make'),
        ('''for(const make of [...new Set(items.map(r=>r.make))].sort()){const o=node('option',make);o.value=make;byId('pattern-make').append(o);}
byId('pattern-search').oninput=filter;byId('pattern-make').onchange=filter;byId('pattern-reset').onclick=()=>{byId('pattern-search').value='';byId('pattern-make').value='';filter();};''',
         '''const scopeButtons=[...document.querySelectorAll('[data-pattern-scope]')];
const brandSelect=byId('pattern-make');
const isGeneral=r=>r.fitment.year_status==='通用版型';
let scopedItems=items;
function applyScope(scope){
  scopedItems=scope==='all'?items:items.filter(r=>isGeneral(r)===(scope==='general'));
  for(const button of scopeButtons) button.setAttribute('aria-pressed',String(button.dataset.patternScope===scope));
  const brands=[...new Set(scopedItems.filter(r=>!isGeneral(r)).map(r=>r.make))].sort();
  brandSelect.replaceChildren(new Option('全部品牌',''),...brands.map(make=>new Option(make,make)));
  brandSelect.hidden=brands.length===0;
  filter();
}
for(const button of scopeButtons) button.onclick=()=>applyScope(button.dataset.patternScope);
byId('pattern-search').oninput=filter;
brandSelect.onchange=filter;
byId('pattern-reset').onclick=()=>{byId('pattern-search').value='';applyScope('all');};'''),
        ('new ResizeObserver(resizeImage).observe(viewport);\nfilter();',
         "new ResizeObserver(resizeImage).observe(viewport);\napplyScope('all');"),
        ('</head>', '''<style>
.pattern-scopes { display: inline-flex; flex-wrap: wrap; gap: 4px; }
#pattern-board .pattern-scopes [aria-pressed="true"] {
  color: #006b61;
  background: #e5f4f1;
  border-color: #78b7ad;
  font-weight: 600;
}
</style></head>'''),
    ]
    for old, new in changes:
        page = replace_once(page, old, new)
    if page.count("['side','full','pdf']") != 2:
        raise ValueError('Unexpected view configuration')
    return page.replace("['side','full','pdf']", "['full','pdf']")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def browser_check(site):
    handler = functools.partial(QuietHandler, directory=site.parent)
    with http.server.ThreadingHTTPServer(('127.0.0.1', 38176), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/car/custom-analysis.html#patterns'
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch()
                for viewport in (dict(width=1280, height=900), dict(width=390, height=844)):
                    page = browser.new_page(viewport=viewport)
                    errors = []
                    requests = []
                    page.on('pageerror', lambda error: errors.append(str(error)))
                    page.on('request', lambda request: requests.append(request.url))
                    response = page.goto(url)
                    assert hashlib.sha256(response.body()).hexdigest() == sha256(site / 'custom-analysis.html')
                    choices = page.locator('.pattern-choice')
                    img = page.locator('#pattern-viewport img')
                    expect(page.locator('#pattern-full-tab')).to_have_attribute('aria-pressed', 'true')
                    expect(page.locator('#pattern-side-tab')).to_have_count(0)
                    expect(choices).to_have_count(43)
                    expect(img).to_have_attribute('src', re.compile(r'PAT-001-full-'))
                    page.locator('[data-pattern-scope=general]').click()
                    expect(page.locator('[data-pattern-scope=general]')).to_have_attribute('aria-pressed', 'true')
                    expect(choices).to_have_count(12)
                    expect(choices.first).to_be_visible()
                    expect(page.locator('#pattern-make')).to_be_hidden()
                    expect(img).to_have_attribute('src', re.compile(r'GEN-3L-full-'))
                    page.locator('#pattern-search').fill('5XL')
                    expect(choices).to_have_count(1)
                    expect(img).to_have_attribute('src', re.compile(r'GEN-5XL-full-'))
                    with page.expect_download() as export:
                        page.locator('#pattern-json-export').click()
                    assert json.loads(export.value.path().read_bytes())['pattern_count'] == 1
                    with page.expect_download() as pdf:
                        page.locator('#pattern-parameters .pattern-actions button').last.click()
                    assert pdf.value.suggested_filename == '5XL_0928.pdf'
                    page.locator('#pattern-pdf-tab').click()
                    expect(page.locator('#pattern-viewport iframe')).to_have_attribute('src', re.compile(r'GEN-5XL-pdf-'))
                    page.locator('#pattern-full-tab').click()
                    expect(img).to_have_attribute('src', re.compile(r'GEN-5XL-full-'))
                    page.locator('#pattern-search').clear()
                    page.locator('[data-pattern-scope=custom]').click()
                    expect(choices).to_have_count(31)
                    expect(page.locator('#pattern-make')).to_be_visible()
                    page.locator('#pattern-make').select_option('Ford')
                    expect(page.locator('#pattern-directory-list')).to_contain_text('Ford')
                    expect(page.locator('.pattern-choice[data-id^="GEN-"]')).to_have_count(0)
                    page.locator('#pattern-reset').click()
                    expect(page.locator('[data-pattern-scope=all]')).to_have_attribute('aria-pressed', 'true')
                    expect(choices).to_have_count(43)
                    page.locator('.modes a[href="#reports"]').click()
                    expect(page.locator('#document')).to_be_visible()
                    assert not errors, errors
                    assert not any(re.search(r'/assets/custom-patterns/[^/]+-side-', request) for request in requests)
                    page.close()
                browser.close()
        finally:
            server.shutdown()
    return dict(desktop=True, mobile=True, default_full=True, side_requests=0, all=43, general=12, custom=31)


def main():
    manifest = WORK / 'release-manifest.json'
    original = read_release(manifest.read_bytes())
    site = WORK / 'car'
    with ZipFile(BASELINE) as archive:
        names = archive.namelist()
        if len(names) != len(original['files']) or set(names) != set(original['files']):
            raise ValueError('Baseline inventory differs from ECS')
        archive.extractall(site)
    if not same_files(site, original['files']):
        raise ValueError('Baseline hashes differ from ECS')
    page = site / 'custom-analysis.html'
    page.write_bytes(update(page.read_bytes().decode('utf-8')).encode('utf-8'))
    files = site_file_list(site)
    assert [f['path'] for f in files if f['sha256'] != original['files'][f['path']]] == [page.name]
    validation = validate_publish_site(site)
    checks = browser_check(site)
    print(json.dumps(checks), flush=True)
    data = json.loads((site / 'data/generated/size-match-data.json').read_bytes())
    with RunBatch.create(PROJECT / 'artifacts', 'website-pattern-filters', PROJECT / 'data') as batch:
        batch.input(manifest, 'ecs-release-manifest.json')
        batch.input(Path(__file__), 'release.py')
        path = batch.extra('website.zip', compress=False)
        with ZipFile(path, 'x', compression=ZIP_DEFLATED, compresslevel=4) as archive:
            for f in files:
                archive.write(site / f['path'], f['path'])
        candidate = dict(parent_manifest=sha256(manifest), origin=data['origin'], files=files,
                         archive=sha256(path), sources=source_hashes(), charts={'updated_page': page.name},
                         browser=checks, validation=validation)
        batch.output('网站界面候选.json').write_text(json.dumps(candidate, ensure_ascii=False), encoding='utf-8')
        batch.finish({'status': 'passed', 'basis': 'ecs-release', 'site_files': len(files)})
        print(batch.directory.resolve())


if __name__ == '__main__':
    main()
