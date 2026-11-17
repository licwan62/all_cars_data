"""Rebuild the regular second shipment from current JSON and actual shipment facts.

Creates an immutable proposal; installing the reviewed proposal into data is a
separate manual maintenance operation. Never edits registered inputs itself.
"""
import csv
import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
sys.path[:0] = [str(ROOT / 'lib'), str(PROJECT / 'src/operations_runtime'), str(PROJECT / 'code')]
from artifact_batch import RunBatch
from node_paths import node_output
from operations import load_shipments
from shipment_schema import SHIPMENT_COLUMNS, SHIPMENT_EXPORT_COLUMNS, apply_pattern_references, shipment_export_row
from vehicle_doors import door_groups
from build_two_batch_shipment import allocate
from shipment_evidence import version_labels, shipment_key


def table(path):
    obj = json.loads(path.read_text(encoding='utf-8'))
    return [dict(zip(obj['columns'], row)) for row in obj['rows']]


def years(value):
    if not re.fullmatch(r'\d{4}(?:-\d{4})?(?:/\d{4}(?:-\d{4})?)*', value):
        raise ValueError(f'年份须为四位年份区间：{value}')
    result = set()
    for part in value.split('/'):
        ends = list(map(int, part.split('-')))
        if ends[0] > ends[-1]:
            raise ValueError('年份倒序')
        result.update(range(ends[0], ends[-1] + 1))
    return result


def overlaps(candidate, fact, aliases):
    """Conservative exclusion only; this does not assert an actual fitment."""
    from model_identity import promote_model
    candidate_model, _ = promote_model(candidate['车型'], candidate['版本'], ['2dr','Raptor'])
    fact_model, _ = promote_model(fact['车型'], fact['版本'], ['2dr','Raptor'])
    # Historical unknown-door facts must not become a new SKU merely by renaming.
    strip_door = lambda value: re.sub(r'\s+2dr\b', '', value, flags=re.I)
    accepted = aliases.get(fact_model, [fact_model])
    if candidate_model not in accepted and strip_door(candidate_model) not in [strip_door(m) for m in accepted]:
        return False
    try:
        if not years(candidate['年份']) & years(fact['年份']):
            return False
    except ValueError:
        return True  # A malformed original year cannot establish a new SKU.
    left, right = door_groups(candidate_model, candidate['版本'], candidate['结构']), door_groups(fact_model, fact['版本'], fact['结构'])
    if len(left) == len(right) == 1 and left.isdisjoint(right):
        return False
    # A historical custom item with no pattern must never become a new SKU by
    # merely changing its supply-size label. Known custom patterns do the same.
    return (candidate['尺码'] == fact['尺码'] or '定制' in {candidate['尺码'], fact['尺码']}
            or bool(candidate['定制标记'] or fact['定制标记']))


def select_and_allocate(candidates, units, minimum, cap, limit):
    ordered = sorted(candidates, key=lambda r: (-r['_weight'], r['车型'], r['年份'], r['尺码'], r['版本']))
    selected = []
    for row in ordered[:limit]:
        trial = selected + [row]
        if len(trial) * minimum > units or units * row['_weight'] / sum(r['_weight'] for r in trial) < minimum:
            break
        selected = trial
    if not selected or len(selected) * cap < units:
        raise ValueError('当前候选无法在SKU上限与单项封顶内承接总量')
    extra = allocate([r['_weight'] for r in selected], units - len(selected) * minimum,
                     [cap - minimum] * len(selected))
    return [{**r, '发货数量': str(minimum + n)} for r, n in zip(selected, extra)]


def apply_custom_year_overrides(rows, overrides):
    """Apply only user-approved PDF-specific ranges after quantity allocation."""
    seen = set()
    for row in rows:
        pdf = row.get('定制标记', '')
        if pdf not in overrides:
            continue
        rule = overrides[pdf]
        if pdf in seen or row['车型'] != rule['车型'] or row['年份'] != rule['原年份']:
            raise ValueError(f'定制年份例外无法唯一匹配：{pdf}')
        years(rule['发货年份'])
        row['尺寸组原年份'] = row['年份']
        row['年份'] = rule['发货年份']
        row['定制年份依据'] = rule['依据']
        seen.add(pdf)
    if seen != set(overrides):
        raise ValueError(f'定制年份例外未命中：{sorted(set(overrides) - seen)}')


def plan(evaluations, identity, actual, config, data, versions=None):
    refs = json.loads((data / '定制版型引用.json').read_text(encoding='utf-8'))
    match = {tuple(r[k] for k in ['车型', '年份', '版本', '结构']): r for r in refs['发货匹配']}
    mapping = defaultdict(set)
    for r in identity:
        mapping[(r['MAKE'] + ' ' + r['MODEL'], r['YEAR'], r['供货尺码'], r['门数分组'])].add(r['DIMENSION-ID'])
    candidates, audit = [], []
    for source in evaluations:
        row = dict(zip(SHIPMENT_COLUMNS, ['普通车', '', source['MAKE'] + ' ' + source['MODEL'],
            (versions or {}).get(shipment_key(source), source['版本']), source['结构'], source['YEAR'], source['供货尺码'], '', '新发货', '', '']))
        parts = row['版本'].split('；')
        detailed_doors = {part.split(' ', 1)[0] for part in parts if re.match(r'[24]dr \(', part)}
        row['版本'] = '；'.join(part for part in parts if part not in detailed_doors)
        row['_weight'] = float(source[config['weight']])
        row['_ids'] = mapping.get((row['车型'], row['年份'], row['尺码'], source['门数分组']), set())
        ref = match.get(tuple(row[k] for k in ['车型', '年份', '版本', '结构']), {})
        if '版型' in ref:
            row['定制标记'] = refs['版型'][ref['版型']]['pdf_file']
        apply_pattern_references(data, [row])
        reason = ''
        if not math.isfinite(row['_weight']) or row['_weight'] <= 0:
            reason = '无正市场潜力'
        elif max(years(row['年份'])) < config['minimum_end_year']:
            reason = '结束年份早于最低年份'
        elif not row['尺码'] or (row['尺码'] == '定制' and not row['定制标记']):
            reason = '无可用尺码或定制版型待核对'
        elif source['门数分组'] not in {'', '2dr', '4dr'} or len(door_groups(row['版本'], row['结构'])) > 1:
            reason = '门数待核对或混合'
        elif not row['_ids']:
            reason = '无当前尺寸身份'
        else:
            blocked = [r for r in actual if overlaps(row, r, config['exclusion_aliases'])]
            if blocked:
                reason = '与实发车型尺码年份重叠：' + '；'.join(r['SKU'] for r in blocked)
        audit.append({'车型': row['车型'], '版本': row['版本'], '年份': row['年份'],
                      '尺码': row['尺码'], '潜力': row['_weight'], '排除原因': reason})
        if not reason:
            candidates.append(row)
    # Reference-approved merged patterns represent a single SKU; keep their
    # actual source identities and summed market weights, never duplicate them.
    for ref in refs['发货匹配']:
        if ref.get('版型') != 'PAT-014':
            continue
        members = [r for r in candidates if r['车型'] == ref['车型']
                   and years(r['年份']) <= years(ref['年份'])]
        if len(members) > 1:
            merged = {**members[0], **{k: ref[k] for k in ['车型', '年份', '版本', '结构']},
                      '尺码': '定制', '定制标记': refs['版型'][ref['版型']]['pdf_file'],
                      '_weight': sum(r['_weight'] for r in members),
                      '_ids': set().union(*(r['_ids'] for r in members))}
            candidates = [r for r in candidates if r not in members]
            if not any(overlaps(merged, r, config['exclusion_aliases']) for r in actual):
                candidates.append(merged)
    # Existing method: only low-stock original SKUs are replenished to six.
    restock = [{**r, '发货类型': '补货', '发货日期': '', '发货时间': '',
                '发货数量': str(config['replenishment_target'] - int(r['发货数量']))}
               for r in actual if int(r['发货数量']) <= config['replenishment_threshold']]
    restock_units = sum(int(r['发货数量']) for r in restock)
    selected = select_and_allocate(candidates, config['units'] - restock_units,
        config['minimum'], config['cap'], config['max_skus'] - len(restock))
    selected_ids = [dimension for r in selected for dimension in r['_ids']]
    if len(selected_ids) != len(set(selected_ids)):
        raise ValueError('新增SKU的尺寸身份重叠')
    apply_custom_year_overrides(restock + selected, config.get('custom_year_overrides', {}))
    return restock + selected, audit


def run():
    config = json.loads((PROJECT / 'data/普通车第二批发货.json').read_text(encoding='utf-8'))
    pipeline = json.loads((ROOT / 'pipeline.json').read_text(encoding='utf-8'))
    node = next(n for n in pipeline['nodes'] if n['id'] == 'sku-clustering')
    output = node_output(ROOT, node)
    actual = load_shipments(PROJECT / 'data', link='普通车', state='已发货')
    if {r['来源'] for r in actual} != {config['actual_file']}:
        raise ValueError('普通车实发来源不符')
    with RunBatch.create(PROJECT / 'artifacts', 'regular-second-shipment-correction', PROJECT / 'data', sha_backups=True) as batch:
        size_node = next(n for n in pipeline['nodes'] if n['id'] == 'size-calculation')
        inputs = [output / '普通车发货评估.json', output / '发货评估身份映射.json',
                  node_output(ROOT, size_node) / 'US/全量/全量表.json']
        for source in inputs:
            batch.input(source)
        evaluation, identity = table(inputs[0]), table(inputs[1])
        version_policy = json.loads((PROJECT / 'data/普通车两批发货.json').read_text(encoding='utf-8'))['version_evidence']
        versions, _ = version_labels(evaluation, table(inputs[2]), identity, version_policy)
        rows, audit = plan(evaluation, identity, actual, config, PROJECT / 'data', versions)
        exported = [shipment_export_row(r) for r in rows]
        with batch.output(config['filename'] + '.csv').open('w', encoding='utf-8-sig', newline='') as f:
            writer = csv.writer(f); writer.writerow(SHIPMENT_EXPORT_COLUMNS); writer.writerows(exported)
        details = [{k: sorted(v) if isinstance(v, set) else v for k, v in r.items()} for r in rows]
        evidence = {'rules': config, 'actual_skus': len(actual),
            'actual_units': sum(int(r['发货数量']) for r in actual),
            'new_skus': len(rows) - sum(r['发货类型'] == '补货' for r in rows),
            'units': sum(int(r['发货数量']) for r in rows), 'rows': details, 'candidate_audit': audit}
        batch.output('第二批发货计算依据.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding='utf-8')
        batch.output('REPORT.md').write_text(f"# 普通车实发更正与第二批重算\n\n首批以 {config['actual_file']} 原单缓存值为准：{len(actual)}项、{evidence['actual_units']}件，日期2026-10-27。\n\n旧10月31日CSV及11月18日计划废弃，不参与选品与库存。第二批{len(rows)}项、{evidence['units']}件，日期及新增SKU留空。\n\n算法延续现行市场潜力排序、最低份额前缀、保底3件、封顶25件、最大余数分量及最多100项规则；先纠正实发排除集合，不按旧计划比例放大。别名仅用于保守排除，不是新增适配核实。Lexus GX原年款200-2026有误，原单不改，相关候选保守排除并留待核对。\n", encoding='utf-8')
        batch.finish({'status': 'passed', 'units': evidence['units'], 'items': len(rows), 'actual_units': evidence['actual_units']})
        print(batch.directory)
        print(json.dumps({k: evidence[k] for k in ['actual_skus', 'actual_units', 'new_skus', 'units']}, ensure_ascii=False))


if __name__ == '__main__':
    run()
