"""Aggregate published full records by rule, or shipping size for TM. No re-matching."""
import hashlib
import json
from collections import Counter
from pathlib import Path


def reference_catalog():
    root = Path(__file__).resolve().parents[2] / "data"
    config = json.loads((root / "size-reference-groups.json").read_bytes())
    sizes = json.loads((root / "user-size-rules.json").read_bytes())["size"]
    codes, groups = {}, []
    for prefix, label, names in config["groups"]:
        groups.append([prefix, label])
        for index, size in enumerate(names):
            code = sizes[size]["generic"]
            if code != f"{prefix}{index}" or size in codes:
                raise ValueError(f"Check size reference mapping for {size}: {code}")
            codes[size] = code
    return {"groups": groups, "codes": codes, "aliases": config["aliases"]}


def build_heat(site):
    data = site / "data/generated"
    manifest = json.loads((data / "size-match-data.json").read_bytes())
    version = manifest["origin"]["a0_version"]
    rules = json.loads((data / "size-rules.json").read_bytes())
    stores = json.loads((data / "store-groups.json").read_bytes())
    if any(src["source"]["version"] != version for src in (rules, stores)):
        raise ValueError("Size heat needs matching A0 records, rules and stores")
    result = {"version": version, "step_mm": 50, "catalog": reference_catalog(), "sources": {}}
    for source in manifest["sources"]:
        key = source["name"]
        if key not in ("US", "EU", "RU", "TM"):
            continue
        region = "US" if key == "TM" else key
        ids = {row["规则ID"] for row in rules["regions"][region]["rows"]}
        keys = {row["发货尺码"] for row in stores["stores"][key]} if key == "TM" else ids
        buckets = {code: Counter() for code in sorted(keys)}
        seen = set()
        for group in source["make_groups"]:
            raw = (data / group["records_path"]).read_bytes()
            if hashlib.sha256(raw).hexdigest() != group["sha256"]:
                raise ValueError("Size heat input mismatch: " + group["records_path"])
            for record in json.loads(raw)["records"]:
                values = record["values"]
                rule = values.get("规则ID")
                if not rule:
                    continue
                identity = values["DIMENSION-ID"]
                length = int(values["L-MM"])
                if not identity or identity in seen or rule not in ids or length <= 0:
                    raise ValueError(f"Invalid size heat record: {key} {identity}")
                seen.add(identity)
                code = values["SIZE"] if key == "TM" else rule
                buckets[code][length // result["step_mm"]] += 1
        result["sources"][key] = buckets
    (data / "size-reference-heat.json").write_text(
        json.dumps(result, ensure_ascii=False, sort_keys=True, separators=(",", ":")), encoding="utf8")
