"""Deterministic, batch-attributed operating ledger; missing observations are not zero."""
import csv
import json
import math
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

LINKS = {'皮卡', '老车', '普通车'}
KEY = ['链接', '批次', 'SKU']
SCHEMAS = {
    '发货': KEY + ['发货日期', '发货数量'],
    '销量': KEY + ['日期', '销量', '退货量'],
    '库存': KEY + ['日期', '现货库存', '预留库存', '在途库存'],
    '差评': KEY + ['日期', '评论ID', '星级', '原因', '处理状态', '备注'],
    '关键词': KEY + ['日期', '广告活动', '广告组', '关键词', '匹配方式', '搜索词', '币种', '曝光', '点击', '花费', '订单', '销售额'],
}
NUMBERS = {'销量', '退货量', '现货库存', '预留库存', '在途库存', '发货数量', '曝光', '点击', '花费', '订单', '销售额'}


def read_csv(path):
    with Path(path).open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames):
            raise ValueError(f'表头为空或重复：{path}')
        rows = list(reader)
        if any(None in r or any(v is None for v in r.values()) for r in rows):
            raise ValueError(f'CSV行宽错误：{path}')
        return rows


def read_shipment(path):
    """Read original Excel cached facts without evaluating or rewriting external links."""
    path = Path(path)
    if path.suffix.lower() != '.xlsx':
        rows = read_csv(path)
    else:
        from datetime import datetime
        from openpyxl import load_workbook
        workbook = load_workbook(path, read_only=True, data_only=True)
        try:
            if len(workbook.worksheets) != 1:
                raise ValueError('发货工作簿须只有一个工作表')
            values = iter(workbook.active.values)
            columns = next(values)
            if not all(isinstance(c, str) and c for c in columns) or len(set(columns)) != len(columns):
                raise ValueError('发货工作簿表头为空或重复')
            rows = []
            for row in values:
                if all(v is None for v in row):
                    continue
                rows.append({key: value.date().isoformat() if isinstance(value, datetime)
                             else str(value) if value is not None else ''
                             for key, value in zip(columns, row)})
        finally:
            workbook.close()
    aliases = {'链接': '批次', '定制版型': '定制标记'}
    normalized = []
    for row in rows:
        if any(old in row and new in row for old, new in aliases.items()):
            raise ValueError('发货单新旧表头不能同时出现')
        # Optional full pickup description is a display column, not an intake field.
        result = {aliases.get(key, key): value for key, value in row.items() if key != '皮卡车型'}
        # New ten-column documents carry remaining fitment restrictions in structure.
        if list(result) == ['批次','SKU','车型','结构','年份','尺码','定制标记','发货类型','发货数量','发货时间']:
            structure, marker, restriction = result.get('结构', '').partition('；适配限制：')
            result['结构'] = structure
            result = {k: result.get(k, '') for k in ['批次','SKU','车型','版本','结构','年份','尺码','定制标记','发货类型','发货数量','发货时间']}
            result['版本'] = restriction if marker else ''
        if path.suffix.lower() == '.xlsx' and result.get('发货类型') == '新发':
            result['发货类型'] = '新发货'
        normalized.append(result)
    return normalized


def number(value, field):
    try:
        n = Decimal(str(value))
    except InvalidOperation:
        raise ValueError(f'{field}不是数字：{value}') from None
    if not n.is_finite() or n < 0 or (field not in {'花费', '销售额'} and n != int(n)):
        raise ValueError(f'{field}必须为非负有限数字，件数须整数：{value}')
    return n


def day(value):
    parsed = date.fromisoformat(value)
    if parsed.isoformat() != value:
        raise ValueError('日期必须为YYYY-MM-DD')
    return parsed


def inside(data, name):
    path = (data / name).resolve()
    path.relative_to(data.resolve())
    return path


def load_shipments(data, *, link=None, state=None):
    rows, registrations = [], read_csv(data / '批次登记.csv')
    rule_file = data / '发货单规则.json'
    contract = json.loads(rule_file.read_text(encoding='utf-8')) if rule_file.exists() else {}
    new_minimum = contract.get('新发货最低件数', 1)
    if type(new_minimum) is not int or new_minimum < 1:
        raise ValueError('新发货最低件数必须为正整数')
    seen_batches, seen_files = set(), set()
    for batch in registrations:
        if (link is not None and batch['链接'] != link) or (state is not None and batch['状态'] != state):
            continue
        if not batch['批次'] or batch['批次'] in seen_batches or batch['链接'] not in LINKS:
            raise ValueError('批次重复、为空或链接无效')
        seen_batches.add(batch['批次'])
        if batch['状态'] not in {'已发货', '已确认', '待确认', '计划', '未发出'}:
            raise ValueError('批次状态无效')
        path = inside(data, batch['文件'])
        if '已废弃' in path.parts:
            raise ValueError('已废弃发货单不得登记为当前批次')
        if '未发出' in path.parts and batch['状态'] != '未发出':
            raise ValueError('未发出目录只能登记未发出状态')
        if batch['状态'] == '未发出' and '未发出' not in path.parts:
            raise ValueError('未发出批次须放入未发出目录')
        for status in ('待确认', '已确认'):
            if (status in path.parts and batch['状态'] != status
                    or batch['状态'] == '已确认' and '已确认' not in path.parts):
                raise ValueError('发货单目录与确认状态不一致')
        if path in seen_files:
            raise ValueError('同一发货文件不能登记为多个批次')
        seen_files.add(path)
        if batch['格式'] == 'unified-xlsx-v1' and path.suffix.lower() != '.xlsx':
            raise ValueError('unified-xlsx-v1须引用Excel原单')
        for i, source in enumerate(read_shipment(path), 2):
            shipment_type = source.get('发货类型', '')
            if batch['格式'] == 'legacy-facts':
                sku, qty, shipped = source['SKU_NAME'], source['发货数量'], source['发货日期']
            elif batch['格式'] == 'legacy-regular':
                sku = source.get('SKU', '')
                qty, shipped = source['发货量'], batch['发货日期']
            elif batch['格式'] == 'standard':
                if any(source[k] != batch[k] for k in ['链接', '批次']):
                    raise ValueError('发货文件与批次登记不一致')
                sku, qty, shipped = source['SKU'], source['发货数量'], source['发货日期']
            elif batch['格式'] in {'unified-v1', 'unified-xlsx-v1'}:
                from shipment_schema import LEGACY_SHIPMENT_COLUMNS, LEGACY_SHIPMENT_COLUMNS_WITHOUT_TYPE, SHIPMENT_COLUMNS
                supported_columns = (SHIPMENT_COLUMNS, LEGACY_SHIPMENT_COLUMNS, LEGACY_SHIPMENT_COLUMNS_WITHOUT_TYPE)
                if contract.get('字段') != SHIPMENT_COLUMNS or list(source) not in supported_columns:
                    raise ValueError('统一发货单字段必须与当前模板或旧版九列、十列一致')
                if '批次' in source and source['批次'] != batch['链接']:
                    raise ValueError('发货单批次须为皮卡、老车或普通车，并与批次登记中的链接一致')
                custom = source['定制标记']
                if (custom not in contract['旧定制标记']
                        and (not custom.lower().endswith('.pdf') or any(c in custom for c in '/\\:'))):
                    raise ValueError('统一发货单定制标记应为 PDF 文件名或留空')
                if ('发货类型' in source and shipment_type not in contract['发货类型']
                        and (shipment_type or batch['状态'] != '已发货')):
                    raise ValueError('统一发货单的发货类型必须为补货或新发货')
                sku, qty = source['SKU'], source['发货数量']
                shipped = source['发货时间'] if batch['状态'] == '已发货' else ''
                if source['发货时间']:
                    day(source['发货时间'])
            else:
                raise ValueError('不支持的发货格式')
            if not sku.strip() and (batch['状态'] != '待确认' or '待确认' not in path.parts):
                raise ValueError('缺SKU的发货单须登记待确认并放入待确认目录')
            sku = sku if sku.strip() else ''
            quantity = number(qty, '发货数量')
            if batch['状态'] != '已发货' and shipment_type == '新发货' and 0 < quantity < new_minimum:
                raise ValueError(f"新发货每个 SKU 至少 {new_minimum} 件：{batch['文件']} 第 {i} 行")
            if batch['状态'] != '已发货' and shipped:
                raise ValueError('未确认实发的单据不能含实际发货日期')
            if shipped:
                day(shipped)
                if batch['发货日期'] and shipped != batch['发货日期']:
                    raise ValueError('行发货日期与批次登记不一致')
            if batch['状态'] == '已发货' and not shipped:
                raise ValueError('已发货批次必须提供实际发货日期')
            row = {'链接': batch['链接'], '批次': batch['批次'], 'SKU': sku,
                   '发货日期': shipped, '发货数量': qty, '状态': batch['状态'], '发货类型': shipment_type,
                   '身份状态': '原始SKU' if sku else '待同事确认SKU',
                   '来源': batch['文件'], '来源行': str(i)}
            row.update(车型=source.get('车型') or ' '.join(filter(None, [source.get('MAKE'),source.get('MODEL')])),
                       版本=source.get('版本',''), 结构=source.get('结构',''),
                       年份=source.get('年份', source.get('YEAR','')), 尺码=source.get('尺码',''),
                       定制标记=source.get('定制标记',''), 发货时间=source.get('发货时间',shipped))
            rows.append(row)
    keys = [tuple(r[k] for k in KEY) for r in rows if r['SKU']]
    if len(keys) != len(set(keys)):
        raise ValueError('同批次SKU重复；拆批或先核对来源')
    return rows


def load_events(data, shipments, asof):
    known = {tuple(r[k] for k in KEY): r for r in shipments if r['SKU']}
    events = {name: [] for name in SCHEMAS if name != '发货'}
    seen = {name: set() for name in events}
    registered = {inside(data, r['文件']) for r in read_csv(data / '批次登记.csv')} if (data / '批次登记.csv').exists() else set()
    report_config = data / '补货规则.json'
    reports = json.loads(report_config.read_text(encoding='utf-8')) if report_config.exists() else {}
    campaign_reports = {inside(data, r['文件']) for r in reports.get('报表', []) + reports.get('历史报表', [])}
    paths = [(path, path.stem, None) for path in (data / '批次').rglob('*.csv')]
    for category in ['皮卡', '老车', '普通']:
        for kind in events:
            paths.extend((path, kind, '普通车' if category == '普通' else category)
                         for path in (data / '链接' / category / kind).rglob('*.csv'))
    for path, kind, category in sorted(paths):
        if path.resolve() in campaign_reports:
            continue  # Validated by the interval-aware campaign reader, not daily SKU loader.
        if kind == '发货':
            if path.resolve() not in registered:
                raise ValueError(f'发货文件未登记：{path}')
            continue  # Registered separately, never counted by discovery.
        if kind not in events:
            raise ValueError(f'批次目录出现未知CSV类型：{path}')
        for line, row in enumerate(read_csv(path), 2):
            if set(row) != set(SCHEMAS[kind]):
                raise ValueError(f'{path}:{line}字段必须与模板一致')
            key = tuple(row[k] for k in KEY)
            if category and row['链接'] != category:
                raise ValueError('经营文件链接与所在目录不一致')
            if key not in known:
                raise ValueError(f'{path}:{line}未知批次/SKU；先登记发货来源')
            observed = day(row['日期'])
            if observed > asof:
                raise ValueError(f'{path}:{line}数据晚于截至日期')
            fact = known[key]
            if fact['状态'] != '已发货' or observed < day(fact['发货日期']):
                raise ValueError('经营事件只能归属已发货批次且不得早于发货日期')
            for field in NUMBERS & row.keys():
                number(row[field], field)
            unique = (*key, row['日期'])
            if kind == '差评':
                if not row['评论ID'].strip() or not 1 <= number(row['星级'], '星级') <= 5:
                    raise ValueError('评论ID或星级无效')
                unique = (row['链接'], row['评论ID'])  # One review cannot be attributed twice.
                if row['处理状态'] not in {'待处理', '处理中', '已解决'}:
                    raise ValueError('差评处理状态无效')
            if kind == '关键词':
                if not row['币种'].strip() or not row['关键词'].strip():
                    raise ValueError('关键词和币种不能为空')
                if number(row['点击'], '点击') > number(row['曝光'], '曝光'):
                    raise ValueError('点击不能大于曝光')
                unique += tuple(row[k] for k in ['广告活动', '广告组', '关键词', '匹配方式', '搜索词', '币种'])
            if unique in seen[kind]:
                raise ValueError(f'{kind}重复记录，禁止重复导入：{unique}')
            seen[kind].add(unique)
            events[kind].append({**row, '来源': path.relative_to(data).as_posix(), '来源行': str(line)})
    return events


def apply_shipment_inventory(shipments, events, config):
    """Use the user-confirmed latest shipment as inventory at a fixed baseline date."""
    if config.get('库存口径') != '上一波发货量':
        return
    baseline = day(config['发货库存基准日'])
    grouped = defaultdict(list)
    for row in shipments:
        if row['状态'] == '已发货' and day(row['发货日期']) <= baseline:
            grouped[(row['链接'], row['SKU'])].append(row)
    for rows in grouped.values():
        latest = max(row['发货日期'] for row in rows)
        for row in rows:
            if any(all(inv[k] == row[k] for k in KEY) and day(inv['日期']) >= baseline for inv in events['库存']):
                continue
            events['库存'].append({**{k: row[k] for k in KEY}, '日期': baseline.isoformat(),
                '现货库存': row['发货数量'] if row['发货日期'] == latest else '0',
                '预留库存': '0', '在途库存': '0', '来源': row['来源'], '来源行': row['来源行'],
                '库存依据': '用户确认上一波发货量为当前库存' if row['发货日期'] == latest else '旧批次不重复计入当前库存'})


def summarize(shipments, events, config):
    asof = day(config['截至日期'])
    for name in ['销量窗口天数', '最少观察天数', '生产运输天数', '补货覆盖天数', '安全库存天数', '装箱件数', '库存最大滞后天数']:
        if not isinstance(config[name], int) or isinstance(config[name], bool) or config[name] < (1 if name in {'销量窗口天数', '最少观察天数', '装箱件数'} else 0):
            raise ValueError(f'经营规则参数无效：{name}')
    if config['最少观察天数'] > config['销量窗口天数']:
        raise ValueError('最少观察天数不能超过销量窗口')
    grouped = {name: defaultdict(list) for name in events}
    for name, rows in events.items():
        for row in rows:
            grouped[name][tuple(row[k] for k in KEY)].append(row)
    summary = []
    for shipment in shipments:
        key = tuple(shipment[k] for k in KEY)
        if shipment['发货日期'] and day(shipment['发货日期']) > asof and shipment['状态'] == '已发货':
            raise ValueError('已发货日期晚于截至日期')
        start = asof - timedelta(days=config['销量窗口天数'] - 1)
        if shipment['发货日期']:
            start = max(start, day(shipment['发货日期']))
        sales = [r for r in grouped['销量'][key] if start <= day(r['日期']) <= asof]
        expected = max(0, (asof - start).days + 1)
        units = sum(int(r['销量']) for r in sales)
        returns = sum(int(r['退货量']) for r in sales)
        inventory = sorted(grouped['库存'][key], key=lambda r: r['日期'])
        inv = inventory[-1] if inventory else None
        reviews = [r for r in grouped['差评'][key] if int(r['星级']) <= 3]
        unresolved = sum(r['处理状态'] != '已解决' for r in reviews)
        reasons = []
        if shipment['状态'] != '已发货':
            reasons.append('未发出，不计算补货建议' if shipment['状态'] == '未发出' else '发货事实待确认')
        if len(sales) != expected or len(sales) < config['最少观察天数']:
            reasons.append('销量观察不完整（零销量日也需填0）')
        if inv is None:
            reasons.append('缺库存快照')
        elif (asof - day(inv['日期'])).days > config['库存最大滞后天数']:
            reasons.append('库存快照过期')
        if config['未解决差评暂停建议'] and unresolved:
            reasons.append('差评待处理，补货需人工复核')
        net = max(units - returns, 0)
        daily = Decimal(net) / len(sales) if sales else None
        available = max(int(inv['现货库存']) - int(inv['预留库存']), 0) if inv else None
        position = available + int(inv['在途库存']) if inv else None
        days = config['生产运输天数'] + config['补货覆盖天数'] + config['安全库存天数']
        target = math.ceil(daily * days) if daily is not None and not reasons else None
        recommend = math.ceil(max(0, target - position) / config['装箱件数']) * config['装箱件数'] if target is not None else None
        summary.append({**{k: shipment[k] for k in KEY}, '截至日期': asof.isoformat(), '批次状态': shipment['状态'],
                        '来源行': shipment.get('来源行', ''),
                        '发货数量': shipment['发货数量'], '观察起日': start.isoformat(), '观察天数': str(len(sales)),
                        '应有天数': str(expected), '窗口销量': str(units) if sales else '', '窗口退货': str(returns) if sales else '',
                        '日均净销量': str(round(daily, 4)) if daily is not None else '',
                        '库存日期': inv['日期'] if inv else '', '可用库存': str(available) if inv else '',
                        '在途库存': inv['在途库存'] if inv else '', '目标库存': str(target) if target is not None else '',
                        '建议发货量': str(recommend) if recommend is not None else '',
                        '差评数': str(len(reviews)), '未解决差评': str(unresolved),
                        '差评数据状态': '已录入' if grouped['差评'][key] else '未提供（不代表没有差评）',
                        '关键词记录数': str(len(grouped['关键词'][key])),
                        '状态': '；'.join(reasons) or '可供人工决策', '计算口径': '批次库存独立归属；市场潜力不代替实际销量'})
    return summary


def keyword_metrics(rows):
    results = []
    for row in rows:
        clicks, views, spend, orders, revenue = (Decimal(row[k]) for k in ['点击', '曝光', '花费', '订单', '销售额'])
        ratio = lambda a, b: str(round(a / b, 6)) if b else ''
        results.append({**row, 'CTR': ratio(clicks, views), 'CPC': ratio(spend, clicks),
                        'CVR': ratio(orders, clicks), 'ACOS': ratio(spend, revenue), 'ROAS': ratio(revenue, spend)})
    return results
