"""普通车发货链接分析：承接 D1 身份及供货尺码，不重新分配数量。"""
import sys
from pathlib import Path
import pandas as pd

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[3]
sys.path.insert(0, str(ROOT / 'lib'))
from artifact_batch import RunBatch
from vehicle_doors import door_groups


def years(value):
    result = set()
    for part in str(value).split('/'):
        ends = part.split('-')
        a, b = int(ends[0]), int(ends[-1])
        if a > b:
            raise ValueError('年份倒序')
        result.update(range(a, b + 1))
    return result


def regular_fields(shipment, identity):
    from model_identity import promote_model
    if '版本' not in shipment:
        shipment = shipment.assign(版本='')
    shipment = shipment.copy()
    for idx, row in shipment.iterrows():
        col = '车型' if '车型' in shipment else 'MODEL'
        shipment.loc[idx, col], shipment.loc[idx, '版本'] = promote_model(row[col], row['版本'], ['2dr','Raptor'])
    if '车型' not in shipment:
        return shipment
    catalog = {f'{make} {model}': (make, model)
               for make, model in identity[['MAKE', 'MODEL']].drop_duplicates().itertuples(index=False, name=None)}
    keys = [catalog.get(vehicle, ('', vehicle)) for vehicle in shipment['车型']]
    return (shipment.drop(columns=['批次', '车型'], errors='ignore')
            .rename(columns={'年份': 'YEAR', '发货数量': '发货量'})
            .assign(MAKE=[make for make, _ in keys], MODEL=[model for _, model in keys]))


def analyze(shipment, identity, full):
    shipment = regular_fields(shipment, identity)
    if shipment.duplicated(['MAKE', 'MODEL', 'YEAR', '尺码', '版本']).any():
        raise ValueError('发货业务键重复')
    qty = pd.to_numeric(shipment['发货量'], errors='raise')
    if (qty < 0).any() or (qty % 1 != 0).any():
        raise ValueError('发货量必须为非负整数')
    if full['DIMENSION-ID'].duplicated().any():
        raise ValueError('上游身份重复')
    listing, evidence = [], []
    for number, (_, row) in enumerate(shipment.iterrows(), 1):
        mask = identity['评估类别'].eq('普通车')
        supply_size = '' if row['尺码'] == '定制' else row['尺码']
        for col in ['MAKE', 'MODEL']:
            mask &= identity[col].eq(row[col])
        if supply_size:
            mask &= identity['供货尺码'].eq(supply_size)
        doors = door_groups(row['MODEL'], row['版本'], row['结构'])
        shipment_years = years(row['YEAR'])
        custom_pattern = row['尺码'] == '定制' and str(row.get('定制标记', '')).lower().endswith('.pdf')
        if len(doors) == 1 and identity.loc[mask, '门数分组'].ne('').any():
            mask &= identity['门数分组'].eq(next(iter(doors)))
            mask.loc[mask] = identity.loc[mask, 'YEAR'].map(lambda value: bool(years(value) & shipment_years))
        elif custom_pattern:
            mask &= identity['YEAR'].map(lambda value: bool(years(value) & shipment_years))
        else:
            mask &= identity['YEAR'].eq(row['YEAR'])
        ids = identity.loc[mask, 'DIMENSION-ID']
        facts = full[full['DIMENSION-ID'].isin(ids)]
        if (doors or custom_pattern) and not facts.empty:
            facts = facts[facts['YEAR'].map(lambda value: bool(years(value) & shipment_years))]
            ids = ids[ids.isin(facts['DIMENSION-ID'])]
        if facts.empty or len(facts) != len(ids):
            name = ' | '.join(str(row[c]) for c in ['MAKE', 'MODEL', '版本', '结构', 'YEAR', '尺码'])
            listing.append({'发货行': number, 'SKU名称': name, '消费者名称': name,
                            '适配车型': f"{row['MAKE']} {row['MODEL']}".strip(), **row.to_dict(),
                            '审核状态': '待确认：当前车型身份与历史发货单不一致',
                            '源记录数': len(facts), '年份缺口': '', '原始自动尺码': '',
                            '灰度调整记录数': '', '最大长-MM': '', '最大宽-MM': '', '最大高-MM': ''})
            continue
        missing = shipment_years - set().union(*(years(v) for v in facts['YEAR']))
        status = '待确认定制尺码' if not supply_size else '待确认年份缺口' if missing else '通过'
        model = f"{row['MAKE']} {row['MODEL']}"
        name = ' | '.join(v for v in [model, row['版本'], row['结构'], row['YEAR']] if v)
        sku = name + ' | ' + (supply_size or '定制待确认')
        listing.append({'发货行': number, 'SKU名称': sku, '消费者名称': name,
                        '适配车型': model, **row.to_dict(), '审核状态': status,
                        '源记录数': len(facts), '年份缺口': '/'.join(map(str, sorted(missing))),
                        '原始自动尺码': '；'.join(sorted(set(facts['自动尺码']))),
                        '灰度调整记录数': int((facts['自动尺码'] != supply_size).sum()),
                        **{f'最大{label}-MM': pd.to_numeric(facts[col], errors='raise').max()
                           for label, col in [('长', 'L-MM'), ('宽', 'W-MM'), ('高', 'H-MM')]}})
        for _, fact in facts.iterrows():
            evidence.append({'发货行': number, 'SKU名称': sku, '供货尺码': supply_size,
                             **{c: fact[c] for c in ['DIMENSION-ID', 'MAKE', 'MODEL', '版本', '结构', 'YEAR', '自动尺码', 'L-MM', 'W-MM', 'H-MM']}})
    result = pd.DataFrame(listing)
    if result['SKU名称'].duplicated().any():
        raise ValueError('SKU名称重复')
    assert result['发货量'].astype(int).sum() == qty.sum()
    return result, pd.DataFrame(evidence)


def main():
    with RunBatch.create(PROJECT / 'artifacts', 'regular-first-shipment-analysis', data_dir=PROJECT / 'data') as batch:
        identity = pd.read_csv(batch.input(ROOT / 'nodes/Z1.链接运营/output/发货评估身份映射.csv'), keep_default_na=False)
        full = pd.read_csv(batch.input(ROOT / 'nodes/A0.尺码计算/output/US/全量/全量表.csv'), keep_default_na=False)
        listings, evidences = [], []
        registry = pd.read_csv(PROJECT / 'data/批次登记.csv', keep_default_na=False)
        regular = registry[(registry['链接'] == '普通车') & registry['格式'].isin(['legacy-regular', 'unified-v1', 'unified-xlsx-v1'])]
        from operations import read_shipment
        for row in regular.to_dict('records'):
            label = row['批次']
            shipment = pd.DataFrame(read_shipment(PROJECT / 'data' / row['文件']))
            shipment = shipment.drop(columns=['差评标记'], errors='ignore')
            listing, evidence = analyze(shipment, identity, full)
            listing.insert(0, '批次', label)
            listing.insert(1, '发货状态', row['状态'])
            evidence.insert(0, '批次', label)
            listings.append(listing); evidences.append(evidence)
        listing = pd.concat(listings, ignore_index=True)
        evidence = pd.concat(evidences, ignore_index=True)
        pending = listing[listing['审核状态'] != '通过']
        summary = listing.groupby(['发货状态', '尺码', '审核状态'], dropna=False, sort=False).agg(链接数=('SKU名称', 'count'), 单据数量=('发货量', 'sum')).reset_index()
        for name, table in [('上架链接明细.csv', listing), ('链接适配依据.csv', evidence), ('尺码发货核对.csv', summary), ('待确认清单.csv', pending)]:
            table.to_csv(batch.output(name), index=False, encoding='utf-8-sig')
        batch_statuses = '\n'.join(
            f"- {r['批次']}：{r['状态']}" + (f"（{r['发货日期']}）" if r['发货日期'] else '')
            for r in regular.to_dict('records'))
        report = f"# 普通车发货单审核\n\n共 {len(listing)} 条，原单数量 {listing['发货量'].astype(int).sum()}；适配待确认 {len(pending)} 条。\n\n{batch_statuses}\n\n发货实绩以已发货批次为准，平台SKU及来源见批次台账。\n"
        batch.output('链接分析报告.md').write_text(report, encoding='utf-8')
        batch.finish({'links': len(listing), 'quantity': int(qty_total(listing)), 'pending': len(pending)}, publish_to=PROJECT / 'output')
        print(report)


def qty_total(frame):
    return frame['发货量'].astype(int).sum()


if __name__ == '__main__':
    main()
