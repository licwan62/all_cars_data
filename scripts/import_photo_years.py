"""Import frozen delivery metadata and photo ledgers into A2. No network or ledger edits."""
import argparse
import csv
import gzip
import hashlib
import json
import re
from collections import defaultdict,Counter
from pathlib import Path
from urllib.parse import unquote,urlsplit

ROOT=Path(__file__).resolve().parents[1]
NODE=next(n for n in json.loads((ROOT/'pipeline.json').read_bytes())['nodes'] if n['id']=='website-publish')
OUT=ROOT/NODE['path']/'data'/'图片年款'
YEAR=r'(?<!\d)(?:18|19|20)\d\d(?!\d)'


def dates(text):
    return list(dict.fromkeys(re.findall(YEAR+r'(?:-(?:18|19|20)\d\d)?',text)))


def years(text):
    return {y for x in dates(text) for y in range(int(x[:4]),int(x[-4:])+1)}


def slug(url):
    # Keep a public model/file label, never signed parameters, dates or search terms.
    u=urlsplit(url or '')
    path=unquote(u.path).strip('/')
    if re.search(r'(?:^|/)(?:search|images/search)(?:/|$)',path): return ''
    label=path.split('/')[-1]
    if re.match(r'^(?:g_\d{4}_\d+|belgium-\d{4}-vw-)',label):return ''
    if re.search(r'/\d{4}-year/(?:all|used|new)$',path): label=path.split('/')[-2]
    if re.search(r'\b(?:19|20)\d{2}[-_.]\d\d[-_.]\d\d',label):return ''
    if not re.search(r'[a-zA-Zа-яА-Я]',label):return ''
    return label[:250]


def clue(text,allowed):
    # Reject ranges, publication dates, multiple years and out-of-scope hints.
    if re.search(r'\d{4}\s*(?:[-–—/]|to)\s*\d{2}',text):return None
    if re.search(r'(?i)(?:^|[\W_])(?:jan|feb|mar|mär|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez)[a-zä]*[\W_]+(?:19|20)\d\d',text):return None
    if re.search(r'(?<!\d)\d\d[-_.]\d\d[-_.](?:19|20)\d\d',text):return None
    nums=set(map(int,re.findall(YEAR,text)))
    return next(iter(nums)) if len(nums)==1 and nums<=allowed else None


def collect(snapshot,repo):
    data=repo/'data'
    ledger={}
    for f in sorted((data/'美国/运行').glob('ledger*/*.json')):
        row=json.loads(f.read_bytes())
        if row.get('state')!='published':continue
        source=row.get('source',{})
        ledger[row['final']['sha256']]=(str(f.relative_to(repo).as_posix()),row.get('identity',{}).get('observation',''),
                                      slug(source.get('download_url')),slug(source.get('page')))
    indexes=(repo/'reports/ru-image-search').rglob('current-accepted-configuration-index*.json')
    ru=max(indexes,key=lambda f:f.stat().st_size)
    for row in json.loads(ru.read_bytes()):
        if row.get('passed'):
            ledger[row['final']['sha256']]=(ru.name,'','',slug(row.get('source_page')))
    pick={r['key']:r['title'] for r in json.loads((repo/'数据/皮卡工作表.json').read_bytes())['records']}
    specs=json.loads((repo/'数据/工作台/参考车型命名.json').read_bytes())['records']
    tasks,rows=[json.load(gzip.open(snapshot/f)) for f in ('tasks.gz','rows.gz')]
    catalog=json.loads((snapshot/'catalog.json').read_bytes())
    for task in catalog['tasks']:
        for picture in task['images']:
            source=picture.get('source','')
            if source.startswith(('https://','http://')):
                ledger.setdefault(picture['sha'],('catalog.json/'+task['id'],'','',slug(source)))
    photos=[(t['category'],p) for t in tasks for p in t['images']]
    photos.extend(('俄罗斯',p) for t in rows for p in t.get('studio_images',[]))
    by_sha=defaultdict(list)
    for category,p in photos:
        sha=p['sha']
        assert re.fullmatch('[a-f0-9]{64}',sha)
        dim=p['dimension']
        key=':'.join(dim.split(':')[:3])
        title=pick.get(key,'') if category=='皮卡' else ''
        scope='/'.join(dates(title)) if title else p['year']
        allowed=years(scope)
        if not allowed:raise ValueError(dim)
        spec=p.get('reference_year') or (specs.get(key,{}).get('year') if title else None)
        record,notes,image,page=ledger.get(sha,('','','',''))
        hints=[]
        def add(rank,val,basis,evidence):
            if val and int(val) in allowed:hints.append((rank,int(val),basis,evidence))
        if spec:add(1,spec,'规格参考',key)
        if category=='老车':
            add(2,clue(p['name'],allowed),'图片命名',p['name'])
            if '通用' in p['name']:
                for f in sorted((data/'老车'/key[:4]/'三分之四视图').rglob('来源与制作记录.md')):
                    m=re.search('year_or_appearance_range: (.*?);',f.read_text('utf8'))
                    if m:add(6,clue(m[1],allowed),'同款线索',str(f.relative_to(repo).as_posix())+' 历史清单 '+m[1])
        add(3,clue(notes,allowed),'身份备注',notes[:160])
        add(4,clue(image,allowed),'原图文件',image)
        add(5,clue(page,allowed),'来源页线索',page)
        # Physical reference checks against the two reviewed originals, never a model-wide rule.
        if sha=='b1ee98949b5f2f39c1360ed62fc49b96d3b7800c70ede0dbcc57e865e5d0b49d':
            add(0,2012,'外观代表','ZDX 改款前格栅，2010–2012 取末年')
        if sha=='a7abfb1c53ec301ba54328c336fce922c2b5f0c85c02d73880d6474826739fc1':
            add(0,2024,'样图核对','ZDX Type S，Acura 美国年款目录、2024 上市资料')
        by_sha[sha].append((category,p,title,scope,allowed,hints,record))
    for sha,items in sorted(by_sha.items()):
        common=set.intersection(*(x[4] for x in items))
        flags=[]
        if not common:
            flags.append('同图年段不交')
            common=set.union(*(x[4] for x in items))
        hints=sorted(h for item in items for h in item[5] if h[1] in common)
        if len({h[1] for h in hints})>1:flags.append('线索年份不同')
        if len(common)==1:
            year,basis,note=min(common),'单年记录' if len(items)==1 else '共同单年','交付范围'
        elif hints:
            _,year,basis,note=hints[0]
        else:
            year,basis,note=max(common),'年段代表','取适用年段末年'
            if len(common)>10:flags.append('长年段待核')
        if year>2026:flags.append('下一年款')
        for category,p,title,scope,allowed,_,record in items:
            yield [sha,category,p['model'],p['dimension'],p['year'],scope,year,basis,
                   '、'.join(flags),record,note,title]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot',type=Path)
    parser.add_argument('producer',type=Path)
    a=parser.parse_args()
    rows=list(collect(a.snapshot,a.producer))
    OUT.mkdir(parents=True,exist_ok=True)
    with (OUT/'图片年款.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow(['SHA256','类别','车型','配置','原年段','适用年段','图片年份','依据','待核','来源台账','依据摘要','皮卡工作表标题'])
        w.writerows(rows)
    for name in ('tasks.gz','rows.gz','catalog.json'):
        print(name,hashlib.sha256((a.snapshot/name).read_bytes()).hexdigest())
    unique={r[0]:r for r in rows}
    print(len(rows),len(unique),Counter(r[7] for r in unique.values()),Counter(r[8] for r in unique.values()))


if __name__=='__main__':
    main()

