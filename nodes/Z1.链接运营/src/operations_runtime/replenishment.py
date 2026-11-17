"""Campaign facts and SKU-level replenishment. No SKU-name vehicle inference."""
import csv
import hashlib
import json
import math
import re
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from operations import day, inside, number, read_csv


def table(path):
    d = json.loads(path.read_text(encoding='utf-8'))
    return [dict(zip(d['columns'], row)) for row in d['rows']]


def years(value):
    result = set()
    for token in re.findall(r'\d{4}(?:-\d{4})?', value):
        ends = list(map(int, token.split('-')))
        result.update(range(ends[0], ends[-1] + 1))
    return result


def canonical(text, aliases):
    text = text.lower()
    for old, new in aliases.items():
        text = text.replace(old.lower(), new.lower())
    text = re.sub(r'(?<!\d)(\d{2})-(\d{2})(?!\d)',
                  lambda m: '-'.join(str((1900 if int(x) > 30 else 2000) + int(x)) for x in m.groups()), text)
    text = re.sub(r'(\d+)\.0(?!\d)', r'\1', text)
    return re.sub(r'[^a-z0-9./-]', '', text)


def load_reports(data, config, asof):
    facts, seen = [], defaultdict(list)
    for report in config['报表']:
        path = inside(data, report['文件'])
        start, end = day(report['起日']), day(report['止日'])
        if start > end or end >= asof or start < day(config['上架日']):
            raise ValueError('报表区间必须完整且在补货日前，不得早于上架日')
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if report.get('SHA256') and digest != report['SHA256']:
            raise ValueError('已登记销量报表SHA256变化，请核对登记')
        totals, sums = [], defaultdict(Decimal)
        for line, row in enumerate(read_csv(path), 2):
            for field in ['广告订单', '直接订单', '广告销售额', '直接销售额']:
                value = number(row[field], '销售额' if '额' in field else '订单')
                if row['广告活动'].strip():
                    sums[field] += value
            if not row['广告活动'].strip():
                totals.append(row)
                continue
            activity = row['广告活动'].strip()
            key = (report['链接'], activity)
            if any(start <= b and end >= a for a, b in seen[key]):
                raise ValueError(f'广告活动统计区间重叠或重复：{activity}')
            seen[key].append((start, end))
            facts.append({**row, '链接': report['链接'], '统计起日': start.isoformat(),
                          '统计止日': end.isoformat(), '观察天数': str((end-start).days+1),
                          '订单量': str(Decimal(row['广告订单']) + Decimal(row['直接订单'])),
                          '销售额': str(Decimal(row['广告销售额']) + Decimal(row['直接销售额'])),
                          '来源': report['文件'], '来源行': str(line), '来源SHA256': digest})
        if len(totals) > 1 or any(Decimal(t[field]) != sums[field] for t in totals for field in sums):
            raise ValueError(f'销量汇总行与明细不一致：{path.name}')
    return facts


def trend(intervals, end, config):
    def total(days):
        start = end - timedelta(days=days-1)
        used = [(a,b,n) for a,b,n in intervals if a >= start and b <= end]
        covered = set()
        for a,b,_ in used:
            dates = {a + timedelta(days=i) for i in range((b-a).days+1)}
            if covered & dates:
                return None
            covered |= dates
        return sum(n for _,_,n in used) / days if len(covered) == days else None
    short, long = total(7), total(30)
    if short is None or long is None:
        return 1.0, '趋势待积累', short, long
    ratio = short / long - 1 if long else 0
    return 1 + config['系数'] * max(config['下界'], min(config['上界'], ratio)), '7日/30日完整窗口', short, long


def next_date(asof, config):
    first = day(config['首次补货日'])
    if asof <= first:
        return first
    return asof + timedelta(days=(config['后续星期']-asof.weekday()) % 7)


def calculate(data, full, listings, shipments, events, operating):
    config = json.loads((data / '补货规则.json').read_text(encoding='utf-8'))
    for weights in [config['权重'], config.get('短期权重', config['权重'])]:
        if len(weights) not in {4, 5} or any(not math.isfinite(w) or w < 0 for w in weights) or abs(sum(weights)-1) > 1e-9 or not weights[0] > weights[1] > weights[2]:
            raise ValueError('补货权重必须有限、非负、和为1，订单高于潜力、潜力高于车型销量')
    asof = day(operating['截至日期'])
    facts = load_reports(data, config, asof)
    mappings = read_csv(data / '广告活动映射.csv')
    reference_hashes = {}
    for m in mappings:
        if m.get('SKU参考文件'):
            ref = inside(data, m['SKU参考文件'])
            digest = hashlib.sha256(ref.read_bytes()).hexdigest()
            if digest != m['SKU参考SHA256']:
                raise ValueError('SKU参考SHA变化，须重新核对活动映射')
            candidates = [r for r in read_csv(ref) if r['Size'] == m['广告活动']]
            if len(candidates) != 1 or candidates[0]['SKU'] != m['SKU'] or candidates[0]['ASIN'] != m.get('ASIN'):
                raise ValueError('SKU参考Size、SKU或ASIN与活动映射不一致')
        if m.get('参考文件'):
            ref = inside(data, m['参考文件'])
            if ref not in reference_hashes:
                reference_hashes[ref] = hashlib.sha256(ref.read_bytes()).hexdigest()
            if reference_hashes[ref] != m['参考SHA256']:
                raise ValueError('车型参考SHA变化，须重新核对活动映射')
    mapping = {(r['链接'], r['广告活动']): r for r in mappings}
    if len(mapping) != len(mappings):
        raise ValueError('广告活动映射重复')
    stops = read_csv(data / '停发SKU.csv')
    stops = [r for r in stops if r['启用'] == '1' and day(r['生效日']) <= asof]
    stopsku = {r['SKU']: r['原因'] for r in stops}
    stopmodel = {r['车型']: r['原因'] for r in stops if not r['SKU']}
    listing_by_id = {r['SKU_NAME']: r for r in listings}
    audit, groups = [], defaultdict(list)
    for fact in facts:
        m = mapping.get((fact['链接'], fact['广告活动']))
        status = '未登记活动映射'
        if m:
            status = m['状态']
            if status == '已匹配' and not m.get('SKU参考文件') and (m['链接SKU'] not in listing_by_id or not m['SKU']):
                status = '链接SKU失效或缺实际SKU'
            if status == '已匹配' and not m.get('SKU参考文件') and m.get('核对标题') != listing_by_id[m['链接SKU']]['TITLE_NAME']:
                status = '上架标题变化，重新核对活动映射'
        fact['SKU'] = m['SKU'] if m else ''
        fact['ASIN'] = m.get('ASIN', '') if m else ''
        fact['匹配状态'] = status
        audit.append({'广告活动': fact['广告活动'], 'SKU': fact['SKU'], '匹配状态': status,
                      '依据': m['依据'] if m else '', '来源': fact['来源'],
                      **{k: m.get(k, '') if m else '' for k in ['参考任务','参考SKU','参考标题','参考文件','参考SHA256','ASIN','SKU匹配状态','SKU参考文件','SKU参考SHA256','SKU参考Size','车型依据状态']}})
        groups[(fact['链接'], fact['SKU'] or fact['广告活动'])].append((fact, m))
    apply_sales_inventory(shipments, events, facts, operating)
    owners = defaultdict(set)
    for (link, sku), entries in groups.items():
        for _, m in entries:
            if m and m['状态'] == '已匹配':
                for identity in json.loads(m['DIMENSION-ID']):
                    owners[(link, identity)].add(sku)
    results, eligible = [], []
    for (link, sku), entries in groups.items():
        f, m = entries[0]
        reason = stopsku.get(sku) or (stopmodel.get(m['车型']) if m else '')
        valid = all(x['匹配状态'] == '已匹配' for x,_ in entries)
        intervals = defaultdict(float)
        for x,_ in entries:
            intervals[(day(x['统计起日']), day(x['统计止日']))] += float(x['订单量'])
        spans = [(a,b,n) for (a,b),n in sorted(intervals.items())]
        # Same-period campaigns can be combined; partially overlapping windows cannot.
        overlap = any(a <= pb for (_,pb,_),(a,_,_) in zip(spans, spans[1:]))
        end = asof - timedelta(days=1)
        begin = max(day(config['上架日']), end - timedelta(days=29))
        window = [(a,b,n) for a,b,n in spans if a >= begin and b <= end]
        observed = sum((b-a).days+1 for a,b,_ in window)
        complete = not overlap and observed == (end-begin).days+1
        orders = sum(n for _,_,n in window)
        revenue = sum(float(x['销售额']) for x,_ in entries if day(x['统计起日']) >= begin and day(x['统计止日']) <= end)
        ids = set()
        for _, mm in entries:
            if mm and mm['DIMENSION-ID']:
                ids.update(json.loads(mm['DIMENSION-ID']))
        atoms = {r['DIMENSION-ID']: r for r in full if r['DIMENSION-ID'] in ids}
        market_ok = bool(ids) and set(atoms) == ids and all(r['市场潜力'] != '' and r['车型销量'] != '' for r in atoms.values())
        shared = any(len(owners[(link, identity)]) > 1 for identity in ids)
        potential = sum(float(r['市场潜力']) + float(r['销量潜力调整'] or 0) for r in atoms.values()) if market_ok else None
        if potential is not None and (not math.isfinite(potential) or potential < 0):
            raise ValueError('市场潜力必须为有限非负数')
        # A0 repeats MAKE+MODEL+structure lifetime totals across years/dimensions.
        volumes = {}
        for r in atoms.values():
            key = (r['MAKE'], r['MODEL'], r.get('结构', 'Pickup'))
            if key in volumes and volumes[key] != r['车型销量']:
                market_ok = False
            volumes[key] = r['车型销量']
        volume = sum(float(v) for v in volumes.values()) if market_ok else None
        if volume is not None and (not math.isfinite(volume) or volume < 0):
            raise ValueError('车型销量必须为有限非负数')
        factor, trend_state, d7, d30 = trend(spans, end, config['趋势'])
        reasons = []
        if not valid: reasons.append('活动映射待核对')
        if any(mm and mm.get('车型依据状态', '已匹配') != '已匹配' for _, mm in entries):
            reasons.append('车型配置或年份依据待核对')
        if shared: reasons.append('车型身份跨SKU重叠，需核对归属')
        if not market_ok: reasons.append('车型潜力/销量依据待核对')
        if not complete: reasons.append('观察区间不完整或重叠')
        row = {'链接': link, '批次': 'SKU汇总（不重复按批次补货）', 'SKU': f['SKU'],
               'ASIN': f.get('ASIN', ''), 'SKU匹配状态': f['匹配状态'],
               '来源批次': '；'.join(sorted({s['批次'] for s in shipments if s['链接'] == link and s['SKU'] == f['SKU']})),
               '广告活动': '；'.join(sorted({x['广告活动'] for x,_ in entries})),
               '补货日': next_date(asof, config).isoformat(), '截至日期': end.isoformat(),
               '观察起日': begin.isoformat(), '观察天数': str(observed), '订单量': str(orders),
               '销售额': str(revenue), '市场潜力': '' if potential is None else str(potential),
               '车型销量': '' if volume is None else str(volume), '趋势系数': str(factor), '趋势状态': trend_state,
               '7日日均': '' if d7 is None else str(d7), '30日日均': '' if d30 is None else str(d30),
               '综合权重': '', '基础日均需求': '', '目标库存': '', '建议发货量': '',
               '可用库存': '', '在途库存': '', '状态': '；'.join(reasons),
               '观察说明': '短观察期' if observed < 7 else '完整观察期',
               '计算口径': '广告与直接互不重叠相加；暂按一单一件；市场按身份去重',
               '停发原因': reason or ''}
        inventory_by_batch = {}
        for inv in events['库存']:
            if inv['链接'] == link and inv['SKU'] == f['SKU']:
                previous = inventory_by_batch.get(inv['批次'])
                if previous is None or inv['日期'] > previous['日期']:
                    inventory_by_batch[inv['批次']] = inv
        if inventory_by_batch:
            snapshots = inventory_by_batch.values()
            row['可用库存'] = str(sum(max(0, int(i['现货库存'])-int(i['预留库存'])) for i in snapshots))
            row['在途库存'] = str(sum(int(i['在途库存']) for i in inventory_by_batch.values()))
        results.append(row)
        clicks = sum(float(x.get('点击', '0')) for x,_ in entries
                     if day(x['统计起日']) >= begin and day(x['统计止日']) <= end)
        row['点击量'] = str(clicks)
        if reason:
            row.update(建议发货量='0', 状态='停发：'+reason)
        elif not reasons:
            eligible.append((row, [orders, potential, volume, revenue, clicks], factor, observed))
    for link in sorted({r['链接'] for r,_,_,_ in eligible}):
        cohort = [item for item in eligible if item[0]['链接'] == link]
        totals = [sum(v[i] for _,v,_,_ in cohort) for i in range(5)]
        short = min(n for _,_,_,n in cohort) < config.get('短观察期天数', 0)
        weights = config.get('短期权重', config['权重']) if short else config['权重']
        weights = weights + [0] if len(weights) == 4 else weights
        active = sum(w for w,t in zip(weights, totals) if t > 0)
        total_daily = sum(v[0]/max(n, config.get('短观察期天数', n)) for _,v,_,n in cohort)
        for row, values, factor, observed in cohort:
            contributions = [w*v/t/active if t > 0 and active else 0 for w,v,t in zip(weights,values,totals)]
            score = sum(contributions)
            for label,value in zip(['订单贡献','潜力贡献','车型销量贡献','销售额贡献','点击贡献'], contributions):
                row[label] = str(round(value,8))
            row['权重阶段'] = '短观察期' if short else '正常观察期'
            row['有效权重'] = str(weights)
            row['样本折减'] = str(min(1, float(row['观察天数']) / config.get('短观察期天数', float(row['观察天数']))))
            daily = total_daily * score
            model_target = math.ceil(daily * factor * sum(operating[k] for k in ['生产运输天数','补货覆盖天数','安全库存天数']))
            actual_daily = values[0] / observed
            protected_daily = max(actual_daily, daily * factor)
            protection_days = max(operating['生产运输天数'], operating.get('入库前最低保障天数', 45))
            minimum_stock = math.ceil(protected_daily * protection_days)
            target = max(model_target, minimum_stock)
            row.update(综合权重=str(round(score,8)), 基础日均需求=str(round(daily,6)), 目标库存=str(target))
            row.update(实际日均订单=str(round(actual_daily,6)),
                       保障日均需求=str(round(protected_daily,6)),
                       入库前保障天数=str(protection_days), 入库前最低库存=str(minimum_stock),
                       模型目标库存=str(model_target),
                       目标库存口径='取模型目标与入库前销量保障下限的较大值；总发货量输入不改变目标库存')
            batches = [s for s in shipments if s['链接'] == link and s['SKU'] == row['SKU'] and s['状态'] == '已发货']
            invs = []
            for s in batches:
                candidates = [i for i in events['库存'] if all(i[k] == s[k] for k in ['链接','批次','SKU'])]
                if candidates:
                    invs.append(max(candidates, key=lambda i:i['日期']))
            if not batches or len(invs) != len(batches):
                row['状态'] = '缺库存快照'
            elif any((asof-day(i['日期'])).days > operating['库存最大滞后天数'] for i in invs):
                row['状态'] = '库存快照过期'
            else:
                available = sum(max(0,int(i['现货库存'])-int(i['预留库存'])) for i in invs)
                transit = sum(int(i['在途库存']) for i in invs)
                row.update(可用库存=str(available), 在途库存=str(transit))
                row['入库前缺口'] = str(max(0, minimum_stock-available))
                row['当前库存可售天数'] = str(round(available/protected_daily, 1)) if protected_daily else ''
                row['入库前保障状态'] = '需提前补足库存' if available < minimum_stock else '现货可覆盖入库前销量'
                unresolved = any(r['链接'] == link and r['SKU'] == row['SKU'] and int(r['星级']) <= 3 and r['处理状态'] != '已解决' for r in events['差评'])
                if unresolved and operating['未解决差评暂停建议']:
                    row['状态'] = '差评待处理，补货需人工复核'
                else:
                    carton = operating['装箱件数']
                    row.update(建议发货量=str(math.ceil(max(0,target-available-transit)/carton)*carton), 状态='可供人工决策')
    return facts, results, audit


def apply_sales_inventory(shipments, events, facts, operating):
    """Roll the explicitly confirmed shipment forward using supplied order facts."""
    for link, shipped_on in operating.get('发货库存推算', {}).items():
        for shipment in shipments:
            if shipment['链接'] != link or shipment['状态'] != '已发货' or shipment.get('发货日期') != shipped_on:
                continue
            key = {k: shipment[k] for k in ['链接', '批次', 'SKU']}
            snapshots = [r for r in events['库存'] if all(r[k] == v for k, v in key.items())]
            if any(not r.get('库存依据') and r['日期'] >= shipped_on for r in snapshots):
                continue
            sales = [r for r in facts if r['链接'] == link and r['SKU'] == shipment['SKU']
                     and r['匹配状态'] == '已匹配' and r['统计起日'] >= shipped_on]
            if not sales:
                continue
            orders = sum(int(r['订单量']) for r in sales)
            events['库存'][:] = [r for r in events['库存'] if not all(r[k] == v for k, v in key.items())]
            events['库存'].append({**key, '日期': operating['截至日期'],
                '现货库存': str(max(0, int(shipment['发货数量']) - orders)),
                '预留库存': '0', '在途库存': '0',
                '来源': shipment['来源'], '来源行': shipment['来源行'],
                '库存依据': f'用户确认无补货；{shipped_on}实发数量减已提供累计订单，暂按一单一件',
                '原发货数量': shipment['发货数量'], '已扣订单量': str(orders),
                '销量统计起日': min(r['统计起日'] for r in sales),
                '销量统计止日': max(r['统计止日'] for r in sales),
                '销量来源': '；'.join(sorted({r['来源'] for r in sales})),
                '库存说明': '按已提供销量推算；缺少日期的销量未计入扣减'})
