"""Exercise the exact allocation function embedded in the standalone ERP page."""
import json
import subprocess
from pathlib import Path


def test_total_allocation_balances_stock_instead_of_scaling_one_positive_gap():
    project = Path(__file__).resolve().parents[1]
    html = (project / 'src/operations_runtime/operations.html').read_text(encoding='utf-8')
    allocation = html[html.index('function allocateInventory('):html.index('async function refresh()')]
    identity = html[html.index('function key('):html.index('function scopeKey(')]
    script = identity + allocation + """
const rows = [
  {SKU:'a',综合权重:0.5,可用库存:3,趋势系数:1,建议发货量:8,目标库存:10},
  {SKU:'b',综合权重:0.3,可用库存:3,趋势系数:1,建议发货量:0,目标库存:5},
  {SKU:'c',综合权重:0.2,可用库存:3,趋势系数:1,建议发货量:0,目标库存:4}
];
console.log(JSON.stringify({
  capped:allocateShipment(300,rows),
  spread:allocateShipment(13,rows),
  exact:allocateShipment(8,rows),
  zero:allocateShipment(0,rows),
  small:allocateShipment(1,rows),
  newOnly:allocateShipment(5,rows.map(r=>({...r,最低发货数量:3}))),
  tooFewForNew:allocateShipment(2,[{...rows[0],最低发货数量:3},rows[1]]),
  upperLimit:finalAmount({...rows[0],状态:'可供人工决策'})
}));
"""
    script = "const target=null, plan={'[null,\"a\",null]':50};\n" + script
    result = subprocess.run(['node', '-e', script], capture_output=True, text=True, check=True)
    values = json.loads(result.stdout)
    assert values['capped'] == [10, 5, 4]
    assert values['spread'] == [8, 3, 2]
    assert values['exact'] == [8, 0, 0]
    assert values['zero'] == [0, 0, 0]
    assert sum(values['small']) == 1
    assert sorted(values['newOnly']) == [0, 0, 5]
    assert values['tooFewForNew'] == [0, 2]
    assert values['upperLimit'] == 10


def test_shipment_export_groups_by_link_and_sku_confirmation():
    project = Path(__file__).resolve().parents[1]
    html = (project / 'src/operations_runtime/operations.html').read_text(encoding='utf-8')
    columns = html.split('const shipmentColumns = ', 1)[1].split(';', 1)[0]
    identity = html[html.index('function key('):html.index('function scopeKey(')]
    exporter = html[html.index('function shipmentCsvRow('):html.index("$('allocate').onclick")]
    script = f'const shipmentColumns = {columns};\n' + identity + exporter + """
let target=null, plan={};
const known={链接:'普通车',SKU:'0007',批次:'a',车型:'Example A',状态:'可供人工决策',建议发货量:'2',发货类型:'补货'};
const pending={链接:'普通车',SKU:'',批次:'b',车型:'Example B',批次状态:'待确认',来源行:'2',发货类型:'新发货'};
const another={...pending,车型:'Example C',来源行:'3'};
const pickup={...known,链接:'皮卡',SKU:'0001'};
const vintage={...known,链接:'老车',SKU:'0002'};
const confirmed={...pending,SKU:'0008',批次状态:'已确认'};
plan[key(pending)]=3;
plan[key(another)]=4;
plan[key(confirmed)]=5;
console.log(JSON.stringify(Object.fromEntries(shipmentSheets([known,pending,another,pickup,vintage,confirmed], '2026-11-20'))));
"""
    result = subprocess.run(['node', '-e', script], capture_output=True, text=True, encoding='utf-8', check=True)
    sheets = json.loads(result.stdout)
    assert set(sheets) == {'26.11.20-普通车补货发货单.csv', '待确认/26.11.20-普通车新发货发货单.csv',
                           '已确认/26.11.20-普通车新发货发货单.csv',
                           '26.11.20-皮卡补货发货单.csv', '26.11.20-老车补货发货单.csv'}
    assert sheets['26.11.20-皮卡补货发货单.csv'][0][:2] == ['皮卡', '0001']
    assert sheets['26.11.20-老车补货发货单.csv'][0][:2] == ['老车', '0002']
    assert sheets['26.11.20-普通车补货发货单.csv'][0][1] == '0007'
    assert sheets['已确认/26.11.20-普通车新发货发货单.csv'][0][1] == '0008'
    pending_rows = sheets['待确认/26.11.20-普通车新发货发货单.csv']
    assert [(*r[:3], *r[-3:]) for r in pending_rows] == [
        ('普通车', '', 'Example B', '新发货', 3, '2026-11-20'),
        ('普通车', '', 'Example C', '新发货', 4, '2026-11-20')]
