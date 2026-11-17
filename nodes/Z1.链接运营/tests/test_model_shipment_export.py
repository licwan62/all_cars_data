import sys
from pathlib import Path
PROJECT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(PROJECT/'src/operations_runtime'))
from shipment_schema import shipment_display, shipment_export_row, SHIPMENT_EXPORT_COLUMNS
from operations import read_shipment


def test_export_omits_restrictions_but_preserves_original_evidence(tmp_path):
    import csv
    original={'批次':'普通车','SKU':'keep-001','车型':'Jeep Wrangler','版本':'2dr (JK/JL Xtreme)',
              '结构':'SUV','年份':'2007-2026','尺码':'YL','定制标记':'','发货类型':'新发货','发货数量':'7','发货时间':''}
    display=shipment_display(original)
    assert display['车型']=='Jeep Wrangler 2dr'
    assert display['结构']=='SUV'
    assert original['版本']=='2dr (JK/JL Xtreme)'
    assert shipment_display({**original,'结构':'SUV；适配限制：旧限制'})['结构']=='SUV'
    assert '版本' not in SHIPMENT_EXPORT_COLUMNS
    f=tmp_path/'shipment.csv'
    with f.open('w',encoding='utf-8-sig',newline='') as h:
        writer=csv.writer(h);writer.writerow(SHIPMENT_EXPORT_COLUMNS);writer.writerow(shipment_export_row(original))
    read=read_shipment(f)[0]
    assert read['车型']==display['车型']
    assert read['结构']=='SUV'
    assert read['版本']==''
    assert read['SKU']==original['SKU'] and read['发货数量']=='7'
    assert shipment_export_row(read)==shipment_export_row(original)
