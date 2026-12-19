from pathlib import Path
import os,sys,csv,json,re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
import polars as pl
import requests
from bs4 import BeautifulSoup
out=Path(__file__).resolve().parent
project=out.parents[1]
root=project.parents[1]
sys.path.insert(0,str(project/'work'))
from market_names import identity,norm,W
def rows(path):
 d=json.loads(path.read_bytes());return [dict(zip(d['columns'],r)) for r in d['rows']]
old=rows(root/'nodes/A0.尺码计算/artifacts/2026-12-10_05_json-node/output/RU/全量/全量表-20261210_05.json')
cars={r['DIMENSION-ID']:r for r in old}
pairs=defaultdict(list)
with (out.parent/'毫米修复结果/年份交叠独立核对.csv').open(encoding='utf-8-sig') as f:
 for r in csv.DictReader(f):
  if r['修复后可能异码']=='1':pairs[(r['尺寸IDA'],r['尺寸IDB'])].append(r)
def weight(pair):return sum(int(cars[k]['尺寸组销量']) for k in pair)
ranked=sorted(pairs,key=lambda k:(-weight(k),k))
assert len(ranked)==1167
arc=pl.read_parquet(Path(os.environ['TEMP'])/'ru-ozon-proof-20261210/evidence.parquet').to_dicts()
slugs=defaultdict(set)
for r in arc:
 parts=urlsplit(r['url']).path.strip('/').split('/')
 if len(parts)>=4 and r['city']:slugs[norm(r['name'])].add('/'.join(parts[-3:-1]))
def ident(r):return identity(r['MAKE'],r['MODEL'])
def key(r):
 found=slugs[ident(r)]
 if len(found)==1:return next(iter(found))
 return ''
def fetch(slug):
 url='https://www.drom.ru/catalog/'+slug+'/russia/'
 try:
  resp=requests.get(url,timeout=15);resp.raise_for_status()
  soup=BeautifulSoup(resp.content,'html.parser');items=[]
  for a in soup.select('[data-ga-stats-name="generations_outlet_item"] a[href]'):
   text=' '.join(a.stripped_strings)
   if 'Россия' not in text:continue
   section=a.parent.parent
   desc=section.find_previous_sibling('span')
   title=section.find_previous_sibling('h3')
   if desc and title:items.append([title.get_text(' ',strip=True),desc.get_text(' ',strip=True),text,a['href']])
  return slug,items
 except requests.RequestException:return slug,[]
if __name__=='__main__':
 ordered=list(dict.fromkeys(key(cars[i]) for pair in ranked for i in pair if key(cars[i])))
 with ThreadPoolExecutor(max_workers=6) as pool:catalog=dict(pool.map(fetch,ordered))
 (out/'俄区分代目录.json').write_text(json.dumps(catalog,ensure_ascii=False),encoding='utf8')
 print(len(ordered),sum(bool(v) for v in catalog.values()))
