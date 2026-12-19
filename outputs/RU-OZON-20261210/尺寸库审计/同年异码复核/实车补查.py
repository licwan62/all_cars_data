from 取证 import *
from lxml import html
from urllib.parse import urlsplit
from threading import local
from collections import Counter
from functools import lru_cache
import argparse
import time
database={r['DIMENSION-ID']:r for r in rows(root/'json/size-calculation/RU/全量/全量表.json')}
roman='I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI'.split()
bodies={'Sedan':'sedan','Wagon':'wagon','SUV':'suv','Hatchback':'hatchback','Liftback':'liftback','Coupe':'coupe','MPV':'van','Van':'van','Pickup':'pickup','Convertible':'cabriolet','Roadster':'roadster'}
corrected_filters={'SUV','MPV'}
query_revision='body-and-stage-2'
def gen_stage(r):
 m=re.match(r'^([IVX]+)\b',r['代际']);g=roman.index(m[1])+1 if m and m[1] in roman else 0
 z=re.search(r'Рестайлинг(?: (\d+))?',r['代际']);return g,(int(z[1] or 1) if z else 0)
def normtext(x):return ' '.join(re.findall(r'[a-zа-я0-9]+',x.casefold().replace('ё','е')))
from market_names import body
sys.path.insert(0,str(root/'nodes/A1.压缩尺寸信息/src'))
from sizechart.non_pickup_validation import parse_year_list
def params(r):
 s=key(r);g,z=gen_stage(r)
 named=slugs.get(ident(r)+norm(r['版本']),set()) if r['版本'] else set()
 if len(named)==1:
  s=next(iter(named))
  if r['版本']=='Axio':g={10:1,11:2}.get(g,0)
  else:g=0
 return s,g,z
pool=defaultdict(list)
for i,r in database.items():
 s,g,z=params(r)
 if not s:continue
 a,b=map(int,r['YEAR'].split('-'))
 for y in range(a,b+1):pool[s,y,r['结构']].append(i)
thread=local()
def doc(url):
 if not hasattr(thread,'session'):thread.session=requests.Session()
 res=thread.session.get(url,timeout=9)
 if res.status_code in (429,403):return None
 res.raise_for_status()
 if urlsplit(res.url).netloc!='auto.drom.ru':return None
 return html.fromstring(res.content,parser=html.HTMLParser(encoding=res.encoding or 'windows-1251'))
def listing_body(car,record):
 public_body=record.get('Тип кузова','')
 if public_body:return body(public_body)
 metadata=car.xpath('//meta[@name="candy.config"]/@content')
 if metadata and json.loads(metadata[0]).get('cf',{}).get('b')==['6']:
  return 'MPV'
 return ''
def query(job):
 s,y,b,g,z=job
 suffix=(f'generation{g}/'+(f'restyling{z}/' if z else '')) if g else ''
 url=f'https://auto.drom.ru/{s}/{suffix}year-{y}/{bodies[b]}/'
 result=[]
 try:
  page=doc(url)
  if page is None:return job,result
  urls=list(dict.fromkeys(h for h in page.xpath('//a/@href') if re.fullmatch(r'https://auto\.drom\.ru/[\w-]+/'+re.escape(s)+r'/\d+\.html',h)))
  for h in urls[:2]:
   car=doc(h)
   if car is None:continue
   record={}
   for tr in car.xpath('//tr'):
    cells=[' '.join(x.text_content().split()) for x in tr.xpath('./td|./th')]
    if len(cells)==2:record[cells[0]]=cells[1]
   h1=' '.join(car.xpath('//h1//text()'))
   if 'под заказ' in car.text_content().lower().split('похожие объявления')[0][-8000:] or any(k in h1.lower() for k in ('под заказ','в пути','без документов')):continue
   if record.get('Год выпуска')!=str(y) or listing_body(car,record)!=b:continue
   stage=record.get('Поколение','');gm=re.search(r'(\d+) поколени',stage);rm=re.search(r'(\d+)(?:-й)?\s+рестайлинг',stage)
   gg=int(gm[1]) if gm else None;zz=int(rm[1]) if rm else int('рестайлинг' in stage)
   if g and (gg!=g or zz!=z):continue
   desc=' '.join(car.xpath('//meta[@name="description"]/@content')+car.xpath('//title/text()'))
   if not desc or re.search(r'под заказ|в пути|на заказ|не растамож|находится в (?:японии|китае|корее)',desc,re.I):continue
   trim=record.get('Комплектация','');families=[]
   for i in pool[s,y,b]:
    r=database[i];_,ig,iz=params(r)
    if ig and gg and (ig!=gg or iz!=zz):continue
    families.append(i)
   exact=[i for i in families if database[i]['版本'] and normtext(database[i]['版本']) in normtext(trim).split(' | ')]
   if exact:families=exact
   if len(families)!=1:continue
   i=families[0];r=database[i]
   if re.search(r'рынок|market|США|Кита|Япон',r['代际'],re.I):continue
   if r['版本'] and s==key(r) and i not in exact:continue
   result.append([i,y,h,' | '.join([h1,record.get('Тип кузова') or b,stage,trim,desc[:150]])])
   break
 except (requests.RequestException, ValueError):pass
 return job,result

def read_report(filename):
 with (out/filename).open(encoding='utf-8-sig',newline='') as file:
  return list(csv.DictReader(file))

def missing_vehicles(top50):
 pending=read_report('缺证待核.csv')
 if not top50:
  for row in pending:
   for side in 'AB':
    if not row[side+'依据链接']:
     yield row['来源'+side],int(row['车型年'])
  return

 by_pair_year={
  (frozenset((row['来源A'],row['来源B'])),int(row['车型年'])):row
  for row in pending
 }
 for overlap in read_report('各尺码前50车型_重叠年份核查.csv'):
  if not overlap['核查状态'].startswith('待核'):continue
  sources=frozenset((overlap['来源A'],overlap['来源B']))
  for year in sorted(set(parse_year_list(overlap['重叠年份'].replace('–','-')))):
   row=by_pair_year.get((sources,year))
   if row is None:
    yield from ((i,year) for i in sorted(sources))
    continue
   for side in 'AB':
    if not row[side+'依据链接']:
     yield row['来源'+side],year

if __name__=='__main__':
 parser=argparse.ArgumentParser(description='按未核年份表的销量顺序补查俄区实车')
 parser.add_argument('--limit',type=int,help='本轮最多查询多少个未缓存的对象')
 parser.add_argument('--top50',action='store_true',help='仅查询最新各尺码前 50 核查表中的待核交集')
 args=parser.parse_args()
 if args.limit is not None and args.limit<1:parser.error('--limit 需要正整数')
 jobs={}
 for i,y in missing_vehicles(args.top50):
  c=database[i];b=c['结构'];s,g,z=params(c)
  if s and b in bodies and i in pool[s,y,b]:
   jobs[s,y,b,g,z]=None
 cache=out/'实车补查.jsonl'
 existing=[json.loads(t) for t in cache.read_text(encoding='utf8').splitlines()] if cache.exists() else []
 saved={tuple(entry[0]) for entry in existing
        if entry[1] or entry[0][2] not in corrected_filters or len(entry)>2 and entry[2]==query_revision}
 remaining=[job for job in jobs if job not in saved]
 batch=remaining[:args.limit]
 print('queries',len(jobs),'uncached',len(remaining),'batch',len(batch),flush=True)
 with cache.open('a',encoding='utf8') as f, ThreadPoolExecutor(max_workers=8) as workers:
  for job,result in workers.map(query,batch):
   f.write(json.dumps([job,result,query_revision],ensure_ascii=False)+'\n');f.flush()
