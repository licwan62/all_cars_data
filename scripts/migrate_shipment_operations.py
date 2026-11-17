"""One-time, non-destructive consolidation of D-line ownership (2026-11-15)."""
import csv
import hashlib
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    contract = ROOT / 'pipeline.json'
    payload = json.loads(contract.read_text(encoding='utf-8'))
    old = [n for n in payload['nodes'] if n['line'] == 'D']
    project = ROOT / 'nodes/D1.发货评估'
    audit = ROOT / 'json/_meta/layout_changes/2026-11-15_shipment-operations'
    if audit.exists():
        raise RuntimeError('迁移审计已存在，禁止重复迁移')
    audit.mkdir(parents=True)
    (audit / 'previous_nodes.json').write_text(json.dumps(old, ensure_ascii=False, indent=2), encoding='utf-8')
    records = []
    def copy(source, dest):
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            raise RuntimeError(f'目标已存在：{dest}')
        shutil.copy2(source, dest)
        digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
        assert digest(source) == digest(dest)
        records.append({'source': source.relative_to(ROOT).as_posix(), 'target': dest.relative_to(ROOT).as_posix(), 'sha256': digest(dest)})
    d2 = ROOT / 'nodes/D2.链接分析'
    for category in ['皮卡', '普通', 'W型车']:
        for source in (d2 / 'nodes' / category / 'data').rglob('*'):
            if source.is_file():
                copy(source, project / 'data/历史导入/2026-11-15' / category / source.relative_to(d2 / 'nodes' / category / 'data'))
    for category, filename in [('皮卡', 'pickup.py'), ('普通', 'regular.py')]:
        copy(d2 / 'nodes' / category / 'scripts/run.py', project / 'src/link_engines' / filename)
    # Source records retain their real shipment dates. Import date is not a shipment date.
    batches = [
        ['皮卡-20260820', '皮卡', '2026-08-20', '已发货', 'legacy-facts', '历史导入/2026-11-15/皮卡/发货事实.csv'],
        ['老车-20260924', '老车', '2026-09-24', '已发货', 'legacy-facts', '历史导入/2026-11-15/W型车/发货事实.csv'],
        ['普通车-20261023-01', '普通车', '', '待确认', 'legacy-regular', '历史导入/2026-11-15/普通/普通车第一批发货单-20261023_36.csv'],
        ['普通车-20261023-02', '普通车', '', '待确认', 'legacy-regular', '历史导入/2026-11-15/普通/普通车第二批发货单-20261023_36.csv'],
    ]
    with (project / 'data/批次登记.csv').open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.writer(f); writer.writerow(['批次', '链接', '发货日期', '状态', '格式', '文件']); writer.writerows(batches)
    node = next(n for n in old if n['id'] == 'sku-clustering')
    node.update(code_dir=['code', 'src/operations_runtime', 'src/link_engines'], run=['python src/operations_runtime/run_operations.py'], engine_run=[], native_json=True,
                html_output='发货与经营追踪.html', html_template='src/operations_runtime/operations.html',
                presentation={'title': '发货与经营追踪', 'icon': 'truck'}, role='final')
    for prefix, owner in [('皮卡', 'link-analysis-pickup'), ('普通车', 'link-analysis-regular')]:
        original = next(n for n in old if n['id'] == owner)
        node['outputs'] += [prefix + '/' + x for x in original['outputs']]
    node['outputs'] += [x + '.json' for x in ['批次台账', '经营汇总', '销量明细', '库存明细', '差评明细', '关键词明细', '资料登记']]
    node['release_notes'].append('2026-11-15 合并D1、D2为单一经营节点；旧D2不再登记生产节点，保留原目录与不可变历史。按人工时间批次管理皮卡、老车、普通车；普通车原发货单未含日期，暂记待确认。')
    native = {'批次台账', '经营汇总', '销量明细', '库存明细', '差评明细', '关键词明细', '资料登记'}
    node['interface_files'] = {x[:-5] + '.csv': x for x in node['outputs'] if x[:-5] not in native}
    node['interface_files']['皮卡/链接分析报告.md'] = '皮卡/链接分析报告.json'
    node['interface_files']['普通车/链接分析报告.md'] = '普通车/链接分析报告.json'
    node['interface_files'].pop('皮卡/链接分析报告.csv'); node['interface_files'].pop('普通车/链接分析报告.csv')
    payload['nodes'] = [n for n in payload['nodes'] if n['line'] != 'D'] + [node]
    payload['governance'] = {'manifest_owner': node['id'], 'manifest_owner_path': node['path'], 'policy': '统一发货与经营追踪节点维护根pipeline.json。'}
    payload['final_products'] = [p for p in payload['final_products'] if p['node'] not in {'link-analysis', 'link-analysis-pickup'}]
    payload['final_products'].append({'name': '发货与经营追踪', 'node': node['id'], 'files': node['outputs'], 'pending': []})
    contract.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    # Keep only one current D-line page. Historic HTML artifacts stay untouched.
    for n in old:
        name = '车型发货评估.html' if n['id'] == node['id'] else n['html_output']
        source = ROOT / n['path'] / name
        if source.exists():
            dest = ROOT / 'reports/节点合并前页面/2026-11-15' / n['id'] / name
            copy(source, dest)
            source.unlink()
    (audit / 'copied_files.json').write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'迁移完成，{len(records)}份文件SHA核验一致；原始资料及历史批次保留。')


if __name__ == '__main__':
    main()
