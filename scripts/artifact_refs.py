"""artifact 引用：交付物字节只存一次，其他地方按 (节点, 版本, 文件, sha256) 引用。

- 发布时内容未变的交付物不再复制，``artifact_file`` 指向最早保存这份字节的批次文件
  （发布批次 ``output/名称-<版本>.ext``，或节点运行批次 ``run.json`` 登记的 ``output/名称-<版本>.ext``）；
  因此 ``versioned_file`` 的版本后缀可以早于 manifest 的 ``version``。
- ``check_deliverable_source`` 供追踪与结构校验共用；``referenced_batches`` 供归档按引用计数保护批次。
"""

from __future__ import annotations

import hashlib
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))  # 共享模块在 lib/

from content_store import resolve_source
from node_paths import node_output, node_page, load_record  # noqa: E402

VERSION = re.compile(r"^\d{8}_\d{2,}$")
BATCH_NAME = re.compile(r"^(\d{4}-\d{2}-\d{2})_(\d{2,})_")
RUN_RECORD = "run.json"
MANIFEST = "manifest.json"


def batch_sort_key(path: Path) -> tuple[str, int, str]:
    name = path.name
    match = BATCH_NAME.match(name)
    return (match[1], int(match[2]), name) if match else (name, 0, name)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def versioned_name(file_name: str, version: str) -> str:
    path = Path(file_name)
    return path.with_name(f"{path.stem}-{version}{path.suffix}").as_posix()


def version_of(file_name: str, versioned_file: str) -> str | None:
    """``versioned_file`` 是 ``file_name`` 加 ``-YYYYMMDD_NN`` 后缀时返回该版本，否则 None。"""
    path = Path(file_name)
    prefix = path.with_name(f"{path.stem}-").as_posix()
    if not (versioned_file.startswith(prefix) and versioned_file.endswith(path.suffix)):
        return None
    version = versioned_file[len(prefix): len(versioned_file) - len(path.suffix) if path.suffix else None]
    return version if VERSION.match(version) else None


def check_deliverable_source(root: Path, manifest: dict, item: dict) -> str | None:
    """校验交付物来源记录，返回错误说明；只检查命名与存在性，内容一致性由调用方按需比对。"""
    name = item["file"]
    versioned = item.get("versioned_file") or ""
    source = item.get("artifact_file") or ""
    stored = version_of(name, versioned)
    if stored is None:
        return f"{name} 的 versioned_file {versioned!r} 不是 {versioned_name(name, '<YYYYMMDD_NN>')}"
    released = manifest.get("version", "")
    if not VERSION.fullmatch(released):
        return f"manifest 版本 {released!r} 格式无效"
    if (stored[:8], int(stored[9:])) > (released[:8], int(released[9:])):
        return f"{name} 的存储版本 {stored} 晚于 manifest 版本 {released}"
    if not item.get("content_reference") and not source.endswith(f"/output/{versioned}"):
        return f"{name} 的 artifact_file {source!r} 应以 /output/{versioned} 结尾"
    if not resolve_source(root, source).is_file():
        return f"来源 {source} 不存在"
    return None


def batch_of(artifact_file: str) -> str | None:
    """``nodes/<节点>/artifacts/<批次>/...`` → ``nodes/<节点>/artifacts/<批次>``（节点可嵌套，如 D2.链接分析/皮卡）。"""
    parts = artifact_file.split("/")
    if "artifacts" not in parts[1:]:
        return None
    index = parts.index("artifacts", 1)
    return "/".join(parts[:index + 2]) if len(parts) > index + 1 else None


def record_references(record: dict) -> set[str]:
    """manifest.json / run.json 引用到的批次（含自身所在批次）。"""
    refs: set[str] = set()
    if record.get("artifact"):
        refs.add(record["artifact"])
    for item in record.get("deliverables", []) + record.get("outputs", []):
        refs.add(batch_of(item.get("artifact_file") or ""))
    for upstream in record.get("upstream", []) + record.get("inputs", []):
        if upstream.get("artifact"):
            refs.add(upstream["artifact"])
        for item in upstream.get("files", [upstream]):
            refs.add(batch_of(item.get("artifact_file") or ""))
    rules = record.get("rules", {})
    for item in (rules.get("files", []) if isinstance(rules, dict) else rules):
        refs.add(batch_of(item.get("artifact_file") or ""))
    for item in record.get("code", {}).get("files", []) + record.get("extra_records", []):
        refs.add(batch_of(item.get("artifact_file") or ""))
    refs.discard(None)
    return refs


def _load(path: Path, root: Path) -> dict | None:
    try:
        return load_record(path, root)
    except (OSError, ValueError):
        return None


def referenced_batches(root: Path, nodes: list[dict], keep_batches: set[str] = frozenset()) -> set[str]:
    """当前各节点 output/manifest.json 与 keep_batches 直接或间接引用的全部批次（相对仓库的 posix 路径）。"""
    pending: list[str] = list(keep_batches)
    for node in nodes:
        for name in (MANIFEST, "html_manifest.json"):
            manifest = _load(node_output(root, node) / name, root)
            if manifest:
                pending.extend(record_references(manifest))
    seen: set[str] = set()
    while pending:
        batch = pending.pop()
        if batch in seen:
            continue
        seen.add(batch)
        for name in (MANIFEST, RUN_RECORD):
            record = _load(root / batch / name, root)
            if record:
                pending.extend(record_references(record) - seen)
    return seen


def reference_cycles(root: Path, nodes: list[dict]) -> list[str]:
    """Detect cycles reachable from current manifests; self-batch bookkeeping is normal."""
    roots = set()
    for node in nodes:
        for name in (MANIFEST, "html_manifest.json"):
            manifest = _load(node_output(root, node) / name, root)
            if manifest:
                roots.update(record_references(manifest))
    done, stack, errors = set(), [], []
    def visit(batch):
        if batch in stack:
            errors.append("artifact引用循环: " + " -> ".join(stack[stack.index(batch):] + [batch]))
            return
        if batch in done:
            return
        stack.append(batch)
        for name in (MANIFEST, RUN_RECORD):
            record = _load(root / batch / name, root)
            if record:
                for source in sorted(record_references(record) - {batch}):
                    visit(source)
        stack.pop()
        done.add(batch)
    for batch in sorted(roots):
        visit(batch)
    return errors
