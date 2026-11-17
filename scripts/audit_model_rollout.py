"""Verify the authorized 2dr/Raptor rollout against the saved pre-rollout JSON."""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'lib'))
from artifact_batch import RunBatch


def records(data):
    return [dict(zip(data['columns'],r)) for r in data['rows']]


def main():
    baseline_path=ROOT/'work/model-rollout-baseline.json'
    baseline=json.loads(baseline_path.read_text(encoding='utf-8'))
    current={f:json.loads((ROOT/f).read_text(encoding='utf-8')) for f in baseline}
    full='json/size-calculation/US/全量/全量表.json'
    old={r['DIMENSION-ID']:r for r in records(baseline[full])}
    new={r['DIMENSION-ID']:r for r in records(current[full])}
    assert set(old)==set(new),'源身份全集变化'
    changes=Counter(c for k in old for c in old[k] if old[k][c]!=new[k][c])
    assert not set(changes)-{'MODEL','版本','车型销量'},dict(changes)
    mapping='json/code-mapping/车型编码映射.json'
    key=lambda r:(r['REGION'],r['MAKE'],r['MODEL'])
    before={key(r):(r['MAKE_CODE'],r['MODEL_CODE']) for r in records(baseline[mapping])}
    after={key(r):(r['MAKE_CODE'],r['MODEL_CODE']) for r in records(current[mapping])}
    assert all(after.get(k)==v for k,v in before.items()),'已有车型编码变化或消失'
    assert len(set(after.values()))==len(after),'车型编码重复'
    ledger='json/sku-clustering/批次台账.json'
    signature=lambda r:(r['链接'],r['批次'],r['来源行'],r['SKU'],r['发货数量'],r['状态'],r['发货日期'])
    assert Counter(map(signature,records(baseline[ledger])))==Counter(map(signature,records(current[ledger]))),'发货事实、数量、SKU或状态发生变化'
    additions=[{'REGION':k[0],'MAKE':k[1],'MODEL':k[2],'MAKE_CODE':v[0],'MODEL_CODE':v[1]} for k,v in after.items() if k not in before]
    stats={'status':'passed','scope':'local rollout, no NAS/ECS publication','US_rows':len(new),
           'changed_fields':dict(changes),'new_model_codes':len(additions),'existing_codes_preserved':len(before),
           'shipment_rows_preserved':len(records(current[ledger])),
           'preserved':'逐源ID尺寸、自动尺码、尺寸组销量、潜力、SHAPE及所有其他非命名字段；发货数量/SKU/日期/状态'}
    project=ROOT/'nodes/01.整理尺寸库'
    with RunBatch.create(project/'artifacts','approved-model-rollout-audit',project/'data') as batch:
        batch.input(baseline_path)
        for f in current:batch.input(ROOT/f)
        batch.output('落地核对.json').write_text(json.dumps({'summary':stats,'new_codes':additions},ensure_ascii=False,indent=2),encoding='utf-8')
        report='# 2dr / Raptor MODEL落地核对\n\n'+json.dumps(stats,ensure_ascii=False,indent=2)+'\n\n'
        report+='新发货单无版本列；2dr/Raptor进入车型名称，残余必要适配限制保留在结构栏。历史已发出、已废弃原单不回写。源ID保留，Bronco Raptor标签顺序差异用精确例外承接。销量及市场潜力按已研究的原家族依据分配，再按新MODEL汇总；不是新增销量核实。\n'
        report+='\n新增车型编码：\n'+''.join(f"- {r['MAKE']} {r['MODEL']}：{r['MAKE_CODE']}{r['MODEL_CODE']}\n" for r in additions)
        artifact=batch.output('REPORT.md');artifact.write_text(report,encoding='utf-8');batch.finish(stats)
    dest=ROOT/'reports/2dr-Raptor-落地核对.md';dest.write_text(report,encoding='utf-8')
    print(json.dumps(stats,ensure_ascii=False,indent=2));print(dest)


if __name__=='__main__':main()
