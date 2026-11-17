import csv
import json
import sys
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / 'src/operations_runtime'))
from operations import load_shipments
from shipment_schema import LEGACY_SHIPMENT_COLUMNS, LEGACY_SHIPMENT_COLUMNS_WITHOUT_TYPE, SHIPMENT_COLUMNS, SHIPMENT_EXPORT_COLUMNS, apply_pattern_references, campaign_vehicle, enrich_plan_rows


def write(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)


@pytest.mark.parametrize('state,date', [('已发货','2026-11-15'),('未发出','2026-11-20'),('待确认','')])
@pytest.mark.parametrize('columns', [SHIPMENT_COLUMNS, LEGACY_SHIPMENT_COLUMNS, LEGACY_SHIPMENT_COLUMNS_WITHOUT_TYPE])
def test_unified_intake_preserves_attributes_and_date_meaning(tmp_path,state,date,columns):
    (tmp_path/'发货单规则.json').write_bytes((PROJECT/'data/发货单规则.json').read_bytes())
    folder = '未发出' if state=='未发出' else '已发出' if state=='已发货' else '待确认'
    file = f'链接/皮卡/发货/{folder}/shipment.csv'
    row=dict(zip(SHIPMENT_COLUMNS,['皮卡','0001','Chevrolet El Camino','','Pickup；Regular；6.5','1964-1972/1978-1987','PK-M','待确认','补货','3',date]))
    row = {key: row[key] for key in columns}
    write(tmp_path/file,[row])
    write(tmp_path/'批次登记.csv',[{'批次':'001','链接':'皮卡','发货日期':date if state=='已发货' else '',
        '状态':state,'格式':'unified-v1','文件':file}])
    result=load_shipments(tmp_path)[0]
    assert all(result['链接' if k=='批次' else k]==v for k,v in row.items())
    assert result['批次']=='001'
    assert result['发货日期']==(date if state=='已发货' else '')
    assert result['SKU']=='0001'


def test_template_and_frontend_share_same_columns():
    with (PROJECT/'data/模板/发货.csv').open(encoding='utf-8-sig') as f:
        assert next(csv.reader(f))==SHIPMENT_EXPORT_COLUMNS
    html=(PROJECT/'src/operations_runtime/operations.html').read_text(encoding='utf-8')
    value=html.split('const shipmentExportColumns = ',1)[1].split(';',1)[0]
    assert json.loads(value.replace("'",'"'))==SHIPMENT_EXPORT_COLUMNS


def test_pending_intake_and_manual_sku_confirmation(tmp_path):
    (tmp_path/'发货单规则.json').write_bytes((PROJECT/'data/发货单规则.json').read_bytes())
    pending = '链接/普通/发货/待确认/shipment.csv'
    confirmed = pending.replace('/待确认/', '/已确认/')
    registry = tmp_path/'批次登记.csv'
    registration = {'批次':'001','链接':'普通车','发货日期':'','状态':'待确认','格式':'unified-v1','文件':pending}
    row = dict(zip(SHIPMENT_COLUMNS, ['普通车', '', 'Example A', '', 'SUV', '2025', 'YM', 'Example A_版型.pdf', '新发货', '3', '2026-11-20']))
    write(tmp_path/pending, [row, {**row, '车型':'Example B'}])
    write(registry, [registration])
    write(tmp_path/pending, [{**row, '批次':'老车'}])
    with pytest.raises(ValueError, match='与批次登记中的链接一致'):
        load_shipments(tmp_path)
    write(tmp_path/pending, [row, {**row, '车型':'Example B'}])
    rows = load_shipments(tmp_path)
    assert [r['SKU'] for r in rows] == ['', '']
    assert [r['来源行'] for r in rows] == ['2', '3']
    assert all(r['身份状态'] == '待同事确认SKU' for r in rows)
    write(tmp_path/pending, [{**row, '发货数量':'2'}])
    with pytest.raises(ValueError, match='至少 3 件'):
        load_shipments(tmp_path)
    write(tmp_path/pending, [{**row, '发货类型':'补货', '发货数量':'1', 'SKU':'0003'}])
    assert load_shipments(tmp_path)[0]['发货数量'] == '1'
    write(tmp_path/confirmed, [row])
    write(registry, [dict(registration, 状态='已确认', 文件=confirmed)])
    with pytest.raises(ValueError, match='缺SKU'):
        load_shipments(tmp_path)
    write(tmp_path/confirmed, [{**row, 'SKU':'0003'}])
    result = load_shipments(tmp_path)[0]
    assert (result['SKU'], result['发货日期'], result['发货时间']) == ('0003', '', '2026-11-20')
    assert result['发货类型'] == '新发货'
    assert result['定制标记'] == 'Example A_版型.pdf'
    history = {**result, '批次': 'older', '状态': '已发货', '发货类型': '新发货'}
    plan = {key: result[key] for key in ['链接', '批次', 'SKU', '来源行']}
    replenishment = {**plan, '批次': 'new-plan'}
    enrich_plan_rows([plan, replenishment], [result, history], [], [])
    assert [plan['发货类型'], replenishment['发货类型']] == ['新发货', '补货']


def test_shipment_pattern_references_keep_pdf_names_and_review_ambiguous_rows():
    data = PROJECT / 'data'
    # Reference behavior must remain tested even when a newly selected batch
    # no longer contains every historical pattern example.
    refs = json.loads((data/'定制版型引用.json').read_text(encoding='utf-8'))
    ordinary = [{**r, '尺码':'定制', '定制标记':refs['版型'][r['版型']]['pdf_file']}
                for r in refs['发货匹配'] if '版型' in r]
    apply_pattern_references(data, ordinary)
    wranglers = [r for r in ordinary if r['车型'] == 'Jeep Wrangler']
    assert len(wranglers) == 2
    assert all(f"_{r['版本'][0]}DR_" in r['定制标记'] for r in wranglers)
    outbacks = [r for r in ordinary if r['车型'] == 'Subaru Outback']
    assert len(outbacks) == 1
    assert outbacks[0]['年份'] == '1995-2026'
    assert all(r['定制标记'] == 'Subaru Outback_485-145.pdf' and '跨代' in r['定制版型依据'] for r in outbacks)
    coopers = [r for r in ordinary if r['车型'] == 'MINI Cooper']
    assert {r['年份'] for r in coopers} == {'2002-2026', '2015-2024'}
    assert {r['版本']: r['定制标记'] for r in coopers} == {
        '2dr': 'MINI Cooper_2DR_32001426_390-125.pdf',
        '4dr': 'MINI Cooper_4DR_32001426_405-125.pdf',
    }
    assert '2002–2013' in next(r['定制版型依据'] for r in coopers if r['版本'].startswith('2dr'))
    early_mustang = next(r for r in ordinary if r['车型'] == 'Ford Mustang' and r['年份'] == '1984-2004')
    assert early_mustang['版本'] == ''
    assert early_mustang['定制标记'] == 'Ford Mustang_01036504_470-115.pdf'
    assert all(r['定制标记'] == '' or r['定制标记'].endswith('.pdf') for r in ordinary)
    assert all(r['尺码'] == '定制' for r in ordinary if r['定制标记'])
    assert all(r['尺码'] != '定制' for r in ordinary if not r['定制标记'])


def test_outback_sport_uses_exclusive_pattern():
    data = PROJECT / 'data'
    sport = {'车型': 'Subaru Outback Sport', '定制标记': ''}
    apply_pattern_references(data, [sport])
    assert sport['定制标记'] == 'Subaru Outback_SP_445-125.pdf'
    assert sport['尺码'] == '定制'
    with pytest.raises(ValueError, match='仅适用于车型 Subaru Outback Sport'):
        apply_pattern_references(data, [{**sport, '车型': 'Subaru Outback'}])


def test_campaign_years_preserve_gaps_and_vehicle_names():
    assert campaign_vehicle("Chevy El Camino 1964-1972/1978-1987 Reg Bed(6.5')")==('Chevy El Camino','1964-1972/1978-1987',"Reg Bed(6.5')")
    assert campaign_vehicle("Ford F-150 21-26 SuperCrew SB(5.5') Incl.Raptor")[1]=='2021-2026'
