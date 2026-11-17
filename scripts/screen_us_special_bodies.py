"""Read-only full-US candidate screening; no MODEL/code publication."""
from __future__ import annotations
import json
import re
import sys
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'lib'))
from artifact_batch import RunBatch, sha256
from node_paths import node_output


def read_table(path):
    d = json.loads(path.read_text(encoding='utf-8-sig'))
    return [dict(zip(d['columns'], r)) for r in d['rows']]


def years(text):
    ns = [int(x) for x in re.findall(r'\d{4}', text)]
    return set(range(min(ns), max(ns)+1)) if ns else set()


def assess(a, b, config):
    overlap = years(a['YEAR']) & years(b['YEAR'])
    if not overlap: return None
    ga, gb = a['代际'].strip(), b['代际'].strip()
    if ga and gb and ga != gb: return None
    delta = {}
    for c in config['large_delta_mm']:
        try: delta[c] = abs(float(a[c]) - float(b[c]))
        except ValueError: return None
    changed = any(delta.values())
    size_change = bool(a['自动尺码'] and b['自动尺码'] and a['自动尺码'] != b['自动尺码'])
    large = any(delta[c] >= v for c, v in config['large_delta_mm'].items())
    if not (large or size_change): return None
    structural = [c for c in ['结构', 'CAB', 'BED'] if a[c] != b[c]]
    known = bool(ga and gb)
    return {'共同年份': ','.join(map(str, sorted(overlap))), '代际': ga or gb,
            '证据等级': 'E2' if known and not structural else 'E1',
            '优先级': 'P1' if known and not structural and size_change and changed else 'P2',
            '处置': '现有字段差异' if structural else ('版本候选' if a['版本'] != b['版本'] else '同版本尺寸异常'),
            '现有差异字段': '/'.join(structural),
            '长差mm': str(round(delta['L-MM'], 1)), '宽差mm': str(round(delta['W-MM'], 1)), '高差mm': str(round(delta['H-MM'], 1)),
            '尺码差异': '是' if size_change else '否',
            '来源限制': '库内对照，未核实原网页；空代际不作同代确认；自动尺码不同不等于必须新增MODEL'}


def table(items, columns=None):
    columns = columns or list(items[0])
    return {'schema': 'vehicle-pipeline/table-v1', 'columns': columns,
            'rows': [[str(r.get(c, '')) for c in columns] for r in items]}


def main():
    contract = json.loads((ROOT/'pipeline.json').read_text(encoding='utf-8'))
    nodes = {n['id']: n for n in contract['nodes']}
    project = ROOT/nodes['dimension-library']['path']
    config_path = project/'data/us/special_body_screening.json'
    config = json.loads(config_path.read_text(encoding='utf-8'))
    source = node_output(ROOT, nodes['size-calculation'])/'US/全量/全量表.json'
    library = node_output(ROOT, nodes['dimension-library'])/'尺寸库_US.json'
    names = node_output(ROOT, nodes['dimension-library'])/'车型名称规则.json'
    protected = {p: sha256(p) for p in (ROOT/'json').rglob('*.json')}
    rows = read_table(source)
    refs = {r['DIMENSION-ID']: r for r in read_table(library)}
    body = re.compile(config['body_pattern'], re.I)
    performance = re.compile(config['performance_pattern'], re.I)
    groups = defaultdict(list)
    for r in rows: groups[r['MAKE'], r['MODEL']].append(r)
    candidates, structural, named, coverage = [], [], [], []
    hits = Counter()
    comparisons = 0
    for (make, model), group in sorted(groups.items()):
        for a, b in combinations(group, 2):
            comparisons += 1
            finding = assess(a, b, config)
            if finding is None: continue
            row = {'MAKE': make, 'MODEL': model, **finding,
                   'A-ID': a['DIMENSION-ID'], 'B-ID': b['DIMENSION-ID'],
                   'A版本': a['版本'], 'B版本': b['版本'],
                   'A尺寸': '/'.join(a[c] for c in ['L-MM','W-MM','H-MM']),
                   'B尺寸': '/'.join(b[c] for c in ['L-MM','W-MM','H-MM']),
                   'A尺码': a['自动尺码'], 'B尺码': b['自动尺码'],
                   'A原参考': refs.get(a['DIMENSION-ID'], {}).get('参考车型', ''),
                   'B原参考': refs.get(b['DIMENSION-ID'], {}).get('参考车型', '')}
            target = structural if finding['现有差异字段'] else candidates
            target.append(row)
            if not finding['现有差异字段']:
                hits[a['DIMENSION-ID']] += 1
                hits[b['DIMENSION-ID']] += 1
        for r in group:
            reference = refs.get(r['DIMENSION-ID'], {})
            # Scan reference descriptions too, so a blank version does not hide leads.
            label = ' '.join([r['版本'], r['MODEL'], reference.get('参考车型', '')])
            keywords = sorted(set(body.findall(label) + performance.findall(label)), key=str.casefold)
            if keywords:
                named.append({'MAKE': make, 'MODEL': model, 'DIMENSION-ID': r['DIMENSION-ID'],
                              '版本': r['版本'], '关键词': '/'.join(keywords),
                              '证据等级': 'E0', '已有可比候选': '是' if hits[r['DIMENSION-ID']] else '否',
                              '限制': '名称线索，未据此确认特殊车身；已可比者见对照表'})
            coverage.append({'DIMENSION-ID': r['DIMENSION-ID'], 'MAKE': make, 'MODEL': model,
                             '有版本': '是' if r['版本'] else '否', '命名线索': '/'.join(keywords),
                             '可比候选对数': str(hits[r['DIMENSION-ID']]),
                             '状态': '有尺寸对照' if hits[r['DIMENSION-ID']] else ('只有名称线索' if keywords else '本轮未检出信号')})
    candidates.sort(key=lambda r: (r['优先级'], r['MAKE'], r['MODEL'], r['A-ID'], r['B-ID']))
    summaries = []
    for key in sorted({(r['MAKE'],r['MODEL']) for r in candidates} | {(r['MAKE'],r['MODEL']) for r in named}):
        cs = [r for r in candidates if (r['MAKE'],r['MODEL']) == key]
        ns = [r for r in named if (r['MAKE'],r['MODEL']) == key]
        summaries.append({'MAKE': key[0], 'MODEL': key[1], '优先级': min([r['优先级'] for r in cs], default='P3'),
                          '最高库内证据': 'E2' if any(r['证据等级']=='E2' for r in cs) else ('E1' if cs else 'E0'),
                          '对照对数': str(len(cs)), '名称线索记录': str(len(ns)),
                          '建议': '先核实同年车身与适配余量；非拆分批准'})
    summaries.sort(key=lambda r: (r['优先级'],r['MAKE'],r['MODEL']))
    stats = {'status':'passed', 'scope':'US全量候选筛查，不是市场全车型研究', 'rows_scanned':len(rows),
             'make_model_scanned':len(groups), 'pairs_examined':comparisons, 'candidate_models':len(summaries),
             'comparable_pairs':len(candidates), 'existing_field_pairs':len(structural), 'name_lead_rows':len(named),
             'pair_evidence':dict(Counter(r['证据等级'] for r in candidates)),
             'model_priorities':dict(Counter(r['优先级'] for r in summaries)),
             'coverage':dict(Counter(r['状态'] for r in coverage)), 'newly_verified':0, 'approved_new_models':0,
             'limits':config['notes']}
    with RunBatch.create(project/'artifacts','us-special-body-screening',project/'data') as batch:
        for p in [source,library,names]: batch.input(p)
        products = {'车型研究队列':summaries,'尺寸对照候选':candidates,'现有字段差异':structural,
                    '名称线索':named,'逐行覆盖':coverage}
        for label, items in products.items():
            path=batch.output(label+'.json')
            path.write_text(json.dumps(table(items),ensure_ascii=False,indent=2),encoding='utf-8')
        batch.output('筛查摘要.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2),encoding='utf-8')
        payload=json.dumps({'stats':stats,'tables':products,'rules':config},ensure_ascii=False).replace('<','\\u003c')
        page=batch.output('特殊车身候选筛查.html')
        page.write_text('''<!doctype html><meta charset="utf-8"><title>US特殊车身候选筛查</title>
<style>body{font:14px system-ui;margin:24px;color:#213347}h1{font-size:24px}select,input,button{padding:8px;margin:5px}#wrap{overflow:auto;max-height:70vh}table{border-collapse:collapse;font-size:12px}th,td{padding:6px 10px;border:1px solid #d5dce2;white-space:nowrap}th{position:sticky;top:0;background:#edf3f8}pre{white-space:pre-wrap}</style>
<h1>US特殊车身候选筛查 · 未批准任何新增MODEL</h1><p>E0 名称线索；E1 库内可比但代际未确认；E2 同代同年且结构/CAB/BED一致的库内对照；E3 来源核实并完成适配验证（本轮无）。证据等级表示核查深度，不表示差异原因已确认。</p>
<p>差值阈值仅供筛查。未检出不等于没有特殊版本；不同尺码不等于必须拆MODEL。现有字段差异单列。默认门数不推断。</p>
<details><summary>统计与限制</summary><pre id="stats"></pre></details><select id="tab"></select><input id="q" placeholder="搜索车型、版本、等级"><button id="export">导出筛选CSV</button><span id="count"></span><div id="wrap"></div>
<script>const D='''+payload+''';const $=x=>document.getElementById(x);$('stats').textContent=JSON.stringify(D.stats,null,2);for(const k of Object.keys(D.tables))$('tab').add(new Option(k,k));let shown=[];const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');function draw(){const all=D.tables[$('tab').value],q=$('q').value.toLowerCase();shown=all.filter(r=>Object.values(r).join(' ').toLowerCase().includes(q));const cols=Object.keys(all[0]||{});$('count').textContent=shown.length+' 条（显示前500条，导出全部筛选结果）';$('wrap').innerHTML='<table><tr>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr>'+shown.slice(0,500).map(r=>'<tr>'+cols.map(c=>'<td>'+esc(r[c])+'</td>').join('')+'</tr>').join('')+'</table>'} $('tab').onchange=draw;$('q').oninput=draw;$('export').onclick=()=>{if(!shown.length)return;const cols=Object.keys(shown[0]),csv='\\ufeff'+[cols,...shown.map(r=>cols.map(c=>r[c]))].map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\\r\\n'),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=$('tab').value+'.csv';a.click();URL.revokeObjectURL(a.href)};draw();</script>''',encoding='utf-8')
        assert all(sha256(p)==h for p,h in protected.items()),'正式JSON发生变化'
        batch.finish(stats)
        print(json.dumps(stats,ensure_ascii=False,indent=2));print(page)


if __name__=='__main__':main()
