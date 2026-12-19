import sys,re,json,shutil,subprocess
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from playwright.sync_api import sync_playwright
w=Path(__file__).resolve().parent
repo=w.parents[2];project=repo/'nodes/A2.网站发布'
sys.path.insert(0,str(project/'src'))
from run import RunBatch,sha256,site_file_list,source_hashes
from tools.ecs_site_install import read_release,same_files
from tools.validate_publish_site import validate_publish_site
from tools.acceptance_size_match import serve
from layout_release import publish
manifest=w/'live-manifest.json'; original=read_release(manifest.read_bytes());site=w/'candidate/car'; site.mkdir(parents=True,exist_ok=True)
with ZipFile(project/'artifacts/2026-12-07_03_website-pattern-filters/extra/website.zip') as z:z.extractall(site)
assert same_files(site,original['files'])
def inventory(text):
 m=re.search(r'\bdirectories:\s*(?=\[)',text)
 dirs,n=json.JSONDecoder().raw_decode(text[m.end():])
 return dirs,m.end(),n
dirs,_,_=inventory((w/'car/size-chart.html').read_text('utf8'))
for item in dirs:
 folder=Path('data/source/html')/item['name']
 for f in (site/folder).glob('output_*.html'):
  if f.name not in item['files']:f.unlink()
 for f in item['files']:shutil.copyfile(w/'car'/folder/f,site/folder/f)
for page in site.glob('*.html'):
 txt=page.read_bytes().decode()
 if not re.search(r'\bdirectories:\s*(?=\[)',txt):continue
 old,start,n=inventory(txt); files={d['name']:d['files'] for d in dirs}
 for x in old:x['files']=files[x['name']]
 page.write_bytes((txt[:start]+json.dumps(old,ensure_ascii=False)+txt[start+n:]).encode())
validation=validate_publish_site(site)
server,url=serve(site.parent)
try:
 with sync_playwright() as pw,pw.chromium.launch(channel='chrome') as browser:
  p=browser.new_page();p.goto(url+'car/size-chart.html?store=US');p.locator('[data-chart-store]').select_option('TM')
  assert p.locator('iframe').count()==5
  f=p.frame_locator('iframe').first;adx=f.locator('tr').filter(has=f.get_by_text('ADX',exact=True));adx.wait_for()
  assert adx.locator('td').all_inner_texts()==['ADX','2025-2026','','S2']
  for d in dirs:
   for file in d['files']:
    response=p.goto(url+'car/data/source/html/'+d['name']+'/'+file)
    assert response.ok and p.locator('table tbody tr').count()
finally:server.shutdown()
files=site_file_list(site)
with RunBatch.create(project/'artifacts','website-size-charts',project/'data') as batch:
 batch.input(manifest,'ecs-release-manifest.json')
 batch.input(Path(__file__),'release.py')
 archive=batch.extra('website.zip',compress=False)
 with ZipFile(archive,'x',ZIP_DEFLATED,compresslevel=4) as z:
  for f in files:z.write(site/f['path'],f['path'])
 candidate=dict(parent_manifest=sha256(manifest),origin=json.loads((site/'data/generated/size-match-data.json').read_bytes())['origin'],files=files,archive=sha256(archive),sources=source_hashes(),charts={'directories':dirs},browser={'chart_pages':sum(len(d['files']) for d in dirs),'tm_adx':'S2'},validation=validation)
 batch.output('网站界面候选.json').write_text(json.dumps(candidate,ensure_ascii=False),'utf8')
 batch.finish({'status':'passed','basis':'ecs-release','site_files':len(files)})
 print('candidate',batch.directory,flush=True)
publish(batch.directory)
