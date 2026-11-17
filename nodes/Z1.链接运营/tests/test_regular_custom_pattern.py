import importlib.util
import sys
from pathlib import Path

import pandas as pd

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT.parents[1] / 'lib'))
spec = importlib.util.spec_from_file_location('regular_custom_pattern', PROJECT / 'src/link_engines/regular.py')
regular = importlib.util.module_from_spec(spec)
spec.loader.exec_module(regular)


def test_one_custom_pattern_spans_automatic_size_groups():
    identity = pd.DataFrame([
        {'DIMENSION-ID': 'early', 'MAKE': 'Subaru', 'MODEL': 'Outback', '评估类别': '普通车',
         'YEAR': '1995-2019', '门数分组': '', '供货尺码': 'YM'},
        {'DIMENSION-ID': 'late', 'MAKE': 'Subaru', 'MODEL': 'Outback', '评估类别': '普通车',
         'YEAR': '2020-2026', '门数分组': '', '供货尺码': 'YL'},
    ])
    full = identity.assign(版本='', 结构='Wagon', 自动尺码=['YM', 'YL'],
                           **{'L-MM': [4800, 4850], 'W-MM': [1800, 1850], 'H-MM': [1650, 1680]})
    shipment = pd.DataFrame([{'MAKE': 'Subaru', 'MODEL': 'Outback', 'YEAR': '1995-2026',
        '版本': '', '结构': 'Hatchback；Wagon', '尺码': '定制',
        '定制标记': 'Subaru Outback_485-145.pdf', '发货量': '15'}])
    listing, evidence = regular.analyze(shipment, identity, full)
    assert len(listing) == 1
    assert listing.iloc[0]['发货量'] == '15'
    assert listing.iloc[0]['年份缺口'] == ''
    assert set(evidence['DIMENSION-ID']) == {'early', 'late'}
    listing, _ = regular.analyze(shipment.assign(尺码='YM', 定制标记=''), identity, full)
    assert listing.iloc[0]['审核状态'] == '待确认：当前车型身份与历史发货单不一致'
