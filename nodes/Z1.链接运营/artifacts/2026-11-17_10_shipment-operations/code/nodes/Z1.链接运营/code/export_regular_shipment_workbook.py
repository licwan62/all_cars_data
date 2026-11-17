"""Build a reviewable workbook from the manually installed regular proposal."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
sys.path.insert(0, str(ROOT / 'lib'))
from artifact_batch import RunBatch


def main():
    config = json.loads((PROJECT / 'data/普通车第二批发货.json').read_text(encoding='utf-8'))
    name = config['filename']
    work = ROOT / 'work/z1-second-shipment'
    work.mkdir(parents=True, exist_ok=True)
    dependencies = Path.home() / '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'
    if not (work / 'node_modules').exists():
        if not (dependencies / '@oai/artifact-tool').exists():
            raise RuntimeError('未找到Codex运行时的@oai/artifact-tool依赖')
        quote = lambda path: "'" + str(path).replace("'", "''") + "'"
        subprocess.run(['powershell', '-NoProfile', '-Command',
                        f"New-Item -ItemType Junction -Path {quote(work / 'node_modules')} -Target {quote(dependencies)} | Out-Null"], check=True)
    script = work / 'export.mjs'
    shutil.copy2(PROJECT / 'code/export_regular_shipment_workbook.mjs', script)
    with RunBatch.create(PROJECT / 'artifacts', 'regular-second-shipment-workbook', PROJECT / 'data', sha_backups=True) as batch:
        output = batch.output(name + '.xlsx')
        subprocess.run(['node', str(script), str(PROJECT / 'data/链接/普通/发货/待确认' / (name + '.csv')),
                        str(output), str(work / 'preview'), str(config['units'])], cwd=work, check=True)
        batch.finish({'status':'passed', 'units':config['units'], 'format':'xlsx'})
        print(output)


if __name__ == '__main__':
    main()
