"""One-time, hash-verified Z1 manual input layout migration; no business recomputation."""
import csv
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / 'nodes/Z1.链接运营'


def main():
    data = PROJECT / 'data'
    old = data / '历史导入/2026-11-15'
    changes = []
    for source in sorted(old.rglob('*')):
        if not source.is_file():
            continue
        category = {'W型车': '老车'}.get(source.parent.name, source.parent.name)
        if '发货' in source.name:
            status = '未发出' if '第二批' in source.name else '待确认' if category == '普通' else '已发出'
            folder = f'发货/{status}'
        else:
            folder = '上架'
        target = data / '链接' / category / folder / source.name
        target.resolve().relative_to(data.resolve())
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        if target.exists():
            raise FileExistsError(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        source.rename(target)
        assert hashlib.sha256(target.read_bytes()).hexdigest() == digest
        changes.append({'old': source.relative_to(data).as_posix(), 'new': target.relative_to(data).as_posix(), 'sha256': digest})
    if not changes:
        return
    for folder in sorted((data / '历史导入').rglob('*'), key=lambda p: len(p.parts), reverse=True):
        if folder.is_dir():
            folder.rmdir()
    (data / '历史导入').rmdir()
    registry = data / '批次登记.csv'
    with registry.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        columns, rows = reader.fieldnames, list(reader)
    mapping = {r['old']: r['new'] for r in changes}
    for row in rows:
        row['文件'] = mapping.get(row['文件'], row['文件'])
        if '/未发出/' in row['文件']:
            row['状态'] = '未发出'
            row['发货日期'] = ''
    with registry.open('w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader(); writer.writerows(rows)
    for category in ['皮卡', '老车', '普通']:
        for purpose in ['关键词', '销量', '库存', '差评', '发货/已发出', '发货/未发出', '发货/待确认']:
            (data / '链接' / category / purpose).mkdir(parents=True, exist_ok=True)
    audit = ROOT / 'json/_meta/layout_changes/2026-11-15_z1-links'
    audit.mkdir(parents=True, exist_ok=True)
    (audit / 'data_moves.json').write_text(json.dumps({'files': changes, 'note': '仅目录迁移；普通车第二批按用户确认改为未发出，其余不新增核实结论'}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
