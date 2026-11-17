import importlib.util
import json
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('pair', PROJECT / 'code/reconcile_regular_shipments.py')
pair = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pair)


def inputs():
    data = PROJECT / 'data'
    rules = json.loads((data / '普通车发货核对.json').read_text(encoding='utf-8'))
    refs = json.loads((data / '定制版型引用.json').read_text(encoding='utf-8'))
    _, actual = pair.read(data / rules['actual'])
    _, planned = pair.read(data / rules['planned'])
    return actual, planned, rules, refs


def test_maintained_pair_is_clean_and_idempotent():
    actual, planned, rules, refs = inputs()
    kept, removed, changes = pair.reconcile(actual, planned, rules, refs)
    assert kept == planned
    assert removed == changes == []
    assert len(actual) == 59 and sum(int(r['发货数量']) for r in actual) == 916
    assert len(planned) == 37 and sum(int(r['发货数量']) for r in planned) == 836


def test_different_sizes_years_and_xl_alias_cannot_bypass_cross_batch_exclusion():
    actual, planned, rules, refs = inputs()
    rows = [{**planned[0], '车型': model, '尺码': '定制', '年份': '2027'}
            for model in ['Honda Civic', 'Subaru Outback', 'Hyundai Santa Fe', 'Audi SQ5']]
    rules = {**rules, 'planned_replacements': []}
    kept, removed, _ = pair.reconcile(actual, rows, rules, refs)
    assert kept == [] and len(removed) == 4


def test_santa_fe_restored_and_second_batch_replaced_without_quantity_change():
    actual, planned, rules, refs = inputs()
    fact = next(r for r in actual if r['车型'] == 'Hyundai Santa Fe')
    assert fact['年份'] == '2001-2026'
    row = next(r for r in planned if r['车型'] == 'Chevrolet Cruze')
    assert (row['年份'], row['尺码'], row['发货数量']) == ('2011-2019', '3L', '20')
    original = {**row, '车型': 'Hyundai Santa Fe', '年份': '2007-2027', '结构': 'SUV', '尺码': 'YL'}
    kept, removed, changes = pair.reconcile(actual, [original], rules, refs)
    assert kept == [row] and not removed and len(changes) == 1


def test_tesla_year_rollover_cannot_drop_custom_pattern():
    actual, planned, rules, refs = inputs()
    rows = [{**r, '年份': fix['原年份'], '尺码': 'YL', '定制版型': ''}
            for fix in rules['custom_corrections'] for r in planned if r['车型'] == fix['车型']]
    kept, _, changes = pair.reconcile(actual, rows, rules, refs)
    assert len(changes) == 2
    assert all(r['尺码'] == '定制' and r['年份'].endswith('2026') and r['定制版型'].endswith('.pdf') for r in kept)
    assert [r['发货数量'] for r in kept] == [r['发货数量'] for r in rows]


def test_different_existing_pdf_requires_review():
    actual, planned, rules, refs = inputs()
    row = next(r for r in planned if r['车型'] == 'Tesla Model Y')
    with pytest.raises(ValueError, match='已有不同版型'):
        pair.reconcile(actual, [{**row, '定制版型': 'wrong.pdf'}], rules, refs)


def test_user_approved_first_batch_correction_preserves_fulfillment_facts():
    actual, _, rules, _ = inputs()
    fix = rules['actual_corrections'][0]
    current = next(r for r in actual if r['SKU'] == fix['SKU'])
    original = {**current, '车型': fix['原车型'], '年份': fix['原年份']}
    corrected, changes = pair.correct_actual([original], rules)
    assert corrected == [current] and len(changes) == 1
    assert {k for k in current if current[k] != original[k]} == {'车型', '年份'}


def test_structure_fill_uses_size_and_never_changes_other_fields():
    row = {'SKU': 'original', '车型': 'Honda Civic', '年份': '1996-2026', '尺码': '2XXL', '结构': '', '发货数量': '20'}
    evaluation = [
        {'MAKE': 'Honda', 'MODEL': 'Civic', 'YEAR': '2017-2026', '供货尺码': '2XXL', '结构': 'Hatchback'},
        {'MAKE': 'Honda', 'MODEL': 'Civic', 'YEAR': '2016-2026', '供货尺码': '3L', '结构': 'Sedan'}]
    filled, audit = pair.fill_structures([row], evaluation, [])
    assert filled == [{**row, '结构': 'Hatchback'}]
    assert row['结构'] == ''
    assert audit[0]['evidence_years'] == ['2017-2026']


def test_ambiguous_body_without_size_evidence_is_rejected():
    row = {'SKU': 'original', '车型': 'Example Car', '年份': '2020', '尺码': 'old', '结构': ''}
    full = [{'MAKE': 'Example', 'MODEL': 'Car', 'YEAR': '2020', '自动尺码': 'new', '结构': body}
            for body in ['Sedan', 'Coupe']]
    with pytest.raises(ValueError, match='结构不能唯一确定'):
        pair.fill_structures([row], [], full)


def test_first_batch_structures_are_complete():
    actual, _, _, _ = inputs()
    assert len(actual) == 59 and all(r['结构'] for r in actual)
    assert next(r for r in actual if r['车型'] == 'Honda Civic')['结构'] == 'Hatchback'
