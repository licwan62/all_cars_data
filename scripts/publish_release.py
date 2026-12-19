#!/usr/bin/env python3
"""按 pipeline.json 对各节点做一次标准发布（自上游到下游）。

每个节点：
1. 交付物、上游输入（sha256）、本节点 data/ 规则快照、pending 与发布说明都与当前 manifest 相同时**不发布**，
   沿用原版本（``--force`` 除外）；
2. 否则新建不可覆盖的 ``artifacts/YYYY-MM-DD_NN_<node>-release/``，写 ``manifest.json`` 与 ``REPORT.md``；
3. 每个交付物的字节只存一次（见 ``artifact_refs``）：内容与上一版相同则引用上一版的 ``artifact_file``；
   与节点运行批次 ``run.json`` 登记的输出相同则引用运行批次文件；都没有才按 ``名称-YYYYMMDD_NN.扩展名``
   复制进本批次 ``output/``。只改了规则或上游的发布批次因此只有几 KB；
4. 全部校验通过后，原子写入节点 ``output/manifest.json``（``output/`` 的交付物本身就是发布内容）；
5. ``REPORT.md`` 说明发布原因，并将交付物与上一版本比较，记录 CSV 的新增、删除、字段修改及示例。

上游记录绑定真实输入：交付物与成功运行批次 ``run.json`` 登记的输出一致时，``upstream`` 取该运行实际读取的
上游文件与版本（``basis: run``），不以发布时读取的最新上游 manifest 冒领新版本；没有运行记录可核实的上游才记
发布时版本（``basis: publish-time``）。auto 节点发布前按 ``identity_coverage`` 核对身份承接，未承接时拒绝发布，
``--accept-identity-gaps`` 显式接受并写入 manifest ``checks``。

最后在仓库根目录写 ``release.json`` 汇总各节点当前版本与 artifact 来源，并更新 Markdown 状态和 HTML 快照。

触发方式（``pipeline.json`` 的 ``line_triggers``）：默认只发布 auto 节点（上游与 A 线）；B/C/D/E/F/X 等按需节点
不随上游刷新，只在 ``--nodes``、``--lines`` 显式点名或 ``--all`` 时发布。

    python scripts/publish_release.py                       # 只发布 auto 节点
    python scripts/publish_release.py --nodes representative-model
    python scripts/publish_release.py --lines B,C           # 按线发布按需节点
    python scripts/publish_release.py --all                 # 包括全部按需节点
    python scripts/publish_release.py --nodes <id> --force  # 内容未变也新建发布批次
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import sys
import time
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))  # 共享模块 rules_snapshot 在 lib/

from pipeline_contract import publishable
from json_interface import legacy_metadata, table_row_count
from content_store import resolve_source, ContentIndex, content_lock
from artifact_refs import RUN_RECORD, batch_sort_key, sha256, versioned_name
from node_paths import repository_metadata, node_output, node_page, load_record  # noqa: E402
from identity_coverage import check_node as identity_gaps
from pipeline_status import HTML_NAME, STATUS_NAME, is_on_demand, write_status
from rules_snapshot import describe_changes, rules_changes, rules_snapshot  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
MANIFEST_NAME = "manifest.json"
REPORT_NAME = "REPORT.md"


class ReleaseError(ValueError):
    pass


class IdentityGapError(ReleaseError):
    """身份未承接，本节点拒绝发布；其他节点照常发布，最后统一报错。"""


def row_count(path: Path) -> int | None:
    if path.suffix.lower() == ".json":
        return table_row_count(path)
    if path.suffix.lower() not in {".csv", ".tsv"}:
        return None
    delimiter = "\t" if path.suffix.lower() == ".tsv" else ","
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return max(sum(1 for _ in csv.reader(handle, delimiter=delimiter)) - 1, 0)


def topological_order(nodes: list[dict]) -> list[dict]:
    by_id = {node["id"]: node for node in nodes}
    ordered: list[dict] = []
    seen: set[str] = set()

    def visit(node_id: str) -> None:
        if node_id in seen:
            return
        seen.add(node_id)
        for upstream in by_id[node_id].get("upstream", []):
            visit(upstream)
        ordered.append(by_id[node_id])

    for node in nodes:
        visit(node["id"])
    return ordered


def artifact_slug(node: dict) -> str:
    """Return a stable, human-readable description for an automated release batch."""
    value = re.sub(r"[^a-z0-9]+", "-", str(node["id"]).lower()).strip("-")
    return f"{value or 'pipeline'}-release"


def next_batch(artifacts_dir: Path, day: str, slug: str) -> tuple[str, str]:
    """返回 (批次目录名, 版本后缀)，如 ('2026-09-21_01_dimension-library-release', '20260921_01')。"""
    used = [
        int(match.group(1))
        for path in artifacts_dir.glob(f"{day}_*")
        if path.is_dir() and (match := re.match(rf"^\.?{re.escape(day)}_(\d{{2,}})_", path.name))
    ]
    number = max(used, default=0) + 1
    return f"{day}_{number:02d}_{slug}", f"{day.replace('-', '')}_{number:02d}"


def write_json_atomic(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def _csv_change_summary(previous: Path, current: Path) -> list[str]:
    """Summarize logical CSV changes without putting a huge row diff in the report."""
    with previous.open("r", encoding="utf-8-sig", newline="") as handle:
        old_rows = list(csv.DictReader(handle))
    with current.open("r", encoding="utf-8-sig", newline="") as handle:
        new_rows = list(csv.DictReader(handle))
    key = "DIMENSION-ID" if all(row.get("DIMENSION-ID", "").strip() for row in old_rows + new_rows) else None
    if not key or len({row[key] for row in old_rows}) != len(old_rows) or len({row[key] for row in new_rows}) != len(new_rows):
        return ["- CSV 内容已变化；缺少可唯一定位的 `DIMENSION-ID`，未生成行级差异。"]
    old_by_key = {row[key]: row for row in old_rows}
    new_by_key = {row[key]: row for row in new_rows}
    added = sorted(new_by_key.keys() - old_by_key.keys())
    removed = sorted(old_by_key.keys() - new_by_key.keys())
    changed: list[tuple[str, list[str]]] = []
    columns: dict[str, int] = {}
    for record_id in sorted(old_by_key.keys() & new_by_key.keys()):
        fields = sorted(
            field for field in set(old_by_key[record_id]) | set(new_by_key[record_id])
            if old_by_key[record_id].get(field, "") != new_by_key[record_id].get(field, "")
        )
        if fields:
            changed.append((record_id, fields))
            for field in fields:
                columns[field] = columns.get(field, 0) + 1
    summary = [f"- 行级差异：新增 {len(added)}，删除 {len(removed)}，修改 {len(changed)}。"]
    if columns:
        summary.append("- 变更字段计数：" + "，".join(f"`{field}` {count}" for field, count in sorted(columns.items())) + "。")
    for label, values in (("新增", added), ("删除", removed)):
        if values:
            summary.append(f"- {label}示例（最多 10 条）：" + "；".join(f"`{value}`" for value in values[:10]) + "。")
    if changed:
        summary.append("- 修改示例（最多 20 条）：")
        summary.extend(f"  - `{record_id}`：" + "、".join(f"`{field}`" for field in fields) for record_id, fields in changed[:20])
    return summary


def write_report(path: Path, node: dict, version: str, released_at: str, previous_manifest: dict | None, deliverables: list[dict], output_dir: Path, root: Path, rules: list[dict] | None = None, reasons: list[str] | None = None, manifest: dict | None = None) -> None:
    """Write an auditable, compact Markdown description of this artifact's changes."""
    lines = [
        "# 发布报告", "",
        f"- 节点：`{node['id']}`（`{node['path']}`）",
        f"- 版本：`{version}`",
        f"- 发布时间：`{released_at}`",
        f"- 发布原因：{'；'.join(reasons or ['输出刷新'])}。", "",
    ]
    if rules is not None:
        lines.extend(["## 规则（data/）", ""])
        if previous_manifest is None or "rules" not in previous_manifest:
            lines.append(f"- 本版本首次记录规则快照，共 {len(rules)} 个文件。")
        else:
            changed = describe_changes(rules_changes(previous_manifest["rules"], rules))
            lines.append(f"- 相对上一版本：{changed}。" if changed else "- 与上一版本相同。")
        lines.append("")
    if manifest and manifest.get("upstream"):
        lines.extend(["## 上游输入依据", ""])
        for record in manifest["upstream"]:
            basis = "运行批次实际读取" if record.get("basis") == "run" else "发布时上游版本（未经运行记录核实）"
            lines.append(f"- `{record['node']}` `{record.get('version')}`：{basis}，{len(record.get('files', []))} 个文件。")
        unverified = manifest.get("checks", {}).get("unverified_deliverables")
        if unverified:
            lines.append("- 无运行记录可核实的交付物：" + "、".join(f"`{name}`" for name in unverified) + "。")
        lines.append("")
    identity = (manifest or {}).get("checks", {}).get("identity_coverage")
    if identity:
        lines.extend(["## 身份承接", ""])
        for item in identity:
            if item.get("error"):
                state = item["error"]
            elif item["missing"] or item["residual"]:
                state = f"缺 {item['missing']}，残留 {item['residual']}（已显式接受）"
            else:
                state = "通过"
            lines.append(f"- `{item['output']}` ← `{item['upstream']}` `{item['file']}`（{item['mode']}）：{state}。")
        lines.append("")
    lines.extend(["## 交付物与变更", ""])
    previous = {item["file"]: item for item in (previous_manifest or {}).get("deliverables", [])}
    for item in deliverables:
        name = item["file"]
        current = output_dir / name
        old = previous.get(name)
        lines.append(f"### `{name}`")
        if not old:
            lines.extend(["", f"- 本版本新增交付物，共 {item.get('rows', 'N/A')} 行。", ""])
            continue
        old_path = root / old.get("artifact_file", "")
        if not old_path.is_file():
            lines.extend(["", "- 未找到上一版本 artifact，无法生成内容差异。", ""])
            continue
        if old.get("sha256") == item["sha256"]:
            lines.extend(["", f"- 内容未变化；引用 `{item['artifact_file']}`，未复制。", ""])
            continue
        lines.append("")
        lines.append(f"- 内容已变化：{old.get('rows', 'N/A')} 行 → {item.get('rows', 'N/A')} 行；存于 `{item['artifact_file']}`。")
        if current.suffix.lower() == ".csv" and old_path.suffix.lower() == ".csv":
            lines.extend(_csv_change_summary(old_path, current))
        else:
            lines.append("- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。")
        lines.append("")
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def resolve_copied_inputs(root: Path, node: dict, by_id: dict[str, dict], run_inputs: list[dict]) -> list[dict]:
    """运行时上游尚未发布而被复制进批次 input/ 的上游文件：现已发布且字节一致时改记为该发布版本的引用；
    仍不一致则保留复制件作为来源（版本记 None，追踪会判为上游已变化）。"""
    resolved = []
    for item in run_inputs:
        if item.get("node") or not item.get("copied_because"):
            resolved.append(item)
            continue
        for upstream_id in node.get("upstream", []):
            prefixes = [node_output(root, by_id[upstream_id]).relative_to(root).as_posix() + "/",
                        f"{by_id[upstream_id]['path']}/output/"]
            prefix = next((p for p in prefixes if item["file"].startswith(p)), None)
            if prefix is None:
                continue
            name = item["file"][len(prefix):]
            manifest_path = node_output(root, by_id[upstream_id]) / MANIFEST_NAME
            manifest = load_record(manifest_path, root) if manifest_path.is_file() else {}
            published = next((entry for entry in manifest.get("deliverables", []) if entry["file"] == name), None)
            if published and published["sha256"] == item["sha256"]:
                resolved.append({"node": upstream_id, "version": manifest["version"], "file": name,
                                 "versioned_file": published.get("versioned_file"),
                                 "artifact_file": published.get("artifact_file"), "sha256": item["sha256"]})
            else:
                resolved.append({"node": upstream_id, "version": None, "file": name, "versioned_file": None,
                                 "artifact_file": item.get("artifact_file"), "sha256": item["sha256"]})
            break
    return resolved


def upstream_records(root: Path, node: dict, by_id: dict[str, dict], run_inputs: list[dict] | None = None) -> list[dict]:
    """每个已声明上游一条记录。run_inputs（成功运行实际读取的已发布输入）登记了该上游时取其文件与版本
    （basis=run）；否则取发布时上游 manifest（basis=publish-time，未经运行记录核实）。"""
    records = []
    used: dict[str, list[dict]] = {}
    for item in resolve_copied_inputs(root, node, by_id, run_inputs or []):
        if item.get("node") in node.get("upstream", []):
            used.setdefault(item["node"], []).append(item)
    for upstream_id in node.get("upstream", []):
        upstream = by_id[upstream_id]
        if upstream_id in used:
            files: dict[tuple[str, str], dict] = {}
            for item in used[upstream_id]:
                files.setdefault((item["file"], item["sha256"]), {
                    "file": item["file"], "versioned_file": item.get("versioned_file"),
                    "artifact_file": item.get("artifact_file"), "sha256": item["sha256"],
                })
            versions = sorted({item.get("version") for item in used[upstream_id] if item.get("version")})
            record = {"node": upstream_id, "version": versions[-1] if versions else None, "basis": "run",
                      "files": sorted(files.values(), key=lambda entry: (entry["file"], entry["sha256"]))}
            if len(versions) > 1:
                record["versions"] = versions
            records.append(record)
            continue
        manifest_path = node_output(root, upstream) / MANIFEST_NAME
        if not manifest_path.is_file():
            records.append({"node": upstream_id, "version": None, "basis": "publish-time", "files": []})
            continue
        manifest = load_record(manifest_path, root)
        records.append(
            {
                "node": upstream_id,
                "version": manifest["version"],
                "artifact": manifest["artifact"],
                "basis": "publish-time",
                "files": [
                    {
                        "file": item["file"],
                        "versioned_file": item.get("versioned_file"),
                        "artifact_file": item.get("artifact_file") or f"{manifest['artifact']}/output/{item.get('versioned_file')}",
                        "sha256": item["sha256"],
                    }
                    for item in manifest["deliverables"]
                ],
            }
        )
    return records


def check_outputs(root: Path, nodes: list[dict]) -> list[str]:
    errors = []
    for node in nodes:
        for name in node.get("outputs", []):
            if not (node_output(root, node) / name).is_file():
                errors.append(f"{node['id']}: output/{name} 不存在；未产出的交付物请移到 pending")
    return errors


def replace_with_retry(source: Path, target: Path, attempts: int = 5, delay: float = 1.0) -> None:
    """Windows 上新写入的目录可能被杀毒/索引短暂占用，重命名失败时有限次重试。"""
    for attempt in range(attempts):
        try:
            os.replace(source, target)
            return
        except PermissionError:
            if attempt == attempts - 1:
                raise
            time.sleep(delay)


def _upstream_signature(records: list[dict]) -> list[tuple]:
    return sorted((record["node"], item["file"], item["sha256"]) for record in records for item in record.get("files", []))


def _reusable(root: Path, item: dict | None, digest: str) -> bool:
    """旧记录指向的 artifact 文件存在且内容就是 digest。"""
    if not item or item.get("sha256") != digest or not item.get("artifact_file") or not item.get("versioned_file"):
        return False
    source = resolve_source(root, item["artifact_file"])
    return source.is_file() and sha256(source) == digest


def passed_runs(project: Path) -> list[dict]:
    """节点运行批次中状态为 passed 的 run.json，按日期和批次序号排序。"""
    records = []
    for record_path in sorted((project / "artifacts").glob(f"*/{RUN_RECORD}"),
                              key=lambda path: batch_sort_key(path.parent)):
        try:
            record = load_record(record_path)
        except (OSError, ValueError):
            continue
        if record.get("status", {}).get("status") == "passed":
            records.append(record)
    return records


def run_batch_outputs(project: Path, records: list[dict] | None = None) -> dict[tuple[str, str], dict]:
    """节点运行批次 run.json 登记的成功输出：(文件, sha256) → 记录；同内容取最早批次（字节最先存在那里）。"""
    found: dict[tuple[str, str], dict] = {}
    for record in passed_runs(project) if records is None else records:
        for item in record.get("outputs", []):
            found.setdefault((item["file"], item["sha256"]), item)
    return found


def run_inputs_for(current: list[dict], records: list[dict]) -> tuple[list[dict], list[str]]:
    """产生当前交付物字节的成功运行（同内容取最晚一次）实际读取的输入，及没有运行记录可核实的交付物。"""
    latest: dict[tuple[str, str], dict] = {}
    for record in records:
        for item in record.get("outputs", []):
            latest[(item["file"], item["sha256"])] = record
    used: dict[int, dict] = {}
    unverified = []
    for item in current:
        record = latest.get((item["file"], item["sha256"]))
        if record is None:
            unverified.append(item["file"])
        else:
            used.setdefault(id(record), record)
    return [entry for record in used.values() for entry in record.get("inputs", [])], unverified


def release_reasons(previous: dict | None, deliverables: list[dict], upstream: list[dict], rules: list[dict], node: dict) -> list[str]:
    """与当前 manifest 比较，返回需要新建发布批次的原因；空表示无变化。"""
    if previous is None:
        return ["首次发布"]
    reasons = []
    old = {item["file"]: item["sha256"] for item in previous.get("deliverables", [])}
    new = {item["file"]: item["sha256"] for item in deliverables}
    if old != new:
        reasons.append("交付物变化：" + "、".join(sorted(name for name in old.keys() | new.keys() if old.get(name) != new.get(name))))
    if _upstream_signature(previous.get("upstream", [])) != _upstream_signature(upstream):
        reasons.append("上游输入变化")
    if "rules" not in previous:
        reasons.append("首次记录规则快照")
    elif any(rules_changes(previous["rules"], rules).values()):
        reasons.append(f"规则变化（{describe_changes(rules_changes(previous['rules'], rules))}）")
    if previous.get("pending", []) != node.get("pending", []) or previous.get("notes", []) != node.get("release_notes", []):
        reasons.append("pending/发布说明变化")
    return reasons


def identity_checks(root: Path, node: dict, by_id: dict[str, dict], enforce: bool, accept_gaps: bool) -> list[dict]:
    """按 identity_coverage 核对身份承接；enforce 且未接受缺口时，未承接即拒绝发布。"""
    gaps = identity_gaps(root, node, by_id)
    failed = [gap for gap in gaps if not gap.ok]
    if failed and enforce and not accept_gaps:
        raise IdentityGapError(
            f"{node['path']}: 身份未承接，拒绝发布（先按上游当前 output 重跑本节点；确需带缺口发布用 --accept-identity-gaps）：\n  "
            + "\n  ".join(gap.describe() for gap in failed)
        )
    return [gap.to_record() for gap in gaps]


def release_node(root: Path, node: dict, by_id: dict[str, dict], today: str, released_at: str, force: bool = False,
                 enforce_identity: bool = False, accept_identity_gaps: bool = False) -> dict | None:
    with content_lock(root):
        return _release_node(root, node, by_id, today, released_at, force, enforce_identity, accept_identity_gaps)


def _release_node(root: Path, node: dict, by_id: dict[str, dict], today: str, released_at: str, force: bool = False,
                 enforce_identity: bool = False, accept_identity_gaps: bool = False) -> dict | None:
    """发布一个节点；交付物、上游、规则与说明均未变化且未 force 时返回 None，沿用当前版本。"""
    project = root / node["path"]
    output_dir = node_output(root, node)
    artifacts_dir = project / "artifacts"
    previous_manifest_path = output_dir / MANIFEST_NAME
    previous_manifest = load_record(previous_manifest_path, root) if previous_manifest_path.is_file() else None
    previous = {item["file"]: item for item in (previous_manifest or {}).get("deliverables", [])}

    current = []
    for name in node.get("outputs", []):
        published = output_dir / name
        current.append({"file": name, "sha256": sha256(published), "bytes": published.stat().st_size, "rows": row_count(published),
                        **legacy_metadata(published, node, name)})
    runs = passed_runs(project)
    run_inputs, unverified = run_inputs_for(current, runs)
    upstream = upstream_records(root, node, by_id, run_inputs)
    if previous_manifest and previous_manifest.get("format_migration") and all(
        previous.get(i["file"], {}).get("sha256") == i["sha256"] for i in current
    ) and any(r.get("status", {}).get("purpose") == "json-format-migration" for r in runs):
        # Format conversion did not rerun business logic. Preserve its actual old
        # input evidence until a real JSON node run produces these deliverables.
        real_runs = [r for r in runs if r.get("status", {}).get("transport") == "json"]
        if not any(any(o.get("sha256") == i["sha256"] and o.get("file") == i["file"]
                       for o in r.get("outputs", [])) for r in real_runs for i in current):
            upstream = previous_manifest.get("upstream", [])
            unverified = previous_manifest.get("checks", {}).get("unverified_deliverables", [])
    rules = rules_snapshot(project)
    reasons = release_reasons(previous_manifest, current, upstream, rules, node)
    if not reasons:
        if not force:
            return None
        reasons = ["--force 强制发布（内容未变化）"]
    identity = identity_checks(root, node, by_id, enforce_identity, accept_identity_gaps)

    artifacts_dir.mkdir(exist_ok=True)
    batch_name, version = next_batch(artifacts_dir, today, artifact_slug(node))
    batch_dir = artifacts_dir / batch_name
    staging = artifacts_dir / f".{batch_name}.tmp"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True)

    run_outputs = run_batch_outputs(project, runs)
    content = ContentIndex(root)
    content.rebuild()
    deliverables = []
    copied = []
    stored_sources = {}
    for item in current:
        name = item["file"]
        run_item = run_outputs.get((name, item["sha256"]))
        key = (item["sha256"], item["bytes"])
        if key in stored_sources:
            source = {**stored_sources[key], "versioned_file": versioned_name(name, version), "content_reference": True}
        elif _reusable(root, previous.get(name), item["sha256"]):
            source = previous[name]
        elif _reusable(root, run_item, item["sha256"]):
            source = run_item
        elif (reference := content.find(item["sha256"], item["bytes"])):
            source = {"versioned_file": versioned_name(name, version), "artifact_file": reference, "content_reference": True}
        else:
            versioned = versioned_name(name, version)
            target = staging / "output" / versioned
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(output_dir / name, target)
            if sha256(target) != item["sha256"]:
                raise ReleaseError(f"{node['path']}: output/{name} 在发布过程中被改动")
            source = {"versioned_file": versioned, "artifact_file": f"{node['path']}/artifacts/{batch_name}/output/{versioned}"}
            copied.append(name)
        stored_sources.setdefault(key, source)
        deliverables.append(
            {"file": name, "versioned_file": source["versioned_file"], "artifact_file": source["artifact_file"],
             "content_reference": source.get("content_reference", False),
             "sha256": item["sha256"], "bytes": item["bytes"], "rows": item["rows"],
             **{key: item[key] for key in ("legacy_file", "legacy_sha256") if key in item}}
        )
    content.close()
    manifest = {
        "schema_version": 2,
        "node": node["id"],
        "path": node["path"],
        "version": version,
        "artifact": f"{node['path']}/artifacts/{batch_name}",
        "published_at": released_at,
        "deliverables": deliverables,
        "upstream": upstream,
        "rules": rules,
        "pending": node.get("pending", []),
        "notes": node.get("release_notes", []),
    }
    checks = {}
    if identity:
        checks["identity_coverage"] = identity
    if unverified and node.get("upstream"):
        checks["unverified_deliverables"] = unverified
    if checks:
        manifest["checks"] = checks
    write_report(staging / REPORT_NAME, node, version, released_at, previous_manifest, deliverables, output_dir, root, rules, reasons, manifest)
    write_json_atomic(staging / MANIFEST_NAME, manifest)
    replace_with_retry(staging, batch_dir)

    # output/ 的交付物本身就是发布内容（上面已按 sha256 与来源校验），无需回写。
    # 输出合同变化时只退役上一版 manifest 拥有、本版不再声明的稳定文件。
    current_files = {item["file"] for item in deliverables}
    for item in (previous_manifest or {}).get("deliverables", []):
        name = item.get("file")
        retired = output_dir / name if name else None
        if name and name not in current_files and retired and retired.is_file():
            retired.unlink()
    write_json_atomic(output_dir / MANIFEST_NAME, manifest)
    return {**manifest, "_copied": copied, "_reasons": reasons}


def select_nodes(payload: dict, nodes: list[dict], only: set[str] | None, lines: set[str] | None, include_on_demand: bool) -> list[dict]:
    """显式点名（only/lines）的节点不论触发方式都发布；否则只发布 auto 节点，include_on_demand 时全部发布。"""
    known_ids = {node["id"] for node in nodes}
    known_lines = {node.get("line", "U") for node in nodes}
    unknown = sorted((only or set()) - known_ids) + sorted((lines or set()) - known_lines)
    if unknown:
        raise ReleaseError(f"未知节点或产线：{', '.join(unknown)}")
    nodes = [node for node in nodes if publishable(node)]
    if only or lines:
        return [node for node in nodes if node["id"] in (only or set()) or node.get("line", "U") in (lines or set())]
    return [node for node in nodes if include_on_demand or not is_on_demand(payload, node)]


def release_all(root: Path, only: set[str] | None = None, dry_run: bool = False, lines: set[str] | None = None, include_on_demand: bool = False, force: bool = False, accept_identity_gaps: bool = False) -> dict:
    payload = json.loads((root / "pipeline.json").read_text(encoding="utf-8"))
    nodes = topological_order(payload["nodes"])
    by_id = {node["id"]: node for node in payload["nodes"]}
    selected = select_nodes(payload, nodes, only, lines, include_on_demand)
    skipped = [node for node in nodes if node not in selected and is_on_demand(payload, node)]
    errors = check_outputs(root, selected)
    if errors:
        raise ReleaseError("\n".join(errors))
    now = datetime.now().astimezone()
    released: dict[str, dict] = {}
    refused: list[str] = []
    for node in selected:
        if dry_run:
            print(f"[dry-run] {node['id']}: {len(node.get('outputs', []))} 个交付物")
            continue
        try:
            result = release_node(
                root, node, by_id, date.today().isoformat(), now.isoformat(timespec="seconds"), force,
                enforce_identity=not is_on_demand(payload, node), accept_identity_gaps=accept_identity_gaps,
            )
        except IdentityGapError as error:
            refused.append(str(error))
            print(f"{node['path']}: 拒绝发布（身份未承接），沿用当前版本")
            continue
        if result is None:
            print(f"{node['path']}: 未变化，沿用当前版本")
            continue
        copied, reasons = result.pop("_copied"), result.pop("_reasons")
        released[node["id"]] = result
        print(
            f"{node['path']}: {result['version']}  {len(result['deliverables'])} 个交付物（新存 {len(copied)}，其余引用），"
            f"pending {len(result['pending'])}；{'；'.join(reasons)}"
        )
    if skipped and not (only or lines):
        print("按需节点未发布（需要时用 --nodes/--lines/--all）：" + "、".join(node["path"] for node in skipped))
    if not dry_run and released:
        summary_path = repository_metadata(root, "release.json")
        previous = load_record(summary_path, root)["nodes"] if summary_path.is_file() else {}
        previous = {node_id: entry for node_id, entry in previous.items() if node_id in by_id}
        previous.update(
            {
                node_id: {
                    "path": manifest["path"],
                    "version": manifest["version"],
                    "artifact": manifest["artifact"],
                    "deliverables": [item["file"] for item in manifest["deliverables"]],
                    "pending": manifest["pending"],
                }
                for node_id, manifest in released.items()
            }
        )
        write_json_atomic(
            summary_path,
            {"schema_version": 1, "released_at": now.isoformat(timespec="seconds"), "nodes": previous},
        )
    if not dry_run and (released or not refused):
        if payload.get("html_contract"):
            from node_html import build_reports
            build_reports(root, {node["id"] for node in selected} if only or lines else None)
        write_status(root)
    if refused:
        raise IdentityGapError("\n".join(refused))
    return released


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nodes", help="只发布这些节点 id（逗号分隔，可点名按需节点），默认发布全部 auto 节点")
    parser.add_argument("--lines", help="发布这些产线的全部节点（逗号分隔，如 B,C），可与 --nodes 合用")
    parser.add_argument("--all", action="store_true", help="默认发布时同时包括按需节点")
    parser.add_argument("--force", action="store_true", help="交付物、上游、规则均未变化也新建发布批次（交付物仍只引用不复制）")
    parser.add_argument("--accept-identity-gaps", action="store_true", help="auto 节点身份未承接时仍发布，缺口写入 manifest checks")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--status-only", action="store_true", help="按当前各节点 manifest 重建 Markdown 状态和 HTML 快照")
    args = parser.parse_args(argv)
    if args.status_only:
        write_status(ROOT)
        print(f"已更新 {STATUS_NAME}、{HTML_NAME}")
        return 0
    try:
        release_all(
            ROOT,
            set(args.nodes.split(",")) if args.nodes else None,
            args.dry_run,
            set(args.lines.split(",")) if args.lines else None,
            args.all,
            args.force,
            args.accept_identity_gaps,
        )
    except ReleaseError as error:
        print(f"发布失败：{error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
