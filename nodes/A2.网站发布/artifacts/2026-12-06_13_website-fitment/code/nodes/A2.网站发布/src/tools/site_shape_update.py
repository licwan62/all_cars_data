"""Update only published SHAPE values on a pinned site, preserving its vehicle identities."""
import csv
import gzip
import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

from cover_shape_names import CHINESE_NAMES, PROFILES
from eu_generations import build_generations


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def update_shapes(site, shape_path):
    table = json.loads(shape_path.read_bytes())
    columns = table["columns"]
    lookup = {r[columns.index("DIMENSION-ID")]: r[columns.index("SHAPE")] for r in table["rows"]}
    allowed = set(CHINESE_NAMES.values())
    if len(lookup) != len(table["rows"]) or not set(lookup.values()) <= allowed:
        raise ValueError("正式 SHAPE 字段或主键无效")
    folder = site / "data/generated"
    manifest_path = folder / "size-match-data.json"
    manifest = json.loads(manifest_path.read_bytes())
    legacy = set()
    changed_ids = set()
    for source in manifest["sources"]:
        for mode in ("full", "compressed"):
            path = folder / source["csv_exports"][mode]
            with path.open(encoding="utf-8-sig", newline="") as stream:
                reader = csv.DictReader(stream)
                fields = reader.fieldnames
                exports = list(reader)
            keys = [key for key in fields if key != "SHAPE"]
            updates = defaultdict(set)
            for group in source["make_groups"]:
                shard_path = folder / group["records_path"]
                shard = json.loads(shard_path.read_bytes())
                records = shard["records"]
                items = records if mode == "full" else shard["compressed"]
                for item in items:
                    values = item["values"]
                    if mode == "full":
                        identity = values["DIMENSION-ID"]
                        label = lookup.get(identity)
                        if label is not None and label != values["SHAPE"]:
                            changed_ids.add(identity)
                        if label is None:
                            # Older online identities retain their previous classification.
                            label = values["SHAPE"]
                            if label not in allowed:
                                label = CHINESE_NAMES[label]
                            legacy.add(identity)
                    else:
                        label = " / ".join(dict.fromkeys(records[i]["values"]["SHAPE"] for i, _ in item["refs"]))
                    values["SHAPE"] = label
                    updates[tuple(str(values.get(k, "")) for k in keys)].add(label)
                raw = encoded(shard)
                shard_path.write_bytes(raw)
                group["sha256"] = hashlib.sha256(raw).hexdigest()
            with path.open("w", encoding="utf-8-sig", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=fields)
                writer.writeheader()
                for row in exports:
                    candidates = updates[tuple(row[k] for k in keys)]
                    if len(candidates) != 1:
                        raise ValueError(f"CSV identity ambiguity in {path.name}: {row['MODEL']}")
                    row["SHAPE"] = next(iter(candidates))
                    writer.writerow(row)
        for kind, name in list(source["kind_bundles"].items()):
            groups = [g for g in source["make_groups"] if g["kind"] == kind]
            raw = gzip.compress(encoded([json.loads((folder / g["records_path"]).read_bytes()) for g in groups]), mtime=0)
            new = re.sub(r"[0-9a-f]{16}(?=\.json\.gz$)", hashlib.sha256(raw).hexdigest()[:16], name)
            (folder / new).write_bytes(raw)
            if new != name:
                (folder / name).unlink()
            source["kind_bundles"][kind] = new
    manifest["shape_labels"] = {label: dict(label=label, description=desc, code=code) for code,(label,desc) in PROFILES.items()}
    reviews = {}
    for values in table["rows"]:
        row = dict(zip(columns, values))
        if row["SHAPE_METHOD"] == "reviewed_profile":
            reviews[row["DIMENSION-ID"]] = {
                "status": row["SHAPE_STATUS"], "year": row["SHAPE_YEAR"],
                "alternates": json.loads(row["SHAPE_ALTERNATES"]),
                "source": json.loads(row["SHAPE_SOURCE"])[0],
            }
    manifest["shape_reviews"] = reviews
    digest = hashlib.sha256(shape_path.read_bytes()).hexdigest()
    manifest["shape_source"] = dict(node="shape-classification", sha256=digest, legacy_ids=sorted(legacy))
    manifest_path.write_bytes(encoded(manifest))
    build_generations(site)
    return dict(shape_source_sha256=digest, legacy_ids=len(legacy), changed_shape_ids=sorted(changed_ids))
