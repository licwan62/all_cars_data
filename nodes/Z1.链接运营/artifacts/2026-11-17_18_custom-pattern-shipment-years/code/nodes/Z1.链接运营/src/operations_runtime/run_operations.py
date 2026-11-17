"""Single D-line producer; legacy calculations run only in a disposable CSV view."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
ROOT = PROJECT.parents[1]
sys.path.insert(0, str(ROOT / 'lib'))
from artifact_batch import RunBatch, sha256
from json_interface import SCHEMA, convert, dumps, legacy_name, materialize
from node_paths import node_output
from operations import SCHEMAS, day, inside, keyword_metrics, load_events, load_shipments, read_csv, summarize, apply_shipment_inventory
from replenishment import calculate, table
from shipment_schema import SHIPMENT_COLUMNS, enrich_shipments, enrich_plan_rows
from vehicle_doors import door_groups
from rules_snapshot import rules_snapshot


def catalog_data(project):
    """Inventory exactly the maintained inputs; Excel lock files are transient."""
    result = []
    for rule in rules_snapshot(project):
        path = project / rule['file']
        result.append({'文件': path.relative_to(project / 'data').as_posix(), 'SHA256': sha256(path),
                       '字节': str(path.stat().st_size), '说明': '人工维护输入；原始资料不代表新核实'})
    return result


def calculate_engines(sandbox, by_id, node):
    for directory in ['lib']:
        shutil.copytree(ROOT / directory, sandbox / directory, ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(ROOT / 'pipeline.json', sandbox / 'pipeline.json')
    d1 = sandbox / node['path']
    shutil.copytree(PROJECT / 'code', d1 / 'code', ignore=shutil.ignore_patterns('__pycache__'))
    # The evaluation engine sees only its owned root-level rules.
    (d1 / 'data').mkdir()
    for file in (PROJECT / 'data').iterdir():
        if file.is_file():
            shutil.copy2(file, d1 / 'data' / file.name)
    for entry in node['inputs']:
        upstream = by_id[entry['node']]
        dest = sandbox / upstream['path'] / 'output' / legacy_name(upstream, entry['file'])
        materialize(node_output(ROOT, upstream) / entry['file'], dest)
    env = {**os.environ, 'PYTHONIOENCODING': 'utf-8', 'PYTHONDONTWRITEBYTECODE': '1'}
    def execute(project, file):
        result = subprocess.run([sys.executable, file], cwd=project, env=env, text=True, encoding='utf-8', capture_output=True)
        if result.returncode:
            raise RuntimeError(result.stdout[-3000:] + result.stderr[-6000:])
    execute(d1, 'code/build_delivery_evaluation.py')
    products = {p.name: p for p in (d1 / 'output').glob('*.csv')}
    for category, module, label in [('皮卡', 'pickup.py', '皮卡'), ('普通', 'regular.py', '普通车')]:
        project = sandbox / 'nodes/D2.链接分析/nodes' / category
        (project / 'scripts').mkdir(parents=True)
        shutil.copy2(PROJECT / 'src/link_engines' / module, project / 'scripts/run.py')
        (project / 'data').mkdir()
        # Only explicitly owned engine inputs are materialized, never all data files.
        if category == '皮卡':
            names = ['上架/链接字段规则.json', '上架/PHYSICAL_SKU映射.json', '上架/SKU上架映射.csv',
                     '发货/已发出/发货单明细.xlsx', '发货/已发出/发货事实.csv']
            for name in names:
                source = PROJECT / 'data/链接' / category / name
                shutil.copy2(source, project / 'data' / source.name)
        else:
            registry = PROJECT / 'data/批次登记.csv'
            shutil.copy2(registry, project / 'data' / registry.name)
            for row in read_csv(registry):
                if row['链接'] == label and row['格式'] in {'legacy-regular', 'unified-v1', 'unified-xlsx-v1'}:
                    target = inside(project / 'data', row['文件'])
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(inside(PROJECT / 'data', row['文件']), target)
            shutil.copy2(PROJECT / 'src/operations_runtime/operations.py', project / 'scripts/operations.py')
        execute(project, 'scripts/run.py')
        products.update({label + '/' + p.name: p for p in (project / 'output').iterdir() if p.suffix in {'.csv', '.md'}})
    return products


def run():
    payload = json.loads((ROOT / 'pipeline.json').read_text(encoding='utf-8'))
    by_id = {n['id']: n for n in payload['nodes']}
    node = by_id['sku-clustering']
    config = json.loads((PROJECT / 'data/经营规则.json').read_text(encoding='utf-8'))
    shipment_rule = json.loads((PROJECT / 'data/发货单规则.json').read_text(encoding='utf-8'))
    with RunBatch.create(PROJECT / 'artifacts', 'shipment-operations', PROJECT / 'data', sha_backups=True) as batch:
        digests = {}
        for entry in node['inputs']:
            source = node_output(ROOT, by_id[entry['node']]) / entry['file']
            batch.input(source)
            digests[source] = batch.inputs[-1]['sha256']
        shipments = load_shipments(PROJECT / 'data')
        door_groups_by_sku = {}
        for row in shipments:
            if row['链接'] != '普通车' or row['状态'] == '已发货':
                continue
            doors = door_groups(row['车型'], row['版本'], row['结构'])
            if row['SKU']:
                doors = door_groups_by_sku.setdefault(row['SKU'], set()).union(doors)
                door_groups_by_sku[row['SKU']] = doors
            if len(doors) > 1:
                raise ValueError(f"普通车两门与四门须分开登记 SKU：{row['来源']} 第 {row['来源行']} 行")
        events = load_events(PROJECT / 'data', shipments, day(config['截至日期']))
        apply_shipment_inventory(shipments, events, config)
        summary = summarize(shipments, events, config)
        tables = {
            '批次台账': (shipments, ['链接', '批次', 'SKU', '状态', '发货类型', '发货日期', '发货数量', '身份状态', '来源', '来源行']),
            '经营汇总': (summary, list(summary[0]) if summary else ['链接', '批次', 'SKU', '状态']),
            **{kind + '明细': (keyword_metrics(rows) if kind == '关键词' else rows,
                              SCHEMAS[kind] + ['来源', '来源行'] + (['CTR', 'CPC', 'CVR', 'ACOS', 'ROAS'] if kind == '关键词' else []))
               for kind, rows in events.items()},
        }
        catalog = catalog_data(PROJECT)
        tables['资料登记'] = (catalog, ['文件', 'SHA256', '字节', '说明'])
        with tempfile.TemporaryDirectory(prefix='shipment-engines-') as temp:
            products = calculate_engines(Path(temp), by_id, node)
            import csv
            with products['皮卡/上架链接明细.csv'].open(encoding='utf-8-sig', newline='') as f:
                listings = list(csv.DictReader(f))
            enrich_shipments(PROJECT / 'data', shipments, listings)
            facts, recommendations, audit = calculate(PROJECT / 'data',
                table(node_output(ROOT, by_id['size-calculation']) / 'US/全量/全量表.json'),
                listings, shipments, events, config)
            campaign_skus = {(r['链接'], r['SKU']) for r in recommendations if r['SKU']}
            summary = [r for r in summary if r['批次状态'] != '已发货'
                       or (r['链接'], r['SKU']) not in campaign_skus] + recommendations
            enrich_plan_rows(summary, shipments, listings, read_csv(PROJECT / 'data/广告活动映射.csv'))
            # A stop also applies to historical SKUs without a campaign report.
            stops = {r['SKU']: r['原因'] for r in read_csv(PROJECT / 'data/停发SKU.csv')
                     if r['启用'] == '1' and r['生效日'] <= config['截至日期']}
            for row in summary:
                row['最低发货数量'] = str(shipment_rule['新发货最低件数'] if row['发货类型'] == '新发货' else 1)
                if row['SKU'] in stops:
                    row.update(建议发货量='0', 停发原因=stops[row['SKU']], 状态='停发：'+stops[row['SKU']])
            def columns(rows, fallback):
                return list(dict.fromkeys(k for r in rows for k in r)) if rows else fallback
            tables['批次台账'] = (shipments, list(dict.fromkeys(SHIPMENT_COLUMNS + columns(shipments, []))))
            leading = ['链接','SKU','广告活动','状态','停发原因','补货日','订单量','销售额',
                       '目标库存','可用库存','在途库存','建议发货量','观察天数','趋势系数','趋势状态']
            tables['经营汇总'] = (summary, list(dict.fromkeys(leading + columns(summary, ['链接','SKU','状态']))))
            sales = events['销量'] + facts
            tables['库存明细'] = (events['库存'], columns(events['库存'], SCHEMAS['库存']))
            tables['销量明细'] = (sales, columns(sales, SCHEMAS['销量']))
            tables['广告活动匹配审核'] = (audit, columns(audit, ['广告活动','SKU','匹配状态']))
            for filename, source in products.items():
                name = str(Path(filename).with_suffix('.json')).replace('\\', '/')
                if name in node['outputs']:
                    batch.output(name).write_bytes(convert(source))
        for name, (rows, columns) in tables.items():
            batch.output(name + '.json').write_text(dumps({'schema': SCHEMA, 'columns': columns,
                                                        'rows': [[str(r.get(c, '')) for c in columns] for r in rows]}), encoding='utf-8')
        if set(batch.outputs) != set(node['outputs']):
            raise ValueError(f'交付未完整覆盖登记：{set(node["outputs"]) - set(batch.outputs)}')
        if any(sha256(p) != digest for p, digest in digests.items()):
            raise ValueError('上游数据在计算期间变化，拒绝安装')
        batch.finish({'status': 'passed', 'transport': 'json', 'single_business_node': True,
                      'shipment_rows': len(shipments), 'as_of': config['截至日期'],
                      'actual_shipment_units': sum(int(r['发货数量']) for r in shipments if r['状态'] == '已发货'),
                      'limitations': ['普通车首批已发货，第二批待确认；第二批新发货项仍待登记平台SKU', '老车发货事实已纳入，旧聚类适配审核未宣称已打通', '销量、库存、差评、关键词缺失不填零']},
                     publish_to=node_output(ROOT, node))
    print(f'统一经营节点：{len(shipments)}条批次SKU，{len(summary)}条经营状态。')


if __name__ == '__main__':
    run()
