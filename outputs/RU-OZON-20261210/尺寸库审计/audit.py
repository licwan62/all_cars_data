"""Read-only audit of frozen RU candidates, source crosswalk and fitted sizes."""
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path
import csv
import hashlib
import json
import sys

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[2]
sys.path.insert(0, str(ROOT / 'lib'))
from cover_shape_names import CHINESE_NAMES
import yaml

versions = []
def table(node, name):
    directory = ROOT / 'json' / node
    manifest = json.loads((directory/'manifest.json').read_bytes())
    entry = next(e for e in manifest['deliverables'] if e['file'] == name)
    blob = (directory/name).read_bytes()
    assert hashlib.sha256(blob).hexdigest() == entry['sha256']
    versions.append([node,entry['versioned_file'],entry['sha256']])
    d = json.loads(blob)
    return [dict(zip(d['columns'], row, strict=True)) for row in d['rows']]

def write(name, fields, rows):
    with (OUT/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(fields.split('|'))
        w.writerows(rows)

def span(ys):
    if not ys: return ''
    y=sorted(set(ys))
    starts=[y[0]]+[b for a,b in zip(y,y[1:]) if b>a+1]
    ends=[a for a,b in zip(y,y[1:]) if b>a+1]+[y[-1]]
    return ' / '.join(str(a) if a==b else f'{a}–{b}' for a,b in zip(starts,ends))

raw=table('dimension-crawler','RU/auto_ru_dimensions_with_match_key.json')
mapping=table('dimension-library','来源映射_RU.json')
library=table('dimension-library','尺寸库_RU.json')
a0=table('size-calculation','RU/全量/全量表.json')
assert versions[-1][-1]=='48b4f2892fd262369b88486873322e4e7741dd4dfdb975b4e63783660756eca0'
keys={r['来源ID'].removeprefix('RU|'):r['DIMENSION-ID'] for r in mapping}
assert len(keys)==len(mapping)
by=defaultdict(list)
key_dims=defaultdict(set)
for r in raw:
    k=r['match_key']
    dims=tuple(int(r[x]) for x in ('length_mm','width_mm','height_mm'))
    by[keys[k]].append((k,dims,r))
    key_dims[k].add(dims)
assert set(keys)==set(key_dims)
ids={r['DIMENSION-ID'] for r in library}
assert set(by)==ids=={r['DIMENSION-ID'] for r in a0} and len(ids)==len(library)==len(a0)
cfg=ROOT/'nodes/A0.尺码计算/data'
ru=yaml.safe_load((cfg/'当前规则.yaml').read_text(encoding='utf8'))['RU']
policy=yaml.safe_load((cfg/'车形尺码排除.yaml').read_text(encoding='utf8'))
pools=defaultdict(list)
with (cfg/ru['规则']).open(encoding='utf-8-sig') as f:
    for r in csv.DictReader(f):
        l,w,h,margin=(int(r[x]) for x in ('长_mm','宽_mm','高_mm','余量长上限_mm'))
        code=r['亚马逊尺码']
        for blocked in [False,True]:
            if blocked and {code,r['发货尺码']}.intersection(policy['sizes']): continue
            pools[r['分类'],blocked].append((l*w*h,l,w,h,code,margin))
for v in pools.values(): v.sort()
def fit(r,d):
    key=r['分类'],CHINESE_NAMES.get(r['SHAPE'],r['SHAPE']) in policy['shapes']
    for _,l,w,h,code,margin in pools[key]:
        if 0<=l-d[0]<=margin and d[1]<=w and d[2]<=h: return code
    return '无可用尺码'

public={}
for size,codes in [('2M','2XL 2L'),('2L','2XXL'),('2XXL','5XL 5L 5M'),('3M','3M 3S 3S-0 3M-0'),('3XL','3XL 3L 3XL-0 4M 4S'),('3XXL','3XXL-550 3XXL-520 3XXL-550-0 3XXL-520-0 4L'),('XS','YS-380'),('L','YXL YM YL')]:
    public.update(dict.fromkeys(codes.split(),size))
def sale(x): return public.get(x,'范围外')
checks=json.loads((OUT.parent/'work/market-merged/data-check.json').read_bytes())
evidence=defaultdict(set)
pending=defaultdict(set)
for _,i,y,*_ in checks['evidence']: evidence[i].add(y)
for i,y,*_ in checks['pending']: pending[i].add(y)
def years(r):
    yrs=list(map(int,r['YEAR'].split('-')))
    assert yrs[0]<=yrs[-1]
    return set(range(yrs[0],yrs[-1]+1))
groups=defaultdict(list)
pairs=[]
cross=defaultdict(set)
for i,r in enumerate(a0):
    groups[r['MAKE'],r['MODEL'],r['结构'],r['CAB'],r['BED']].append(i)
for items in groups.values():
    for i,j in combinations(items,2):
        a,b=a0[i],a0[j]
        overlap=years(a)&years(b)
        if not overlap: continue
        diff=sale(a['自动尺码'])!=sale(b['自动尺码'])
        if diff: cross[i]|=overlap;cross[j]|=overlap
        pairs.append([a['DIMENSION-ID'],b['DIMENSION-ID'],span(overlap),a['代际'],b['代际'],a['版本'],b['版本'],a['自动尺码'],b['自动尺码'],int(diff),span(overlap&evidence[i]&evidence[j])])
write('重叠年份.csv','来源A|来源B|交叠年|代际A|代际B|版本A|版本B|自动码A|自动码B|在售选择有别|两行均有既有图组证据的年份',pairs)
summary=Counter()
rows=[]
details=[]
for i,r in enumerate(a0):
    ident=r['DIMENSION-ID']
    cur=tuple(int(r[x]) for x in ('L-MM','W-MM','H-MM'))
    old=r['自动尺码']
    assert fit(r,cur)==old,ident
    src=by[ident]
    tuples={d for _,d,_ in src}
    codes={d:fit(r,d) for d in tuples}
    ks={k for k,_,_ in src}
    synth=any(tuple(map(max,zip(*key_dims[k]))) not in key_dims[k] for k in ks)
    one=len(tuples)==1
    dimshift=one and cur not in tuples
    autos=set(codes.values())
    commercial={sale(v) for v in autos}
    impact=any(v!=sale(old) for v in commercial)
    err=any(d[1]>2500 or d[0]<1500 for d in tuples)
    ys=years(r)
    covered=sale(old)!='范围外'
    if covered: assert evidence[i]|pending[i]==ys and not evidence[i]&pending[i]
    flags={'组内多套尺寸':not one,'来源组逐轴最大值无原始组合':synth,'多来源键汇入':len(ks)>1,'单套尺寸换算漂移':dimshift,'单套换算影响自动码':one and old not in autos,'原始配置试算影响自动码':autos!={old},'原始配置试算影响在售选择':impact,'同结构交叠在售选择有别':bool(cross[i]),'极值筛选':err}
    for flag,on in flags.items():summary[flag]+=int(on)
    summary['在售原子年']+=len(ys) if covered else 0
    summary['有既有图组证据原子年']+=len(evidence[i])
    summary['图组未采用原子年']+=len(pending[i])
    labels=' / '.join(k for k,on in flags.items() if on)
    rows.append([ident,r['MAKE'],r['MODEL'],r['YEAR'],r['代际'],r['版本'],r['结构'],*cur,old,sale(old),r['尺寸组销量'],len(src),len(ks),len(tuples),' / '.join(sorted(autos)),' / '.join(sorted(commercial)),span(cross[i]),span(evidence[i]),span(pending[i]),labels])
    for k,d,s in src:
        details.append([ident,k,s['modification'],s['body_type'],s['years'],*d,codes[d],sale(codes[d]),s['specifications_url']])
rows.sort(key=lambda r:(-int('原始配置试算影响在售选择' in r[-1]),-int(r[12]),r[0]))
write('全库核对.csv','尺寸ID|品牌|车型|目录年段|代际|版本|结构|A0长mm|A0宽mm|A0高mm|当前自动码|当前在售选择|尺寸组代理销量|源配置行数|来源键数|原始尺寸组合数|按原始毫米试算自动码|试算在售选择|同结构异在售选择年|既有图组已采用年|既有图组未采用年|复核原因',rows)
write('原始配置与试算.csv','尺寸ID|原始来源键|配置|来源车身|目录年份|原始长mm|原始宽mm|原始高mm|试算自动码|试算在售选择|规格页',details)
write('数据依据.csv','节点|交付版本|SHA256',versions)
print(summary)
print('pairs',len(pairs),sum(x[-2] for x in pairs),'sources',len(key_dims),'synthetic keys',sum(tuple(map(max,zip(*v))) not in v for v in key_dims.values()))
print(*[(r[0],r[10:13],r[16:18]) for r in rows[:7]],sep='\n')
