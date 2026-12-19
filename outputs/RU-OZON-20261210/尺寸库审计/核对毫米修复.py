"""Verify published RU results against the frozen pre-repair audit, by identity."""
from pathlib import Path
from collections import defaultdict, Counter
import csv
import hashlib
import json

here = Path(__file__).resolve().parent
root = here.parents[2]
out = here/'毫米修复结果'
out.mkdir(exist_ok=True)
def read(name):
    with (here/name).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))
def write(name,header,rows):
    with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f)
        w.writerow(header.split('|'))
        w.writerows(rows)
def records(p):
    d=json.loads(p.read_bytes())
    return [dict(zip(d['columns'],v,strict=True)) for v in d['rows']]
versions=[]
def current(node,name):
    m=json.loads((root/'json'/node/'manifest.json').read_bytes())
    item=next(x for x in m['deliverables'] if x['file']==name)
    path=root/'json'/node/name
    assert hashlib.sha256(path.read_bytes()).hexdigest()==item['sha256']
    versions.append([node,item['versioned_file'],item['sha256'],item['artifact_file']])
    return {r['DIMENSION-ID']:r for r in records(path)}

baseline=next((root/'nodes/A0.尺码计算/artifacts').glob('2026-12-06_02_*/output/RU/全量/全量表-20261206_02.json'))
assert hashlib.sha256(baseline.read_bytes()).hexdigest()=='48b4f2892fd262369b88486873322e4e7741dd4dfdb975b4e63783660756eca0'
old=list(records(baseline))
stages=[current('dimension-library','尺寸库_RU.json'),current('structure-review','车型结构_RU.json'),current('size-calculation','RU/全量/全量表.json')]
now=stages[-1]
audit={r['尺寸ID']:r for r in read('全库核对.csv')}
assert all(set(x)==set(audit) for x in stages) and len(old)==len(now)==13617
source=defaultdict(dict)
for r in read('原始配置与试算.csv'):
    dims=tuple(int(r[k]) for k in ('原始长mm','原始宽mm','原始高mm'))
    source[r['尺寸ID']][dims]=(r['试算自动码'],r['试算在售选择'])
def dimensions(r):
    return tuple(int(r[k]) for k in ('L-MM','W-MM','H-MM'))
def label(d):
    return ' × '.join(map(str,d))
detail=[]
sizes={}
for before in old:
    id=before['DIMENSION-ID']
    after=now[id]
    assert all(before[k]==after[k] for k in ('尺寸组销量','车型销量','YEAR','MAKE','MODEL','版本','代际','结构'))
    stage_values=[(dimensions(s[id]),s[id]['多配置原始毫米']) for s in stages]
    assert len(set(stage_values))==1
    d,variants=stage_values[0]
    assert d in source[id]
    if variants:
        tuples=[tuple(x[:3]) for x in json.loads(variants)]
        assert set(tuples)==set(source[id])
        codes=json.loads(after['分配置自动尺码'])
        assert codes==[source[id][t][0] for t in tuples]
    else:
        assert len(source[id])==1
        tuples=[d]
        codes=[after['自动尺码']]
    expected={source[id][t][0] for t in tuples}
    assert set(codes)==expected
    if len(expected)==1:
        assert after['自动尺码']==codes[0]
    else:
        assert after['自动尺码']=='数据不全' and after['原因'].startswith('需按配置选码')
    a=audit[id]
    sizes[id]={source[id][t][1] for t in tuples}
    if sizes[id]!={a['当前在售选择']}:
        config_names = {tuple(v[:3]): ' / '.join(sorted({ref[1] for ref in v[3]}))
                        for v in json.loads(variants or '[]')}
        details=['{} → {} → {}{}'.format(label(t), *source[id][t],
                 ('（' + config_names[t] + '）') if t in config_names else '') for t in tuples]
        detail.append([id,before['MAKE'],before['MODEL'],before['YEAR'],before['结构'],before['代际'],before['版本'],
                       label(dimensions(before)),before['自动尺码'],a['当前在售选择'],label(d),after['自动尺码'],
                       ' / '.join(sorted(sizes[id])),'；'.join(details),before['尺寸组销量'],
                       '按配置选码' if len(expected)>1 else '单一结果'])
assert {r[0] for r in detail}=={id for id,r in audit.items() if '原始配置试算影响在售选择' in r['复核原因']} and len(detail)==44
detail.sort(key=lambda r:(-int(r[-2]),r[0]))
write('44条OZON选码变化.csv','尺寸ID|品牌|车型|年份|结构|代际|版本|修复前长宽高mm|修复前自动码|修复前在售OZON|修复后代表长宽高mm|修复后A0自动码或状态|修复后在售OZON选择|修复后原始长宽高mm → 自动码 → 在售OZON|尺寸组代理销量|处理结果',detail)
write('版本依据.csv','节点|实际交付版本|SHA256|批次交付文件',versions)

ledger=json.loads((here.parent/'work/market-merged/data-check.json').read_bytes())
proof=defaultdict(dict)
for _,i,y,_,url,*_ in ledger['evidence']:
    proof[old[i]['DIMENSION-ID']][y]=url
overlap=[]
for row in read('重叠年份.csv'):
    a,b=row['来源A'],row['来源B']
    if len(sizes[a]|sizes[b])==1 and row['在售选择有别']=='0': continue
    years=lambda id: list(map(int,now[id]['YEAR'].split('-')))
    lo=max(years(a)[0],years(b)[0])
    hi=min(years(a)[-1],years(b)[-1])
    for y in range(lo,hi+1):
        links=[proof[id].get(y,'') for id in (a,b)]
        status=('两侧有不同车源链接' if links[0]!=links[1] else '两侧同一链接待区分') if all(links) else ('单侧有既有链接' if any(links) else '两侧均缺既有链接')
        overlap.append([a,b,y,' / '.join(sorted(sizes[a])),' / '.join(sorted(sizes[b])),row['在售选择有别'],int(len(sizes[a]|sizes[b])>1),status,*links])
write('年份交叠独立核对.csv','尺寸IDA|尺寸IDB|交叠年|修复后A在售选择|修复后B在售选择|修复前异码|修复后可能异码|现有证据状态|既有车源A|既有车源B',overlap)
print(versions)
print(Counter(r[-1] for r in detail),sum(int(r[-2]) for r in detail),Counter(r[-3] for r in overlap))
print('pairs after',len({(r[0],r[1]) for r in overlap if r[6]}))
