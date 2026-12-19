"""Install a verified site bundle on the ECS host; invoked through Workbench."""
from __future__ import annotations

import csv
import hashlib
import json
import os
import re
import sys
import tempfile
import uuid
from datetime import datetime
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


PUBLISHER = "pipeline_carstable_to_webapp"
MANIFEST = "release-manifest.json"
REMOTE_BUNDLE = re.compile(r"codex-car-publish-[0-9a-f]{32}\.zip")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_release(raw: bytes) -> dict:
    release = json.loads(raw)
    if release.get("publisher") != PUBLISHER:
        raise ValueError("Unexpected site publisher")
    files = release.get("files")
    if not isinstance(files, dict) or "index.html" not in files:
        raise ValueError("site release has no site entry point")
    if datetime.fromisoformat(release["published_at"]).utcoffset() is None:
        raise ValueError("site release timestamp needs a time zone")
    for name, digest in files.items():
        path = PurePosixPath(name)
        if (not path.parts or path.is_absolute() or ".." in path.parts
                or "\\" in name or ":" in name or str(path) != name or path.parts[0] == "_publishers"
                or not isinstance(digest, str) or re.fullmatch(r"[a-f0-9]{64}", digest) is None):
            raise ValueError(f"Invalid site release entry: {name!r}")
    return release


def same_files(site: Path, files: dict[str, str]) -> bool:
    observed = set()
    for path in site.rglob("*"):
        if path.is_symlink():
            return False
        if path.is_file():
            relative = path.relative_to(site).as_posix()
            if relative not in files or sha256_file(path) != files[relative]:
                return False
            observed.add(relative)
    return observed == set(files)


def atomic_manifest(path: Path, raw: bytes) -> None:
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temporary = Path(stream.name)
        stream.write(raw)
    try:
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def match_rows(site, path, files):
    if path not in files:
        return {}
    if sha256_file(site / path) != files[path]:
        raise ValueError(f"Match data SHA mismatch: {path}")
    with (site / path).open(encoding="utf-8-sig", newline="") as stream:
        rows = {}
        for row in csv.DictReader(stream):
            key = row["DIMENSION-ID"]
            if not key or key in rows:
                raise ValueError(f"Missing or duplicate DIMENSION-ID in {path}: {key}")
            rows[key] = row
        return rows


def change_log(previous, old, site, release):
    before, after = old["files"], release["files"]
    paths = sorted(p for p in before.keys() | after.keys() if before.get(p) != after.get(p))
    entries = []
    sizes = ("SIZE", "自动尺码", "匹配尺码", "发货尺码", "OZON尺码")
    groups, counts = {}, {}
    for path in paths:
        match = re.fullmatch(r"data/generated/size-match-data-(.+)-full\.csv", path)
        if not match:
            continue
        market = match[1]
        left = match_rows(previous, path, before)
        right = match_rows(site, path, after)
        for key in sorted(left.keys() | right.keys()):
            a, b = left.get(key, {}), right.get(key, {})
            fields = [k for k in dict.fromkeys((*sizes, *a, *b)) if a.get(k, "") != b.get(k, "")]
            if not fields:
                continue
            if not a or not b:
                kind = "新增车型" if b else "移除车型"
                fields = [k for k in fields if k in sizes or k in ("L-MM", "W-MM", "H-MM")]
            elif fields[0] in sizes:
                counts[market] = counts.get(market, 0) + 1
                k = fields[0]
                kind = f"{'尺码' if k == 'SIZE' else k} {a.get(k) or '空'} → {b.get(k) or '空'}"
            else:
                kind = "参数更新"
            changes = " · ".join(f"{k} {a.get(k) or '空'} → {b.get(k) or '空'}" for k in fields)
            groups.setdefault((market, kind), []).append(f"{key}｜{changes}")
    for (market, kind), rows in groups.items():
        entries.append(dict(title=f"{market} · {kind}（{len(rows)} 条）", category="尺寸匹配",
                            body="\n".join(rows)))
    datasets = {
        "size-rules": "尺码规则", "size-ref": "尺码参照", "size-match": "尺码配对",
        "sales-year": "年度销量", "pickup-sales": "皮卡销量", "batch-fitment": "批量适配",
        "vehicle-": "车型资料", "store-": "店铺分组", "eu-generations": "欧洲车型代际",
    }
    data = [p for p in paths if p.startswith("data/")]
    labels = sorted({next((v for k, v in datasets.items() if Path(p).name.startswith(k)),
                          "尺码图" if p.startswith("data/source/html/") else "其他数据") for p in data})
    if paths:
        title = "、".join(labels) + "更新" if data else "页面更新 · 数据文件无变化"
        if counts:
            title = "尺码变化 · " + "、".join(f"{k} {v} 条" for k, v in counts.items()) + "｜" + title
        detail = [e["title"] for e in entries]
        detail += [("新增" if p not in before else "移除" if p not in after else "更新") + "  " + p for p in paths]
        entries.insert(0, dict(title=title, category="版本摘要",
                               body=f"共变更 {len(paths)} 个文件，其中数据文件 {len(data)} 个。\n" + "\n".join(detail)))
    return dict(previous=previous.parent.name, published=release["published_at"], entries=entries)


def install_release(archive: Path, archive_sha: str, live: Path, releases: Path) -> dict:
    if sha256_file(archive) != archive_sha:
        raise ValueError("ECS bundle SHA-256 does not match")
    with ZipFile(archive) as bundle:
        raw = bundle.read(MANIFEST)
        release = read_release(raw)
        files = release["files"]
        members = bundle.namelist()
        if len(members) != len(files) + 1 or set(members) != {MANIFEST, *("car/" + name for name in files)}:
            raise ValueError("ECS bundle does not match its site release manifest")

        manifest_sha = hashlib.sha256(raw).hexdigest()
        result = {"files": len(files), "manifest_sha256": manifest_sha, "published_at": release["published_at"]}
        if live.is_symlink():
            current = live.resolve(strict=True)
            if current.parent.parent != releases.resolve() or current.name != "car":
                raise ValueError("ECS site link points outside managed releases")
            current_manifest = current.parent / MANIFEST
            old_raw = current_manifest.read_bytes()
            old = read_release(old_raw)
            parent = release.get("parent_manifest_sha256")
            if parent and hashlib.sha256(old_raw).hexdigest() != parent and old["files"] != files:
                raise ValueError("The active site changed after layout validation; rebuild against its current release")
            if datetime.fromisoformat(old["published_at"]) > datetime.fromisoformat(release["published_at"]):
                raise ValueError("ECS is already serving a newer site release")
            if old["files"] == files and same_files(current, files):
                if old_raw != raw:
                    atomic_manifest(current_manifest, raw)
                return dict(result, action="unchanged" if old_raw == raw else "reused", release=current.parent.name)
        elif live.exists():
            raise ValueError("ECS site path exists and is not a managed link")

        name = f"{manifest_sha[:16]}-{uuid.uuid4().hex[:12]}"
        ready = releases / name
        with tempfile.TemporaryDirectory(prefix=".car-stage-", dir=releases) as directory:
            stage = Path(directory) / "release"
            for relative, expected in files.items():
                payload = bundle.read("car/" + relative)
                if hashlib.sha256(payload).hexdigest() != expected:
                    raise ValueError(f"ECS file does not match the site release: {relative}")
                path = stage / "car" / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(payload)
            (stage / MANIFEST).write_bytes(raw)
            if live.is_symlink():
                log = change_log(current, old, stage / "car", release)
                (stage / "changes.json").write_text(json.dumps(log, ensure_ascii=False), encoding="utf8")
                result["changes"] = len(log["entries"])
            stage.rename(ready)

        temporary = live.with_name(f".{live.name}-{uuid.uuid4().hex}")
        try:
            temporary.symlink_to(ready / "car", target_is_directory=True)
            os.replace(temporary, live)
        finally:
            temporary.unlink(missing_ok=True)
        return dict(result, action="installed", release=name)


def main() -> None:
    import fcntl

    archive, archive_sha = Path(sys.argv[1]), sys.argv[2]
    if archive.parent != Path("/tmp") or not REMOTE_BUNDLE.fullmatch(archive.name) or archive.is_symlink():
        raise ValueError("Unexpected ECS upload path")
    os.umask(0o022)
    releases = Path("/srv/car-publish/releases")
    live = Path("/srv/www/car")
    try:
        with (releases.parent / ".publish.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            print(json.dumps(install_release(archive, archive_sha, live, releases)))
    finally:
        archive.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
