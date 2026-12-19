"""Restore a pinned local snapshot. Ordinary test runs do not contact ECS."""

import hashlib
import json
import os
from tempfile import NamedTemporaryFile
from pathlib import Path
from zipfile import ZipFile
from settings import REPO, FIXTURES, EVIDENCE


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def install(target, data):
    if target.is_file() and target.read_bytes() == data:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, delete=False) as stream:
        temporary = Path(stream.name)
        stream.write(data)
    try:
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)


def extract(path, output, expected):
    if digest(path) != expected:
        raise ValueError(f"Fixture SHA256 mismatch: {path}")
    with ZipFile(path) as items:
        for item in items.infolist():
            target = (output / item.filename).resolve()
            if not target.is_relative_to(output):
                raise ValueError(f"Invalid fixture member: {item.filename}")
            if not item.is_dir():
                install(target, items.read(item))


def main():
    manifest = json.loads((EVIDENCE / "fixture-manifest.json").read_text("utf8"))
    extract(FIXTURES / manifest["archive"], FIXTURES, manifest["archiveSha256"])
    car = FIXTURES / "site/car"
    extract(REPO / manifest["a2Package"], car, manifest["a2Sha256"])
    registry = car / "_publishers/registry.json"
    registry.parent.mkdir(exist_ok=True)
    install(registry, b'{"publishers":{}}')
    for rel, expected in manifest["standaloneAssets"].items():
        if digest(FIXTURES / "site" / rel) != expected:
            raise ValueError(f"Staged file mismatch: {rel}")
    logo_root = REPO.parent / "Car-Logos-Dataset/data/images"
    tree = hashlib.sha256()
    for item in sorted(logo_root.rglob("*")):
        if item.is_file():
            tree.update(
                item.relative_to(logo_root).as_posix().encode()
                + b"\x00"
                + bytes.fromhex(digest(item))
            )
    if tree.hexdigest() != manifest["logoTreeSha256"]:
        raise ValueError(f"Logo fixture mismatch: {logo_root}")
    print(f"Verified application fixtures in {FIXTURES}")


if __name__ == "__main__":
    main()
