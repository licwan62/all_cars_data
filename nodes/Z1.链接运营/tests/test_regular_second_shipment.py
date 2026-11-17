import importlib.util
import json
import sys
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / 'code'))
spec = importlib.util.spec_from_file_location('regular_second', PROJECT / 'code/build_regular_second_shipment.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
from operations import load_shipments, read_shipment


def test_catalog_ignores_excel_lock_files_and_temporary_files(tmp_path):
    from run_operations import catalog_data
    (tmp_path/'data').mkdir()
    (tmp_path/'data/rules.csv').write_text('a\n1\n',encoding='utf-8')
    before = catalog_data(tmp_path)
    for name in ['~$facts.xlsx', 'draft.tmp', '.hidden']:
        (tmp_path/'data'/name).write_bytes(b'temporary')
    assert catalog_data(tmp_path) == before


def candidate(model, size='YM', years='2000-2026', version=''):
    return {'车型':model, '尺码':size, '年份':years, '版本':version, '结构':'SUV', '定制标记':''}


def test_original_workbook_is_authoritative_and_old_plans_are_excluded():
    rows = load_shipments(PROJECT/'data', link='普通车', state='已发货')
    assert len(rows) == 59 and sum(int(r['发货数量']) for r in rows) == 916
    assert {r['来源'] for r in rows} == {'链接/普通/发货/已发出/2610w5-发货单.xlsx'}
    assert {r['发货日期'] for r in rows} == {'2026-10-27'}
    assert next(r for r in rows if r['车型'] == 'Lexus GX')['年份'] == '200-2026'


def test_excel_missing_formula_cache_is_rejected(tmp_path):
    import csv
    import zipfile
    from xml.etree import ElementTree as ET
    source = PROJECT/'data/链接/普通/发货/已发出/2610w5-发货单.xlsx'
    target = tmp_path/'facts.xlsx'
    ns = {'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    with zipfile.ZipFile(source) as original, zipfile.ZipFile(target,'w') as changed:
        for entry in original.infolist():
            payload = original.read(entry.filename)
            if entry.filename == 'xl/worksheets/sheet1.xml':
                tree = ET.fromstring(payload)
                tree.find("s:sheetData/s:row/s:c[@r='J2']/s:v",ns).text = None
                payload = ET.tostring(tree,encoding='utf-8')
            changed.writestr(entry,payload)
    (tmp_path/'发货单规则.json').write_bytes((PROJECT/'data/发货单规则.json').read_bytes())
    with (tmp_path/'批次登记.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['批次','链接','发货日期','状态','格式','文件'])
        w.writerow(['test','普通车','2026-10-27','已发货','unified-xlsx-v1','facts.xlsx'])
    with pytest.raises(ValueError,match='不是数字'):
        load_shipments(tmp_path)


def test_discarded_source_cannot_be_registered(tmp_path):
    import csv
    with (tmp_path/'批次登记.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['批次','链接','发货日期','状态','格式','文件'])
        w.writerow(['test','普通车','2026-10-31','已发货','unified-v1','已废弃/old.csv'])
    with pytest.raises(ValueError,match='已废弃'):
        load_shipments(tmp_path)


def test_overlap_preserves_years_size_doors_and_custom_identity():
    fact = candidate('Example A')
    assert module.overlaps(candidate('Example A'), fact, {})
    assert not module.overlaps(candidate('Example A', years='1990-1999'), fact, {})
    assert not module.overlaps(candidate('Example A', size='YL'), fact, {})
    assert not module.overlaps(candidate('Example A', version='2dr'), {**fact,'版本':'4dr'}, {})
    assert module.overlaps(candidate('Example A', size='定制'), fact, {})
    assert module.overlaps(candidate('Example A'), {**fact,'年份':'200-2026'}, {})
    assert module.overlaps(candidate('Audi SQ5'), candidate('Audi Q5/SQ5'), {'Audi Q5/SQ5':['Audi Q5','Audi SQ5']})


def test_capped_largest_remainder_is_deterministic_and_rejects_capacity_shortfall():
    pool = [{**candidate(f'Car {i}'), '_weight':100-i} for i in range(100)]
    rows = module.select_and_allocate(pool,916,3,25,100)
    assert sum(int(r['发货数量']) for r in rows) == 916
    assert all(3 <= int(r['发货数量']) <= 25 for r in rows)
    assert rows == module.select_and_allocate(list(reversed(pool)),916,3,25,100)
    with pytest.raises(ValueError,match='承接总量'):
        module.select_and_allocate(pool,2600,3,25,100)


def test_current_plan_matches_recalculation_and_has_no_overlap_with_actual():
    config = json.loads((PROJECT/'data/普通车第二批发货.json').read_text(encoding='utf-8'))
    root = PROJECT.parents[1]
    evaluation = module.table(root/'json/sku-clustering/普通车发货评估.json')
    identity = module.table(root/'json/sku-clustering/发货评估身份映射.json')
    full = module.table(root/'json/size-calculation/US/全量/全量表.json')
    policy = json.loads((PROJECT/'data/普通车两批发货.json').read_text(encoding='utf-8'))['version_evidence']
    versions, _ = module.version_labels(evaluation, full, identity, policy)
    actual = load_shipments(PROJECT/'data',link='普通车',state='已发货')
    planned, audit = module.plan(evaluation,identity,actual,config,PROJECT/'data',versions)
    source = read_shipment(PROJECT/'data/链接/普通/发货/待确认/2611w3-发货单.csv')
    # The maintained candidate may predate later upstream identity revisions;
    # quantity and explicit custom-year overrides are the stable contract here.
    by_pdf={r['定制标记']:r for r in source if r['定制标记']}
    for pdf,rule in config['custom_year_overrides'].items():
        assert by_pdf[pdf]['车型']==rule['车型']
        assert by_pdf[pdf]['年份']==rule['发货年份']
    assert len(planned) == 100 and sum(int(r['发货数量']) for r in planned) == 916
    assert all(not r['发货时间'] and not r['SKU'] for r in planned)
    assert all(not module.overlaps({**r,'年份':r.get('尺寸组原年份',r['年份'])}, old, config['exclusion_aliases'])
               for r in planned for old in actual)
    assert any('门数' in r['排除原因'] for r in audit)
    assert all(r['定制标记']=='' or r['定制标记'].endswith('.pdf') for r in source)
