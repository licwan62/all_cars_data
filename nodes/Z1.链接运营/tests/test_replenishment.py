import csv
import json
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / 'src/operations_runtime'))
import replenishment as rp


def write(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)


def fixture(tmp):
    cfg = json.loads((PROJECT / 'data/补货规则.json').read_text(encoding='utf-8'))
    cfg['权重'] = [.65,.25,.08,.02]
    cfg.pop('短期权重', None)
    cfg.pop('短观察期天数', None)
    cfg['报表'] = [{'文件':'sales.csv','链接':'皮卡','起日':'2026-11-10','止日':'2026-11-14'}]
    (tmp/'补货规则.json').write_text(json.dumps(cfg), encoding='utf-8')
    write(tmp/'sales.csv', [{'广告活动':'Car','广告订单':'5','直接订单':'3','广告销售额':'500','直接销售额':'300'},
                           {'广告活动':'','广告订单':'5','直接订单':'3','广告销售额':'500','直接销售额':'300'}])
    write(tmp/'广告活动映射.csv', [{'链接':'皮卡','广告活动':'Car','SKU':'renamed','链接SKU':'listing','车型':'A B',
          'DIMENSION-ID':'["id"]','状态':'已匹配','依据':'fixture','核对标题':'Car'}])
    write(tmp/'停发SKU.csv', [{'SKU':'renamed','车型':'A B','启用':'0','原因':'尺码不合适','生效日':'2026-11-15'}])
    full = [{'DIMENSION-ID':'id','MAKE':'A','MODEL':'B','YEAR':'2020','车型销量':'100','市场潜力':'10','销量潜力调整':'0'}]
    listings = [{'SKU_NAME':'listing','TITLE_NAME':'Car'}]
    shipments = [{'链接':'皮卡','SKU':'renamed','批次':'1','状态':'已发货'}]
    events = {'库存':[],'差评':[]}
    op = json.loads((PROJECT/'data/经营规则.json').read_text(encoding='utf-8'))
    op['截至日期'] = '2026-11-15'
    return cfg, full, listings, shipments, events, op


def test_real_export_reconciles_and_stops():
    data = PROJECT/'data'
    cfg=json.loads((data/'补货规则.json').read_text(encoding='utf-8'))
    facts=rp.load_reports(data,cfg,date(2026,11,16))
    assert len(facts)==108
    assert sum(float(r['订单量']) for r in facts)==16
    assert round(sum(float(r['销售额']) for r in facts),2)==1535.84
    assert sum(float(r['点击']) for r in facts)==56
    assert all(r['观察天数']=='6' for r in facts)
    assert all(r['统计起日']=='2026-11-10' and r['统计止日']=='2026-11-15' for r in facts)
    assert {r['来源'] for r in facts}=={'链接/皮卡/销量/26.11.15-salse.csv'}
    mappings=rp.read_csv(data/'广告活动映射.csv')
    stopped={r['SKU'] for r in rp.read_csv(data/'停发SKU.csv')}
    assert len(stopped)==9
    assert all(r['SKU'] in stopped for r in mappings if 'El Camino' in r['广告活动'])
    assert all(r['SKU'] in stopped for r in mappings
               if any(version in r['广告活动'].lower() for version in ['drw', 'raptor']))


def test_target_missing_inventory_and_rounding(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    facts,rows,_=rp.calculate(tmp_path,full,ls,ss,ev,op)
    assert rows[0]['目标库存']=='144'  # 8 / 5 * 90
    assert rows[0]['建议发货量']==''
    assert rows[0]['趋势系数']=='1.0'
    ev['库存']=[{'链接':'皮卡','SKU':'renamed','批次':'1','日期':'2026-11-15','现货库存':'10','预留库存':'2','在途库存':'20'}]
    op['装箱件数']=12
    row=rp.calculate(tmp_path,full,ls,ss,ev,op)[1][0]
    assert row['建议发货量']=='120'
    ev['差评']=[{'链接':'皮卡','SKU':'renamed','星级':'1','处理状态':'待处理'}]
    assert rp.calculate(tmp_path,full,ls,ss,ev,op)[1][0]['建议发货量']==''


def test_confirmed_august_shipment_rolls_forward_with_cumulative_orders():
    shipment = {'链接':'皮卡', '批次':'august', 'SKU':'renamed', '状态':'已发货',
                '发货日期':'2026-08-20', '发货数量':'10', '来源':'shipment.csv', '来源行':'2'}
    facts = [{'链接':'皮卡', 'SKU':'renamed', '匹配状态':'已匹配', '订单量':'4',
              '统计起日':'2026-11-10', '统计止日':'2026-11-15', '来源':'cumulative.csv'}]
    operating = {'截至日期':'2026-11-16', '发货库存推算':{'皮卡':'2026-08-20'}}
    events = {'库存':[]}
    rp.apply_sales_inventory([shipment], events, facts, operating)
    rp.apply_sales_inventory([shipment], events, facts, operating)
    assert len(events['库存']) == 1
    assert events['库存'][0]['现货库存'] == '6'
    assert events['库存'][0]['已扣订单量'] == '4'
    assert events['库存'][0]['日期'] == '2026-11-16'
    events['库存'] = [{**{k:shipment[k] for k in ['链接','批次','SKU']},
                       '日期':'2026-11-16', '现货库存':'5', '预留库存':'0', '在途库存':'0'}]
    rp.apply_sales_inventory([shipment], events, facts, operating)
    assert events['库存'][0]['现货库存'] == '5'


def test_stop_overrides_missing_data(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    rows=rp.read_csv(tmp_path/'停发SKU.csv');rows[0]['启用']='1';write(tmp_path/'停发SKU.csv',rows)
    result=rp.calculate(tmp_path,[],ls,ss,ev,op)[1][0]
    assert result['建议发货量']=='0' and result['停发原因']=='尺码不合适'


def test_sku_stop_keeps_other_version_of_same_model_active(tmp_path):
    _,full,listings,shipments,events,operating=fixture(tmp_path)
    stops=rp.read_csv(tmp_path/'停发SKU.csv')
    stops[0]['启用']='1'
    write(tmp_path/'停发SKU.csv',stops)
    mappings=rp.read_csv(tmp_path/'广告活动映射.csv')
    mappings.append({**mappings[0],'广告活动':'Other','SKU':'other-version',
                     '链接SKU':'other-listing','核对标题':'Other'})
    write(tmp_path/'广告活动映射.csv',mappings)
    sales=rp.read_csv(tmp_path/'sales.csv')
    sales.insert(1,{**sales[0],'广告活动':'Other'})
    sales[-1].update(广告订单='10',直接订单='6',广告销售额='1000',直接销售额='600')
    write(tmp_path/'sales.csv',sales)
    listings.append({'SKU_NAME':'other-listing','TITLE_NAME':'Other'})
    rows=rp.calculate(tmp_path,full,listings,shipments,events,operating)[1]
    assert {r['SKU']:r['停发原因'] for r in rows}=={'renamed':'尺码不合适','other-version':''}


def test_overlap_and_total_mismatch(tmp_path):
    cfg,*_=fixture(tmp_path)
    cfg['报表']*=2
    with pytest.raises(ValueError,match='重叠'):rp.load_reports(tmp_path,cfg,date(2026,11,15))
    cfg['报表']=cfg['报表'][:1]
    rows=rp.read_csv(tmp_path/'sales.csv');rows[-1]['直接订单']='4';write(tmp_path/'sales.csv',rows)
    with pytest.raises(ValueError,match='汇总'):rp.load_reports(tmp_path,cfg,date(2026,11,15))


def test_trend_and_schedule():
    cfg={'系数':0.3,'下界':-0.5,'上界':1.0}
    end=date(2026,12,10)
    spans=[(end-timedelta(days=i),end-timedelta(days=i),10 if i<7 else 1) for i in range(30)]
    assert rp.trend(spans,end,cfg)[0]==1.3
    assert rp.trend(spans[:7],end,cfg)[0]==1
    zero=[(a,b,0) for a,b,_ in spans]
    assert rp.trend(zero,end,cfg)[0]==1
    schedule={'首次补货日':'2026-11-15','后续星期':4}
    assert rp.next_date(date(2026,11,15),schedule)==date(2026,11,15)
    assert rp.next_date(date(2026,11,16),schedule)==date(2026,11,20)


def test_changed_title_blocks_inference(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    ls[0]['TITLE_NAME']='Other car'
    facts,rows,_=rp.calculate(tmp_path,full,ls,ss,ev,op)
    assert '变化' in facts[0]['匹配状态'] and rows[0]['目标库存']==''


def test_aliases_do_not_collapse_year_gaps():
    assert rp.years('1959-1960/1973-1977')=={1959,1960,1973,1974,1975,1976,1977}
    assert rp.canonical('Chevy El Camino',{'Chevy':'Chevrolet'})==rp.canonical('Chevrolet El Camino',{})


def test_weighted_allocation_and_shared_identity(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    sales=rp.read_csv(tmp_path/'sales.csv')[:1]
    sales.append({'广告活动':'Other','广告订单':'0','直接订单':'0','广告销售额':'0','直接销售额':'0'})
    write(tmp_path/'sales.csv',sales)
    mappings=rp.read_csv(tmp_path/'广告活动映射.csv')
    mappings.append({**mappings[0], '广告活动':'Other','SKU':'second','链接SKU':'listing2','核对标题':'Other','DIMENSION-ID':'["id2"]'})
    write(tmp_path/'广告活动映射.csv',mappings)
    ls.append({'SKU_NAME':'listing2','TITLE_NAME':'Other'})
    full.append({**full[0],'DIMENSION-ID':'id2','MODEL':'C'})
    rows=rp.calculate(tmp_path,full,ls,ss,ev,op)[1]
    assert float(rows[0]['综合权重'])==pytest.approx(.835)
    assert float(rows[1]['综合权重'])==pytest.approx(.165)
    assert sum(float(r['基础日均需求']) for r in rows)==pytest.approx(1.6)
    mappings[1]['DIMENSION-ID']='["id"]';write(tmp_path/'广告活动映射.csv',mappings)
    rows=rp.calculate(tmp_path,full,ls,ss,ev,op)[1]
    assert all('重叠' in r['状态'] and r['目标库存']=='' for r in rows)


def test_inventory_batches_do_not_duplicate_demand(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    ss.append({**ss[0],'批次':'2'})
    ev['库存']=[{'链接':'皮卡','SKU':'renamed','批次':b,'日期':'2026-11-15','现货库存':'10','预留库存':'0','在途库存':'0'} for b in ['1','2']]
    rows=rp.calculate(tmp_path,full,ls,ss,ev,op)[1]
    assert len(rows)==1 and rows[0]['建议发货量']=='124'


def test_model_volume_is_not_repeated_across_years(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    full.append({**full[0],'DIMENSION-ID':'id2','YEAR':'2021'})
    mapping=rp.read_csv(tmp_path/'广告活动映射.csv')
    mapping[0]['DIMENSION-ID']='["id","id2"]';write(tmp_path/'广告活动映射.csv',mapping)
    row=rp.calculate(tmp_path,full,ls,ss,ev,op)[1][0]
    assert row['车型销量']=='100.0'
    assert row['市场潜力']=='20.0'


def test_reference_bytes_must_match_mapping(tmp_path):
    _,full,ls,ss,ev,op=fixture(tmp_path)
    (tmp_path/'reference.csv').write_text('changed',encoding='utf-8')
    mappings=rp.read_csv(tmp_path/'广告活动映射.csv')
    mappings[0].update(参考文件='reference.csv',参考SHA256='wrong')
    write(tmp_path/'广告活动映射.csv',mappings)
    with pytest.raises(ValueError,match='参考SHA'):
        rp.calculate(tmp_path,full,ls,ss,ev,op)


def test_real_sku_reference_covers_campaigns_without_name_inference():
    data=PROJECT/'data'
    reference=rp.read_csv(data/'参考/皮卡sku-to-size.csv')
    mappings=rp.read_csv(data/'广告活动映射.csv')
    by={r['Size']:r for r in reference}
    assert len(reference)==len(by)==len(mappings)==108
    for m in mappings:
        assert (m['SKU'],m['ASIN'])==(by[m['广告活动']]['SKU'],by[m['广告活动']]['ASIN'])
    m=next(m for m in mappings if m['广告活动']=="Chevy Silverado 25/3500HD 2020-2026 Crew SB(6.8')")
    assert m['SKU']=='TO-BK_FOR_F150_SCR_B65_Y0926_PK-XXL'
    assert m['车型']=='Chevy Silverado 25/3500HD'


def test_direct_sku_reference_is_independent_of_listing_title(tmp_path):
    import hashlib
    _,full,ls,ss,ev,op=fixture(tmp_path)
    ref=tmp_path/'sku.csv'
    write(ref,[{'SKU':'renamed','Size':'Car','ASIN':'B123'}])
    mappings=rp.read_csv(tmp_path/'广告活动映射.csv')
    mappings[0].update(SKU参考文件='sku.csv',SKU参考SHA256=hashlib.sha256(ref.read_bytes()).hexdigest(),ASIN='B123')
    write(tmp_path/'广告活动映射.csv',mappings)
    facts,rows,_=rp.calculate(tmp_path,full,[],ss,ev,op)
    assert facts[0]['匹配状态']=='已匹配' and rows[0]['目标库存']=='144'
    mappings[0]['ASIN']='wrong';write(tmp_path/'广告活动映射.csv',mappings)
    with pytest.raises(ValueError,match='ASIN'):
        rp.calculate(tmp_path,full,[],ss,ev,op)


def test_short_observation_reduces_forecast_and_counts_clicks(tmp_path):
    cfg,full,ls,ss,ev,op=fixture(tmp_path)
    cfg.update(短观察期天数=14,短期权重=[.35,.30,.20,.02,.13])
    (tmp_path/'补货规则.json').write_text(json.dumps(cfg),encoding='utf-8')
    sales=rp.read_csv(tmp_path/'sales.csv')
    for row in sales:row['点击']='20'
    write(tmp_path/'sales.csv',sales)
    row=rp.calculate(tmp_path,full,ls,ss,ev,op)[1][0]
    assert row['点击量']=='20.0'
    assert row['模型目标库存']=='52'
    assert row['入库前最低库存']=='72'
    assert row['目标库存']=='72'
    assert row['权重阶段']=='短观察期'
    assert float(row['样本折减'])==pytest.approx(5/14)
    assert float(row['点击贡献'])==pytest.approx(.13)


def test_lead_time_stock_floor_uses_observed_sales_without_sample_discount(tmp_path):
    cfg,full,ls,ss,ev,op=fixture(tmp_path)
    cfg.update(短观察期天数=14,短期权重=[.35,.30,.20,.02,.13])
    (tmp_path/'补货规则.json').write_text(json.dumps(cfg),encoding='utf-8')
    ev['库存']=[{'链接':'皮卡','SKU':'renamed','批次':'1','日期':'2026-11-15',
                 '现货库存':'3','预留库存':'0','在途库存':'100'}]
    row=rp.calculate(tmp_path,full,ls,ss,ev,op)[1][0]
    assert row['入库前最低库存']=='72'  # 8 orders / 5 days * 45 days
    assert row['目标库存']=='72'
    assert row['入库前缺口']=='69'  # Transit has no confirmed earlier arrival date.
    assert row['当前库存可售天数']=='1.9'
    assert row['建议发货量']=='0'
    assert row['入库前保障状态']=='需提前补足库存'
