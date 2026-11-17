"""Review the explicitly maintained shipment pair; install only with --install.

Only explicit user corrections may change first-batch identity fields.
Does not allocate removed quantities or publish nodes.
"""
import argparse
import csv
import io
import json
import os
import re
import sys
import tempfile
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
sys.path[:0] = [str(ROOT / 'lib')]
from artifact_batch import RunBatch


def read(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        rows = list(reader)
        if any(None in r or any(v is None for v in r.values()) for r in rows):
            raise ValueError('CSV行宽错误')
        return reader.fieldnames, rows


def model_key(value, aliases):
    value = re.sub(r'\s+2dr\b', '', value, flags=re.I).strip().casefold()
    for parent, members in aliases.items():
        if value in {m.casefold() for m in [parent, *members]}:
            return parent.casefold()
    return value


def correct_actual(actual, rules):
    corrected = [dict(r) for r in actual]
    changes = []
    for fix in rules.get('actual_corrections', []):
        matches = [r for r in corrected if r['SKU'] == fix['SKU']]
        if len(matches) != 1:
            raise ValueError('首批更正无法唯一匹配SKU')
        row = matches[0]
        if (row['车型'], row['年份']) == (fix['车型'], fix['年份']):
            continue
        if (row['车型'], row['年份']) != (fix['原车型'], fix['原年份']):
            raise ValueError('首批原值与批准更正不符')
        before = dict(row)
        row.update(车型=fix['车型'], 年份=fix['年份'])
        changes.append({'before': before, 'after': dict(row), 'basis': fix['依据']})
    return corrected, changes


def encode(columns, rows):
    buffer = io.StringIO(newline='')
    writer = csv.DictWriter(buffer, fieldnames=columns, lineterminator='\r\n')
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode('utf-8-sig')


def year_set(value):
    if not re.fullmatch(r'\d{4}(?:-\d{4})?(?:/\d{4}(?:-\d{4})?)*', value):
        return None
    result = set()
    for segment in value.split('/'):
        ends = [int(x) for x in segment.split('-')]
        result.update(range(ends[0], ends[-1] + 1))
    return result


def fill_structures(actual, evaluation, full):
    result, audit = [], []
    for source in actual:
        row = dict(source)
        if row['结构']:
            result.append(row)
            continue
        target_years = year_set(row['年份'])
        def relevant(r):
            model = (r['MAKE'] + ' ' + r['MODEL']).casefold()
            candidate_years = year_set(r['YEAR'])
            return (model == row['车型'].casefold() and
                    (target_years is None or candidate_years is None or bool(target_years & candidate_years)))
        candidates = [r for r in evaluation if relevant(r) and r['供货尺码'] == row['尺码']]
        basis = '普通车发货评估：车型、年份交集、供货尺码'
        if not candidates:
            candidates = [r for r in full if relevant(r) and r['自动尺码'] == row['尺码']]
            basis = 'A0全量表：车型、年份交集、自动尺码'
        if not candidates:
            candidates = [r for r in full if relevant(r)]
            basis = 'A0全量表：同车型年份范围唯一结构（尺码未命中）'
        structures = {r['结构'] for r in candidates if r['结构']}
        if len(structures) != 1:
            raise ValueError(f"结构不能唯一确定：{row['车型']} {row['年份']} {row['尺码']} {structures}")
        row['结构'] = structures.pop()
        audit.append({'SKU': row['SKU'], '车型': row['车型'], '原年份': row['年份'],
                      '尺码': row['尺码'], '结构': row['结构'], 'basis': basis,
                      'evidence_years': sorted({r['YEAR'] for r in candidates}),
                      'limitation': '结构补录，不构成原单全部年款适配核实；原年份不改。' +
                      ('原年份格式无效，仅按车型与尺码匹配。' if target_years is None else '')})
        result.append(row)
    return result, audit


def install(path, payload):
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, suffix='.tmp')
    try:
        with os.fdopen(descriptor, 'wb') as f:
            f.write(payload)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def reconcile(actual, planned, rules, references):
    old_models = {model_key(r['车型'], rules['aliases']) for r in actual}
    kept, removed, changes = [], [], []
    for source in planned:
        row = dict(source)
        for fix in rules.get('planned_replacements', []):
            if row['车型'] == fix['车型']:
                if any(row[k] != fix[k] for k in ['年份', '结构', '尺码', '定制版型', '发货数量']):
                    raise ValueError('替换后车型与规则不符')
            elif row['车型'] == fix['原车型']:
                if row['年份'] != fix['原年份'] or row['发货数量'] != fix['发货数量'] or row['SKU']:
                    raise ValueError('待替换车型与批准范围不符')
                row.update({k: fix[k] for k in ['车型', '年份', '结构', '尺码', '定制版型']})
        if model_key(row['车型'], rules['aliases']) in old_models:
            removed.append(row)
            continue
        for fix in rules['custom_corrections']:
            if row['车型'] != fix['车型']:
                continue
            if row['年份'] not in {fix['原年份'], fix['年份']}:
                raise ValueError('Tesla年份不在核对范围')
            pdf = references['版型'][fix['版型']]['pdf_file']
            matches = [r for r in references['发货匹配'] if r.get('版型') == fix['版型']
                       and r['车型'] == row['车型'] and r['年份'] == fix['年份']
                       and r['结构'] == row['结构']]
            if len(matches) != 1:
                raise ValueError('缺唯一版型引用')
            if row['定制版型'] not in {'', pdf}:
                raise ValueError('已有不同版型，须人工核对')
            row.update(年份=fix['年份'], 尺码='定制', 定制版型=pdf)
        if row != source:
            changes.append({'before': source, 'after': row})
        kept.append(row)
    return kept, removed, changes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--install', action='store_true')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    if args.install and args.check:
        parser.error('--check与--install不能同时使用')
    data = PROJECT / 'data'
    rules = json.loads((data / '普通车发货核对.json').read_text(encoding='utf-8'))
    references = json.loads((data / '定制版型引用.json').read_text(encoding='utf-8'))
    actual_path, planned_path = data / rules['actual'], data / rules['planned']
    evaluation_path = ROOT / 'json/sku-clustering/普通车发货评估.json'
    evaluation = json.loads(evaluation_path.read_text(encoding='utf-8'))
    evaluation_rows = [dict(zip(evaluation['columns'], r)) for r in evaluation['rows']]
    for fix in rules.get('planned_replacements', []):
        matches = [r for r in evaluation_rows if r['MAKE'] + ' ' + r['MODEL'] == fix['车型']
                   and r['YEAR'] == fix['年份'] and r['结构'] == fix['结构']
                   and r['供货尺码'] == fix['尺码'] and r['门数分组'] in {'', '2dr', '4dr'}]
        if len(matches) != 1:
            raise ValueError('替换车型缺当前唯一评估依据')
    actual_columns, actual = read(actual_path)
    actual, actual_changes = correct_actual(actual, rules)
    structure_changes = []
    full_path = ROOT / 'json/size-calculation/US/全量/全量表.json'
    if rules.get('fill_actual_structures'):
        full = json.loads(full_path.read_text(encoding='utf-8'))
        full_rows = [dict(zip(full['columns'], r)) for r in full['rows']]
        actual, structure_changes = fill_structures(actual, evaluation_rows, full_rows)
    columns, planned = read(planned_path)
    kept, removed, changes = reconcile(actual, planned, rules, references)
    result = {'actual_items': len(actual), 'before_items': len(planned), 'after_items': len(kept),
              'before_units': sum(int(r['发货数量']) for r in planned),
              'after_units': sum(int(r['发货数量']) for r in kept),
              'removed': removed, 'changes': changes, 'actual_changes': actual_changes,
              'structure_changes': structure_changes, 'pending': rules['待核对']}
    if args.check:
        if removed or changes or actual_changes or structure_changes:
            raise ValueError('发货单仍存在跨批重复或定制标记/年份问题')
        print(json.dumps(result, ensure_ascii=False))
        return
    payload = encode(columns, kept)
    actual_payload = encode(actual_columns, actual)
    with RunBatch.create(PROJECT / 'artifacts', 'regular-shipment-pair-audit', data, sha_backups=True) as batch:
        batch.input(evaluation_path)
        if rules.get('fill_actual_structures'):
            batch.input(full_path)
        batch.output(planned_path.name).write_bytes(payload)
        batch.output(actual_path.name).write_bytes(actual_payload)
        batch.output('发货核对依据.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
        batch.output('REPORT.md').write_text(
            '# 普通车两批发货核对\n\n' + rules['依据'] + '\n\n' +
            f"第二批{len(planned)}项/{result['before_units']}件 → {len(kept)}项/{result['after_units']}件。\n\n" +
            '\n\n'.join(rules['待核对']), encoding='utf-8')
        batch.finish({'status': 'passed', 'cross_batch_model_overlap': 0, 'items': len(kept), 'units': result['after_units']})
        print(batch.directory)
    if args.install:
        if actual_changes or structure_changes:
            install(actual_path, actual_payload)
        install(planned_path, payload)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
