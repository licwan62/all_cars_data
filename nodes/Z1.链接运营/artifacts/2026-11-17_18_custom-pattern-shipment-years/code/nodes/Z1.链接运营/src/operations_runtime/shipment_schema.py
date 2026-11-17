"""One shipment contract for intake, business display and CSV exports."""
import json
import re
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'lib'))
from model_identity import promote_model

from operations import read_csv

SHIPMENT_COLUMNS = ['批次', 'SKU', '车型', '版本', '结构', '年份', '尺码', '定制标记', '发货类型', '发货数量', '发货时间']
SHIPMENT_EXPORT_COLUMNS = ['链接' if c == '批次' else '定制版型' if c == '定制标记' else c for c in SHIPMENT_COLUMNS]
SHIPMENT_EXPORT_COLUMNS.remove('版本')
LEGACY_SHIPMENT_COLUMNS = SHIPMENT_COLUMNS[1:]
LEGACY_SHIPMENT_COLUMNS_WITHOUT_TYPE = [column for column in LEGACY_SHIPMENT_COLUMNS if column != '发货类型']
PATTERN_MATCH_FIELDS = ['车型', '年份', '版本', '结构']


def shipment_display(row):
    """No version column in new documents; retain residual restrictions explicitly."""
    result = dict(row)
    result['车型'], version = promote_model(row.get('车型', ''), row.get('版本', ''), ['2dr', 'Raptor'])
    structure = row.get('结构', '')
    if version and '适配限制：' not in structure:
        structure += '；适配限制：' + version
    result['结构'] = structure
    return result


def shipment_export_row(row):
    row = shipment_display(row)
    return [row.get({'链接':'批次', '定制版型':'定制标记'}.get(c,c), '') for c in SHIPMENT_EXPORT_COLUMNS]


def apply_pattern_references(data, shipments):
    references = json.loads((data / '定制版型引用.json').read_text(encoding='utf-8'))
    patterns = references['版型']
    matches = {tuple(entry[k] for k in PATTERN_MATCH_FIELDS): entry for entry in references['发货匹配']}
    exclusive = {pattern['专用车型']: pattern for pattern in patterns.values() if '专用车型' in pattern}
    exclusive_owner = {pattern['pdf_file']: model for model, pattern in exclusive.items()}
    for row in shipments:
        mark = row['定制标记']
        model = row['车型']
        if mark in exclusive_owner and exclusive_owner[mark] != model:
            raise ValueError(f"版型 {mark} 仅适用于车型 {exclusive_owner[mark]}，发货单车型为 {model}")
        if model in exclusive:
            pattern = exclusive[model]
            row['尺码'] = '定制'
            row['定制标记'] = pattern['pdf_file']
            row['定制版型依据'] = pattern['版型依据']
            continue
        match = matches.get(tuple(row[k] for k in PATTERN_MATCH_FIELDS), {})
        if mark.lower().endswith('.pdf'):
            row['尺码'] = '定制'
            if match.get('版型依据') and mark == patterns[match['版型']]['pdf_file']:
                row['定制版型依据'] = match['版型依据']
            continue
        row['定制标记'] = ''
        if mark in {'是', '待确认'}:
            row['尺码'] = '定制'
        if mark == '是' and '版型' in match:
            row['定制标记'] = patterns[match['版型']]['pdf_file']
        elif '候选版型' in match and (mark == '是' or (not mark and row['尺码'] in {'', '定制'})):
            row['尺码'] = '定制'
            candidates = '；'.join(patterns[key]['pdf_file'] for key in match['候选版型'])
            row['定制版型待核对'] = f"{match['待核对依据']} 候选：{candidates}"
        elif mark in {'是', '待确认'}:
            row['定制版型待核对'] = '原发货单有定制标记，当前缺对应版型文件的核对依据。'


def apply_pattern_years(data, shipments):
    """Planned custom shipments use the matched drawing's recorded year range.

    Selection weights/identities remain based on the original dimension group.
    Historical actuals and patterns without a recorded range are never expanded.
    """
    references = json.loads((data / '定制版型引用.json').read_text(encoding='utf-8'))
    by_file = {pattern['pdf_file']: pattern for pattern in references['版型'].values()}
    for row in shipments:
        if row.get('状态') == '已发货':
            continue
        mark = row.get('定制标记', row.get('定制版型', ''))
        if not mark:
            continue
        pattern = by_file.get(mark)
        if pattern is None:
            raise ValueError(f'定制年份回写缺已登记版型：{mark}')
        value = pattern.get('适配年份', '')
        if not value:
            row['定制年份待核对'] = '版型未标注年份；保留原发货范围，尚非版型适配年份结论。'
            continue
        if not re.fullmatch(r'\d{4}(?:-\d{4})?(?:/\d{4}(?:-\d{4})?)*', value):
            raise ValueError(f'定制版型适配年份格式错误：{mark}')
        for part in value.split('/'):
            endpoints = part.split('-')
            if int(endpoints[0]) > int(endpoints[-1]):
                raise ValueError(f'定制版型适配年份倒序：{mark}')
        owner = pattern.get('年份车型', '')
        model, _ = promote_model(row.get('车型', ''), row.get('版本', ''), ['2dr', 'Raptor'])
        normalized_owner, _ = promote_model(owner, '', ['2dr', 'Raptor'])
        if owner and model != normalized_owner:
            raise ValueError(f'定制年份车型不一致：{mark} 不属于 {model}')
        if row['年份'] != value:
            row.setdefault('尺寸组原年份', row['年份'])
        row['年份'] = value
        row['年份口径'] = '匹配定制版型适配年份'
        row['定制年份依据'] = pattern['年份依据']


def campaign_vehicle(title):
    """Keep the advertised year intervals and configuration, including discontinuities."""
    match = re.search(r'\b(?:19|20)\d{2}\b|\b\d{2}-\d{2}\b', title)
    if not match:
        return title, '', ''
    model = title[:match.start()].strip()
    year_match = re.match(r'[\d/-]+', title[match.start():])
    value = year_match.group()
    intervals = []
    for segment in value.split('/'):
        endpoints = segment.split('-')
        expanded = [str((1900 if int(y) > 30 else 2000) + int(y)) if len(y) == 2 else y for y in endpoints]
        intervals.append('-'.join(expanded))
    return model, '/'.join(intervals), title[match.start()+len(value):].strip()


def enrich_shipments(data, shipments, listings):
    mappings = read_csv(data / '广告活动映射.csv')
    by_sku = {r['SKU']: r for r in mappings if r['SKU']}
    # Historical shipment sizes come from the original workbook's declared physical SKU.
    import pandas as pd
    workbook = data / '链接/皮卡/发货/已发出/发货单明细.xlsx'
    sizes = {}
    if workbook.exists():
        frame = pd.read_excel(workbook, sheet_name='上架明细', dtype=str).fillna('')
        sizes = dict(zip(frame['SKU_NAME'], frame['PHYSICAL_SKU']))
    legacy_mapping = {r['SKU_NAME']: r['workbook_sku'] for r in read_csv(data / '链接/皮卡/上架/SKU上架映射.csv')}
    for row in shipments:
        row.setdefault('发货时间', row['发货日期'])
        for field in SHIPMENT_COLUMNS:
            row.setdefault(field, '')
        if row['车型'] and not row['年份']:
            model, years, _ = campaign_vehicle(row['车型'])
            row['车型'], row['年份'] = model, years
        if row['链接'] == '皮卡' and row['SKU'] in by_sku:
            mapping = by_sku[row['SKU']]
            model, years, structure = campaign_vehicle(mapping['广告活动'])
            row['车型'] = row['车型'] or model
            row['年份'] = row['年份'] or years
            row['结构'] = row['结构'] or ('Pickup；' + structure)
            if not row['版本']:
                labels = ['Raptor', 'Lightning', 'TrailBoss', 'DRW', 'Longhorn', 'RHO', 'TRX']
                row['版本'] = '；'.join(label for label in labels if label.lower() in mapping['广告活动'].lower())
            size = sizes.get(legacy_mapping.get(row['SKU'], ''))
            if size and not row['尺码']:
                row['尺码'] = size
                row['尺码依据'] = '原发货工作簿上架明细的PHYSICAL_SKU原值'
            row['车型依据'] = '用户指定sku-to-size的Size及广告活动映射'
    apply_pattern_references(data, shipments)
    apply_pattern_years(data, shipments)
    for row in shipments:
        missing = [field for field in ['SKU', '车型', '结构', '年份', '尺码'] if not row[field]]
        if row.get('定制版型待核对'):
            missing.append('定制版型')
        elif row['定制标记'] and '尺码' in missing:
            missing.remove('尺码')
        row['发货字段待确认'] = '、'.join(missing)
    return shipments


def enrich_plan_rows(rows, shipments, listings, mappings):
    """Plan sizes use current supply mappings, while historical shipments retain original sizes."""
    by_sku = {(r['链接'],r['SKU']): r for r in shipments if r['状态'] == '已发货'}
    by_batch = {(r['链接'], r['批次'], r['SKU'], r['来源行']): r for r in shipments}
    listing_by_id = {r['SKU_NAME']: r for r in listings}
    campaign_by_sku = {r['SKU']:r for r in mappings if r['SKU']}
    for row in rows:
        sku_key = (row['链接'], row['SKU'])
        source = by_batch.get((row['链接'], row['批次'], row['SKU'], row.get('来源行'))) or by_sku.get(sku_key, {})
        for field in ['车型','版本','结构','年份','尺码','定制标记']:
            row[field] = source.get(field,'')
        recorded_type = source.get('发货类型') if source.get('状态') != '已发货' else ''
        row['发货类型'] = recorded_type or ('补货' if sku_key in by_sku else '新发货')
        if row.get('广告活动'):
            mapping = campaign_by_sku.get(row['SKU'], {})
            listing = listing_by_id.get(mapping.get('链接SKU'))
            if listing and row['尺码'] != '定制':
                row['尺码'] = listing['PHYSICAL_SKU']
                row['计划尺码依据'] = '当前上架物理尺码'
        missing = [k for k in ['SKU', '车型', '结构', '年份', '尺码'] if not row[k]]
        if source.get('定制版型待核对'):
            row['定制版型待核对'] = source['定制版型待核对']
            missing.append('定制版型')
        elif row['定制标记'] and '尺码' in missing:
            missing.remove('尺码')
        if source.get('定制版型依据'):
            row['定制版型依据'] = source['定制版型依据']
        for field in ['尺寸组原年份', '年份口径', '定制年份依据', '定制年份待核对']:
            if source.get(field):
                row[field] = source[field]
        row['发货字段待确认'] = '、'.join(missing)
