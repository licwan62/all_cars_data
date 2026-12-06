"""Recompute the US Audi and Chevrolet C/K slices on the staged website's own A0 rows."""
import csv
import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

import pandas as pd
from build_size_match_code_data import to_record, to_source

ROOT = Path(__file__).resolve().parents[4]
A1 = ROOT / "nodes/A1.压缩尺寸信息"
sys.path.insert(0, str(A1))
from src import run as compressor


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def apply(site):
    folder = site / "data/generated"
    manifest_path = folder / "size-match-data.json"
    manifest = json.loads(manifest_path.read_bytes())
    us = next(s for s in manifest["sources"] if s["name"] == "US")
    mapping_file = folder / "vehicle-codes.json"
    mapping = json.loads(mapping_file.read_bytes())
    codes = {("US", compressor.name_key(row["make"]), compressor.name_key(row["model"])): prefix
             for prefix, row in mapping["codes"].items()}
    local_map = json.loads((ROOT / "json/code-mapping/车型编码映射.json").read_bytes())
    for region, make, model, brand, member in local_map["rows"]:
        key = (region, compressor.name_key(make), compressor.name_key(model))
        prefix = brand + member
        if region == "US" and make == "Audi" and key not in codes:
            if prefix in mapping["codes"]:
                raise ValueError(f"Model prefix collision: {model} {prefix}")
            codes[key] = prefix
            mapping["codes"][prefix] = {"make": make, "model": model, "kinds": ["nonpick"]}
    shard_updates = {}
    for group in us["make_groups"]:
        make, kind = group["make"], group["kind"]
        if (make, kind) not in {("Audi", "nonpick"), ("Chevrolet", "pick")}:
            continue
        path = folder / group["records_path"]
        shard = json.loads(path.read_bytes())
        selected = {i: row["values"] for i, row in enumerate(shard["records"])
                    if make == "Audi" or re.fullmatch(r"[CK](?:10|20|30|1500|2500|3500)", row["model"])}
        if not selected:
            continue
        index = {v["DIMENSION-ID"]: i for i, v in selected.items()}
        frame = pd.DataFrame([{**v, "确认尺码": shard["records"][i]["size"]} for i, v in selected.items()]).fillna("")
        run = compressor.compress_line("US", frame, compressor.load_field_profile(A1 / "data" / compressor.FIELD_PROFILE), "US")
        tables = run["tables"]
        compressor.apply_codes(tables, codes, "US", "US")
        pickup = kind == "pick"
        sources = tables["sources"].groupby("记录序号")
        replacements = []
        for number, row in enumerate(tables["pickup_high" if pickup else "non_pickup_high"].to_dict("records"), 1):
            refs, facts = [], []
            for member in sources.get_group(number).to_dict("records"):
                pos = index[member["DIMENSION-ID"]]
                if member.get("车系"):
                    for key in ("车系", "标准MODEL", "车身形式", "标准版本"):
                        selected[pos][key] = member[key]
                refs.append([pos, member["YEAR"]])
                facts.append(to_source(member, pickup, selected[pos]))
            values = to_record(row, "US", pickup, facts)["values"]
            values["成员口径"] = row.get("成员口径", "单车型")
            for key in ("车形", "前宽系数", "匹配车长-MM", "插片指数", "BED-TYPE", "车系", "标准MODEL", "车身形式", "标准版本"):
                observed = {selected[i].get(key, "") for i, year in refs}
                if len(observed) == 1:
                    values[key] = observed.pop()
            replacements.append({"values": values, "refs": refs})
        assert {i for row in replacements for i, year in row["refs"]} == set(selected)
        retained = []
        for row in shard["compressed"]:
            indices = {i for i, year in row["refs"]}
            if indices & selected.keys():
                if indices - selected.keys():
                    raise ValueError("Mixed source group crosses trial boundary")
            else:
                retained.append(row)
        shard["compressed"] = sorted(retained + replacements, key=lambda row: (row["values"]["MODEL"], row["values"]["YEAR"]))
        raw = encoded(shard)
        path.write_bytes(raw)
        delta = len(shard["compressed"]) - group["compressed_count"]
        group.update(sha256=hashlib.sha256(raw).hexdigest(), compressed_count=len(shard["compressed"]))
        us["compressed_count"] += delta
        us["compressed_kind_counts"][kind] += delta
        shard_updates[(make, kind)] = shard
    for kind in {k for make, k in shard_updates}:
        if kind not in us.get("kind_bundles", {}):
            continue
        old = folder / us["kind_bundles"][kind]
        bundle = json.loads(gzip.decompress(old.read_bytes()))
        raw = gzip.compress(encoded([shard_updates.get((s["make"], kind), s) for s in bundle]), mtime=0)
        name = re.sub(r"[0-9a-f]{16}(?=\.json\.gz$)", hashlib.sha256(raw).hexdigest()[:16], old.name)
        (folder / name).write_bytes(raw)
        us["kind_bundles"][kind] = name
        if name != old.name:
            old.unlink()
    export = folder / us.get("csv_exports", {}).get("compressed", "size-match-data-US-compressed.csv")
    columns = us["compressed_columns"]
    if export.exists():
        with export.open(encoding="utf-8-sig", newline="") as handle:
            columns = next(csv.reader(handle))
    with export.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for group in us["make_groups"]:
            shard = json.loads((folder / group["records_path"]).read_bytes())
            writer.writerows(row["values"] for row in shard["compressed"])
    manifest["us_family_compression"] = {"source": "US A0 site snapshot", "model_mapping_sha256": hashlib.sha256(mapping_file.read_bytes()).hexdigest(),
        "shards": [list(key) for key in shard_updates], "combo_sha256": hashlib.sha256((A1/"data/车型组合.tsv").read_bytes()).hexdigest()}
    manifest_path.write_bytes(encoded(manifest))
    mapping_file.write_bytes(encoded(mapping))


if __name__ == "__main__":
    apply(Path(sys.argv[1]))
