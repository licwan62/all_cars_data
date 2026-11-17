import csv
import importlib.util
import json
import re
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('operations', PROJECT / 'src/operations_runtime/operations.py')
op = importlib.util.module_from_spec(spec)
spec.loader.exec_module(op)


def config():
    cfg = json.loads((PROJECT / 'data/经营规则.json').read_text(encoding='utf-8'))
    cfg['截至日期'] = '2026-11-15'
    return cfg


def shipment():
    return {'链接': '皮卡', '批次': '001', 'SKU': '0001', '发货日期': '2026-11-09', '发货数量': '100', '状态': '已发货'}


def events():
    key = {k: shipment()[k] for k in op.KEY}
    return {'销量': [{**key, '日期': f'2026-11-{d:02}', '销量': '2', '退货量': '0'} for d in range(9, 16)],
            '库存': [{**key, '日期': '2026-11-15', '现货库存': '10', '预留库存': '2', '在途库存': '20'}], '差评': [], '关键词': []}


def write(path, columns, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=columns); w.writeheader(); w.writerows(rows)


def test_complete_window_and_carton_rounding():
    cfg = config(); cfg['装箱件数'] = 12
    result = op.summarize([shipment()], events(), cfg)[0]
    assert result['目标库存'] == '180'
    assert result['建议发货量'] == '156'  # ceil((180 - (10 - 2) - 20) / 12) * 12
    assert result['SKU'] == '0001'


def test_superseded_campaign_report_is_excluded_from_daily_sales(tmp_path):
    source = tmp_path / '链接/皮卡/销量/old.csv'
    write(source, ['广告活动', '广告订单'], [{'广告活动': 'Car', '广告订单': '8'}])
    (tmp_path / '补货规则.json').write_text(json.dumps({
        '报表': [], '历史报表': [{'文件': '链接/皮卡/销量/old.csv'}]
    }), encoding='utf-8')
    assert op.load_events(tmp_path, [], op.day('2026-11-16'))['销量'] == []


def test_latest_shipment_is_confirmed_current_inventory():
    cfg=config()
    cfg.update(库存口径='上一波发货量', 发货库存基准日='2026-11-15')
    latest={**shipment(),'来源':'facts.csv','来源行':'2'}
    earlier={**latest,'批次':'old','发货日期':'2026-11-01','发货数量':'999'}
    e=events();e['库存']=[]
    op.apply_shipment_inventory([earlier,latest],e,cfg)
    assert sum(int(r['现货库存']) for r in e['库存'])==100
    assert {r['日期'] for r in e['库存']}=={'2026-11-15'}
    op.apply_shipment_inventory([earlier,latest],e,cfg)
    assert len(e['库存'])==2
    assert op.summarize([latest],e,cfg)[0]['建议发货量']=='80'


def test_missing_day_is_not_zero():
    e = events(); e['销量'].pop()
    assert op.summarize([shipment()], e, config())[0]['建议发货量'] == ''


def test_zero_sales_explicitly_produces_zero_suggestion():
    e = events()
    for r in e['销量']: r['销量'] = '0'
    assert op.summarize([shipment()], e, config())[0]['建议发货量'] == '0'


def test_latest_snapshot_not_sum_and_staleness():
    e = events(); e['库存'].insert(0, {**e['库存'][0], '日期': '2026-11-14', '现货库存': '999'})
    assert op.summarize([shipment()], e, config())[0]['可用库存'] == '8'
    e['库存'].pop()
    assert op.summarize([shipment()], e, config())[0]['建议发货量'] == ''


def test_review_hold_and_no_missing_data_zero():
    e = events(); e['差评'] = [{**{k: shipment()[k] for k in op.KEY}, '星级': '2', '处理状态': '待处理'}]
    assert op.summarize([shipment()], e, config())[0]['建议发货量'] == ''
    result = op.summarize([shipment()], {k: [] for k in e}, config())[0]
    assert result['窗口销量'] == result['可用库存'] == result['建议发货量'] == ''


def test_duplicate_daily_exports_rejected(tmp_path):
    row = events()['销量'][0]
    for name in ['a', 'b']: write(tmp_path / '批次' / name / '销量.csv', op.SCHEMAS['销量'], [row])
    with pytest.raises(ValueError, match='重复'):
        op.load_events(tmp_path, [shipment()], op.day('2026-11-15'))


@pytest.mark.parametrize('change', [{'SKU': 'unknown'}, {'日期': '2026-11-16'}, {'日期': '2026-11-08'}, {'销量': 'NaN'}, {'销量': '-1'}, {'销量': '1.5'}])
def test_invalid_events_rejected(tmp_path, change):
    row = {**events()['销量'][0], **change}
    write(tmp_path / '批次/a/销量.csv', op.SCHEMAS['销量'], [row])
    with pytest.raises(ValueError): op.load_events(tmp_path, [shipment()], op.day('2026-11-15'))


def test_keyword_zero_denominators_remain_unknown():
    result = op.keyword_metrics([{'点击': '0', '曝光': '0', '花费': '10', '订单': '0', '销售额': '0'}])[0]
    assert result['ACOS'] == result['CTR'] == result['CPC'] == ''
    assert result['ROAS'] == '0.000000'


def test_actual_imports_preserve_all_batches():
    rows = op.load_shipments(PROJECT / 'data')
    assert {r['链接'] for r in rows} == op.LINKS
    regular = [r for r in rows if r['链接'] == '普通车']
    assert len({r['批次'] for r in regular}) == 2
    shipped = [r for r in regular if r['状态'] == '已发货']
    planned = [r for r in regular if r['状态'] != '已发货']
    assert len(shipped) == 59 and len(planned) == 100
    assert {r['发货日期'] for r in shipped} == {'2026-10-27'}
    assert sum(int(r['发货数量']) for r in shipped) == 916
    assert all(not r['发货日期'] for r in planned)
    assert {r['发货时间'] for r in shipped} == {'2026-10-27'}
    assert {r['发货时间'] for r in planned} == {''}
    with (PROJECT / 'data/模板/发货.csv').open(encoding='utf-8-sig', newline='') as stream:
        columns = next(csv.reader(stream))
    for source in {r['来源'] for r in regular}:
        first_row = op.read_shipment(PROJECT / 'data' / source)[0]
        assert [c for c in first_row if c != '版本'] == ['批次' if c == '链接' else '定制标记' if c == '定制版型' else c for c in columns]
        assert first_row['批次'] == '普通车'
    assert sum(int(r['发货数量']) for r in planned) == 916
    assert all(max(map(int, re.findall(r'\d{4}', r['年份']))) >= 1990 for r in planned)
    pickup_plan = [r for r in rows if r['批次'] == '皮卡-20261118-补货']
    assert len(pickup_plan) == 44
    assert sum(int(r['发货数量']) for r in pickup_plan) == 90
    assert all(not r['版本'].strip() for r in pickup_plan)
    assert all(r['发货类型'] == '新发货' and r['状态'] == '待确认' and '/待确认/' in r['来源']
               for r in planned)
    assert all(not r['SKU'] and 3 <= int(r['发货数量']) <= 25 for r in planned)
    e = {k: [] for k in events()}
    op.apply_shipment_inventory(regular, e, config())
    assert sum(int(r['现货库存']) for r in e['库存']) == 916
    assert min(int(r['现货库存']) - int(r['预留库存']) for r in e['库存']) == 8
    assert all(r['建议发货量'] == '' and '发货事实待确认' in r['状态']
               for r in op.summarize(planned, e, config()))


def test_link_purpose_event_layout(tmp_path):
    row = events()['销量'][0]
    path = tmp_path / '链接/皮卡/销量/2026-11-09.csv'
    write(path, op.SCHEMAS['销量'], [row])
    assert len(op.load_events(tmp_path, [shipment()], op.day('2026-11-15'))['销量']) == 1
    write(path, op.SCHEMAS['销量'], [{**row, '链接': '老车'}])
    with pytest.raises(ValueError, match='所在目录'):
        op.load_events(tmp_path, [shipment()], op.day('2026-11-15'))


def test_unshipped_directory_cannot_be_registered_as_shipped(tmp_path):
    cols = ['批次', '链接', '发货日期', '状态', '格式', '文件']
    write(tmp_path / '批次登记.csv', cols, [{'批次': '001', '链接': '皮卡', '发货日期': '2026-11-09',
          '状态': '已发货', '格式': 'standard', '文件': '链接/皮卡/发货/未发出/a.csv'}])
    with pytest.raises(ValueError, match='未发出目录'):
        op.load_shipments(tmp_path)


def test_path_escape_rejected(tmp_path):
    with pytest.raises(ValueError): op.inside(tmp_path, '../outside.csv')


def test_same_review_cannot_count_across_batches(tmp_path):
    a = shipment(); b = {**a, '批次': '002'}
    rows = [{**{k: r[k] for k in op.KEY}, '日期': '2026-11-10', '评论ID': 'R1', '星级': '2', '原因': '尺寸', '处理状态': '待处理', '备注': ''} for r in [a, b]]
    write(tmp_path / '批次/a/差评.csv', op.SCHEMAS['差评'], rows)
    with pytest.raises(ValueError, match='重复'):
        op.load_events(tmp_path, [a, b], op.day('2026-11-15'))
