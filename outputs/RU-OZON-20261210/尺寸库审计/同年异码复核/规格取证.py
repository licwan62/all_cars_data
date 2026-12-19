from 取证 import *
from lxml import html
from urllib.parse import unquote
raw=rows(root/'json/dimension-crawler/RU/auto_ru_dimensions_with_match_key.json')
mapping={r['来源ID'][3:]:r['DIMENSION-ID'] for r in rows(root/'json/dimension-library/来源映射_RU.json')}
aliases=defaultdict(set)
for r in raw:
 owner=mapping[r['match_key']]
 path=r['model_url'].strip('/').split('/')[-2:]
 if not key(cars[owner]) and re.fullmatch('[a-z0-9_/-]+','/'.join(path)):
  aliases[owner].add('/'.join(path))
def proposed(i):
 return key(cars[i]) or next(iter(aliases[i])) if len(aliases[i])<=1 else ''
def fetch_dim(slug):
 url='https://www.drom.ru/catalog/'+slug+'/specs/dimensions/'
 try:
  res=requests.get(url,timeout=15);res.raise_for_status()
  if urlsplit(res.url).path!=urlsplit(url).path:return slug,[]
  doc=html.fromstring(res.content,parser=html.HTMLParser(encoding=res.encoding if res.encoding and '8859' not in res.encoding else 'windows-1251'))
  data=[]
  for table in doc.xpath('//table[@id="table-cmp-params"]'):
   title=table.xpath('preceding::h3[1]');country=table.xpath('preceding::h2[1]')
   if not title or not country:continue
   head=' '.join(title[0].text_content().split());market=country[0].text_content().strip()
   period=table.xpath('../preceding-sibling::div[1]');period=period[0].text_content().strip() if period else ''
   for tr in table.xpath('.//tr[td]'):
    tds=[' '.join(td.text_content().split()) for td in tr.xpath('./td')]
    if len(tds)>=2 and re.fullmatch(r'\d{3,4}\s*[xх×]\s*\d{3,4}\s*[xх×]\s*\d{3,4}',tds[1]):
     data.append([market,head,period,tds[0],list(map(int,re.findall(r'\d+',tds[1])))])
  return slug,data
 except (requests.RequestException,ValueError):return slug,[]
if __name__=='__main__':
 paths=list(dict.fromkeys(s for p in ranked for i in p if (s:=proposed(i))))
 with ThreadPoolExecutor(max_workers=6) as pool:data=dict(pool.map(fetch_dim,paths))
 (out/'独立规格.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
 print(len(paths),sum(bool(v) for v in data.values()),sum(len(v) for v in data.values()))
