"""Try 2dr/Raptor MODEL promotion against current JSON, without publishing."""
from __future__ import annotations
import importlib.util
import json
import shutil
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'lib'))
from artifact_batch import RunBatch, sha256
from id_scheme import dimension_id, append_country_code
from node_paths import node_output


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def table(rows, columns=None):
    columns = columns or list(rows[0])
    return {'schema': 'vehicle-pipeline/table-v1', 'columns': columns,
            'rows': [[str(r.get(c, '')) for c in columns] for r in rows]}


def promote(data, rules, transform):
    before = [dict(zip(data['columns'], r)) for r in data['rows']]
    after = [transform(r, rules) for r in before]
    totals = defaultdict(Decimal)
    for row in after:
        totals[row['MAKE'], row['MODEL'], row['结构']] += Decimal(row['尺寸组销量'] or '0')
    for old, row in zip(before, after):
        # Trial retains source IDs for traceability; candidate IDs are audited
        # separately and cannot be installed until collisions are resolved.
        row['车型销量'] = str(totals[row['MAKE'], row['MODEL'], row['结构']])
        for c in data['columns']:
            if c not in {'MODEL', '版本', 'DIMENSION-ID', '车型销量'}:
                assert row[c] == old[c], (c, old['DIMENSION-ID'])
    ids = [r['DIMENSION-ID'] for r in after]
    assert len(set(ids)) == len(ids), '源身份重复，拒绝试算'
    assert sum(Decimal(r['尺寸组销量'] or '0') for r in before) == sum(Decimal(r['尺寸组销量'] or '0') for r in after)
    changes = [{'原DIMENSION-ID': old['DIMENSION-ID'], '候选DIMENSION-ID': append_country_code(dimension_id(new), 'US'),
                'MAKE': new['MAKE'], '原MODEL': old['MODEL'], '新MODEL': new['MODEL'],
                '原版本': old['版本'], '新版本': new['版本']}
               for old, new in zip(before, after) if (old['MODEL'], old['版本']) != (new['MODEL'], new['版本'])]
    return table(after, data['columns']), changes


def main():
    contract = json.loads((ROOT / 'pipeline.json').read_text(encoding='utf-8'))
    nodes = {n['id']: n for n in contract['nodes']}
    project = ROOT / nodes['dimension-library']['path']
    rules_path = project / 'data/us/model_identity_trial.json'
    rules = json.loads(rules_path.read_text(encoding='utf-8'))
    trial = load_module('identity_trial', project / 'code/model_identity_trial.py')
    mapper = ROOT / nodes['code-mapping']['path']
    sys.path.insert(0, str(mapper))
    from src.exporter import read_make_mappings, read_model_mappings, model_rows
    from src.model_mapper import aggregate_models, update_model_mappings
    from src.models import VehicleRecord
    from src.normalizer import normalized_key
    from src.validator import validate_immutable, validate_model_mappings

    # Capture formal interfaces and registry bytes to verify experiment isolation.
    protected = list((ROOT / 'json').rglob('*.json')) + list((mapper / 'data/mapping/us').glob('*.csv'))
    hashes = {p: sha256(p) for p in protected}
    with RunBatch.create(project / 'artifacts', 'us-model-identity-trial', project / 'data') as batch:
        source = node_output(ROOT, nodes['size-calculation']) / 'US/全量/全量表.json'
        batch.input(source)
        original = json.loads(source.read_text(encoding='utf-8'))
        candidate, changes = promote(original, rules, trial.transform)
        rows = [dict(zip(candidate['columns'], r)) for r in candidate['rows']]
        candidate_ids = defaultdict(list)
        for r in rows:
            candidate_ids[append_country_code(dimension_id(r), 'US')].append(r['DIMENSION-ID'])
        collisions = [{'候选DIMENSION-ID': k, '原身份': ' | '.join(v)} for k, v in candidate_ids.items() if len(v) > 1]
        make_path = mapper / 'data/mapping/us/make_mapping.csv'
        model_path = mapper / 'data/mapping/us/model_mapping.csv'
        batch.input(make_path)
        batch.input(model_path)
        makes, models = read_make_mappings(make_path), read_model_mappings(model_path)
        records = [VehicleRecord(r['MAKE'], r['MODEL'], normalized_key(r['MAKE']), normalized_key(r['MODEL']), Decimal(0)) for r in rows]
        _, added = update_model_mappings(aggregate_models(records), models, makes, date.today().isoformat(), 2, 99)
        planned = models + added  # Preserve every old registry field, including status.
        validate_immutable(makes, makes, models, planned)
        validate_model_mappings(planned, makes, 2, 99)
        # Check repeat allocation is empty.
        assert not update_model_mappings(aggregate_models(records), planned, makes, date.today().isoformat(), 2, 99)[1]
        new_codes = [{'MAKE': m.make, 'MODEL': m.model, 'MAKE_CODE': m.make_code, 'MODEL_CODE': m.model_code} for m in added]
        mapping = table([{'REGION': 'US', 'MAKE': m.make, 'MODEL': m.model, 'MAKE_CODE': m.make_code, 'MODEL_CODE': m.model_code} for m in planned])
        write_json(batch.output('US全量候选.json'), candidate)
        write_json(batch.output('身份变更.json'), table(changes))
        write_json(batch.output('身份碰撞.json'), table(collisions, ['候选DIMENSION-ID', '原身份']))
        write_json(batch.output('编码登记候选.json'), table(model_rows(planned)))
        write_json(batch.output('新增编码.json'), table(new_codes))
        # Run the registered A1 JSON runner in a separate repository; the legacy
        # compression engine is invoked only by run_json_node's private adapter.
        with tempfile.TemporaryDirectory(prefix='us-model-identity-') as temporary:
            sandbox = Path(temporary)
            for folder in ['lib', 'scripts']:
                shutil.copytree(ROOT / folder, sandbox / folder, ignore=shutil.ignore_patterns('__pycache__'))
            sandbox_contract = json.loads(json.dumps(contract))
            sandbox_compression = next(n for n in sandbox_contract['nodes'] if n['id'] == 'size-compression')
            sandbox_compression['outputs'] = [n for n in sandbox_compression['outputs'] if n.startswith('US/')]
            write_json(sandbox / 'pipeline.json', sandbox_contract)
            compression = nodes['size-compression']
            for folder in ['data', 'src']:
                shutil.copytree(ROOT / compression['path'] / folder, sandbox / compression['path'] / folder,
                                ignore=shutil.ignore_patterns('__pycache__'))
            # Full US trial; other production lines are outside this experiment.
            import yaml
            line_file = sandbox / compression['path'] / 'data/产线.yaml'
            line_file.write_text(yaml.safe_dump({'代号区域': ['US'], '产线': {'US': {'区域': 'US'}}}, allow_unicode=True), encoding='utf-8')
            for inp in compression['inputs']:
                src = node_output(ROOT, nodes[inp['node']]) / inp['file']
                batch.input(src)
                dest = node_output(sandbox, nodes[inp['node']]) / inp['file']
                value = json.loads(src.read_text(encoding='utf-8'))
                if inp['node'] == 'code-mapping':
                    value = mapping
                elif inp['file'].startswith('US/'):
                    value, _ = promote(value, rules, trial.transform)
                write_json(dest, value)
            # Copy compression rules/code provenance, not a claim of business rerun upstream.
            for p in (ROOT / compression['path'] / 'data').rglob('*'):
                if p.is_file(): batch.input(p, 'compression-rules/' + p.relative_to(ROOT / compression['path'] / 'data').as_posix())
            import subprocess
            process = subprocess.run([sys.executable, 'scripts/run_json_node.py', '--node', 'size-compression'], cwd=sandbox,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding='utf-8', errors='replace')
            log = batch.extra('compression.log', compress=False)
            log.write_text(process.stdout, encoding='utf-8')
            if process.returncode:
                raise RuntimeError(f'A1试算失败，见 {log}: {process.stdout[-2000:]}')
            compression_audit = {}
            for offset, char in enumerate(process.stdout):
                if char != '{': continue
                try:
                    value, _ = json.JSONDecoder().raw_decode(process.stdout[offset:])
                except json.JSONDecodeError:
                    continue
                if isinstance(value, dict) and 'lines' in value:
                    compression_audit = value
                    break
            assert compression_audit, '缺少压缩核对摘要'
            write_json(batch.output('压缩核对.json'), compression_audit)
            result_dir = node_output(sandbox, compression)
            compressed = {}
            for name in compression['outputs']:
                if name.startswith('US/'):
                    value = json.loads((result_dir / name).read_text(encoding='utf-8'))
                    write_json(batch.output('压缩候选/' + name), value)
                    compressed[name] = len(value.get('rows', []))
            # Same engine/rules, unmodified current JSON: control experiment.
            for inp in compression['inputs']:
                src = node_output(ROOT, nodes[inp['node']]) / inp['file']
                dest = node_output(sandbox, nodes[inp['node']]) / inp['file']
                shutil.copy2(src, dest)
            baseline = subprocess.run([sys.executable, 'scripts/run_json_node.py', '--node', 'size-compression'], cwd=sandbox,
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding='utf-8', errors='replace')
            batch.extra('baseline.log', compress=False).write_text(baseline.stdout, encoding='utf-8')
            assert baseline.returncode == 0, baseline.stdout[-2000:]
            baseline_audit = {}
            for offset, char in enumerate(baseline.stdout):
                if char != '{': continue
                try:
                    value, _ = json.JSONDecoder().raw_decode(baseline.stdout[offset:])
                except json.JSONDecodeError:
                    continue
                if isinstance(value, dict) and 'lines' in value:
                    baseline_audit = value
                    break
            assert baseline_audit
            write_json(batch.output('原方案压缩核对.json'), baseline_audit)
        for path, digest in hashes.items():
            assert sha256(path) == digest, f'正式接口或编码登记发生变化: {path}'
        stats = {'status': 'passed', 'scope': 'experiment-only', 'input_rows': len(rows), 'changed_rows': len(changes),
                 'candidate_id_collisions': len(collisions), 'source_ids_preserved': True,
                 'new_models': len(added), 'existing_registry_rows_preserved': len(models),
                 'formal_files_unchanged': len(hashes), 'compression': compressed,
                 'compression_audit': compression_audit,
                 'baseline_audit': baseline_audit,
                 'limits': '只试算US全量及A1压缩；原始尺寸组销量按行保留，未重新核实市场/门数/销量；未发布或预留候选编码。'}
        write_json(batch.output('试算摘要.json'), stats)
        # A compact standalone review page with all change/code rows embedded.
        import html
        report = batch.output('车型身份试算.html')
        def grid(items):
            keys = list(items[0])
            return '<table><thead><tr>' + ''.join('<th>'+html.escape(k)+'</th>' for k in keys) + '</tr></thead><tbody>' + ''.join('<tr>'+''.join('<td>'+html.escape(str(r[k]))+'</td>' for k in keys)+'</tr>' for r in items) + '</tbody></table>'
        report.write_text('<!doctype html><meta charset="utf-8"><title>US车型身份试算</title><style>body{font:14px system-ui;margin:28px;color:#172b40}table{border-collapse:collapse;font-size:12px}td,th{padding:6px 10px;border:1px solid #ccd4dd;white-space:nowrap}th{background:#eaf1f6}section{overflow:auto;margin:20px 0}</style><h1>US车型身份试算 · 未发布</h1><p>4dr移除；2dr、Raptor提升到MODEL；Raptor R保留版本R。原始尺寸和尺寸组销量保留，车型销量按新MODEL+结构重汇总。未标门数仍未知。试算保留源ID；正式落地前须解决候选ID碰撞。</p><pre>'+html.escape(json.dumps(stats, ensure_ascii=False, indent=2))+'</pre><h2>身份碰撞</h2><section>'+grid(collisions)+'</section><h2>新增编码候选（尚未预留）</h2><section>'+grid(new_codes)+'</section><h2>逐行身份变化</h2><section>'+grid(changes)+'</section>', encoding='utf-8')
        batch.finish(stats)
        print(json.dumps(stats, ensure_ascii=False, indent=2))
        print(report)


if __name__ == '__main__':
    main()
