"""Create a year-only CSV correction proposal without modifying maintained data."""
import csv
import json
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
sys.path[:0] = [str(ROOT / 'lib'), str(PROJECT / 'src/operations_runtime')]
from artifact_batch import RunBatch
from shipment_schema import apply_pattern_years


def run():
    config = json.loads((PROJECT / 'data/普通车第二批发货.json').read_text(encoding='utf-8'))
    source = PROJECT / 'data/链接/普通/发货/待确认' / (config['filename'] + '.csv')
    with source.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        columns, rows = reader.fieldnames, list(reader)
    before = [dict(row) for row in rows]
    with RunBatch.create(PROJECT / 'artifacts', 'custom-pattern-shipment-years', PROJECT / 'data', sha_backups=True) as batch:
        apply_pattern_years(PROJECT / 'data', rows)
        audit = [{'行': i, '车型': row['车型'], '定制版型': row.get('定制版型', ''),
                  '原年份': old['年份'], '回写年份': row['年份'],
                  '依据': row.get('定制年份依据', ''), '待核对': row.get('定制年份待核对', '')}
                 for i, (old, row) in enumerate(zip(before, rows), 2) if row.get('定制版型')]
        result = [{column: row[column] for column in columns} for row in rows]
        if any({k:v for k,v in old.items() if k != '年份'} != {k:v for k,v in row.items() if k != '年份'}
               for old, row in zip(before, result)):
            raise ValueError('年份回写不得改变其他发货字段')
        units = sum(int(row['发货数量']) for row in result)
        if units != config['units']:
            raise ValueError('年份回写发货总量不符')
        with batch.output(source.name).open('w', encoding='utf-8-sig', newline='') as stream:
            writer = csv.DictWriter(stream, fieldnames=columns); writer.writeheader(); writer.writerows(result)
        batch.output('定制年份回写依据.json').write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding='utf-8')
        changed = sum(row['原年份'] != row['回写年份'] for row in audit)
        batch.output('REPORT.md').write_text(f'# 发货单定制年份回写\n\n按用户2026-11-17要求，已匹配定制版型的年份采用自身data登记的版型年份；本次{changed}项回写，发货总量{units}不变。\n\n版型未标年份则保留原范围并待核对。年份编码解析不冒称实车适配核验；尺寸组身份及分配权重不因此扩张。首批实发原单和历史artifact不改。\n', encoding='utf-8')
        batch.finish({'status':'passed', 'changed_year_rows':changed, 'units':units, 'year_only':True})
        print(batch.directory)
        print(json.dumps(audit, ensure_ascii=False))


if __name__ == '__main__':
    run()
