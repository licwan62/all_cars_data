"""Aggregate published full records by rule, or shipping size for TM. No re-matching."""
import hashlib
import json
from collections import Counter, defaultdict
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


def display_category(values, split):
    category = values.get("分类") or "未分类"
    if category != split["source"]:
        return category
    body = values.get("结构") or values.get("TYPE")
    if body in split["separate_bodies"]:
        return split["separate_bodies"][body]
    if body in split["minivan_bodies"] or values.get("车形") in split["minivan_shapes"]:
        return "Minivan"
    return category


def build_heat(site):
    data = site / "data/generated"
    config = Path(__file__).resolve().parents[2] / "data/size-reference-groups.json"
    split = json.loads(config.read_bytes())["vehicle_split"]
    columns = ["DIMENSION-ID", "MAKE", "MODEL", "YEAR", "结构", "版本", "CAB", "BED",
               "L-MM", "SIZE", "匹配尺码", "原因"]
    manifest = json.loads((data / "size-match-data.json").read_bytes())
    version = manifest["origin"]["a0_version"]
    rules = json.loads((data / "size-rules.json").read_bytes())
    stores = json.loads((data / "store-groups.json").read_bytes())
    if any(src["source"]["version"] != version for src in (rules, stores)):
        raise ValueError("Size heat needs matching A0 records, rules and stores")
    result = {"version": version, "step_mm": 50, "catalog": reference_catalog(), "sources": {}, "distribution": {}}
    for source in manifest["sources"]:
        key = source["name"]
        if key not in ("US", "EU", "RU", "TM"):
            continue
        region = "US" if key == "TM" else key
        ids = {row["规则ID"] for row in rules["regions"][region]["rows"]}
        keys = {row["发货尺码"] for row in stores["stores"][key]} if key == "TM" else ids
        buckets = {code: Counter() for code in sorted(keys)}
        # Vehicle category is independent of the size assigned to it. Retain
        # unmatched lengths and keep missing lengths outside the histogram.
        categories = defaultdict(lambda: defaultdict(Counter))
        missing = Counter()
        # Use the exact length for inclusive rule boundaries, not rounded bin centres.
        windows = {}
        for row in rules["regions"][region]["rows"]:
            name = row["尺码"] if key == "TM" else row["规则ID"]
            upper = int(row.get("长_mm") or row["长上限"])
            margin = int(row.get("余量长上限_mm") or rules["regions"][region]["length_tolerance"])
            if name in keys:
                windows[name] = (max(0, upper - margin), upper)
        within = defaultdict(lambda: defaultdict(Counter))
        vehicles = []
        seen = set()
        for group in source["make_groups"]:
            raw = (data / group["records_path"]).read_bytes()
            if hashlib.sha256(raw).hexdigest() != group["sha256"]:
                raise ValueError("Size heat input mismatch: " + group["records_path"])
            for record in json.loads(raw)["records"]:
                values = record["values"]
                rule = values.get("规则ID")
                identity = values["DIMENSION-ID"]
                category = display_category(values, split)
                length = int(values.get("L-MM") or 0)
                if not identity or identity in seen or (rule and (rule not in ids or length <= 0)):
                    raise ValueError(f"Invalid size heat record: {key} {identity}")
                seen.add(identity)
                code = (values["SIZE"] if key == "TM" else rule) if rule else "unmatched"
                vehicles.append([str(values.get(k) or "") for k in columns] + [category, code])
                if length <= 0:
                    missing[category] += 1
                    continue
                index = length // result["step_mm"]
                categories[category][code][index] += 1
                for target, (low, high) in windows.items():
                    if low <= length <= high:
                        outcome = "unmatched" if not rule else "same" if code == target else "other"
                        within[category][target][outcome] += 1
                if rule:
                    buckets[code][index] += 1
        # Fetch only the selected market, and only after a reader requests a list.
        table = {"schema": "vehicle-pipeline/table-v1", "columns": columns + ["展示分类", "分组键"],
                 "rows": vehicles}
        payload = json.dumps(table, ensure_ascii=False, separators=(",", ":")).encode()
        file = f"size-reference-models-{key}.json"
        (data / file).write_bytes(payload)
        result["distribution"][key] = {"categories": categories, "missing": missing, "within": within,
                                       "models": file, "sha256": hashlib.sha256(payload).hexdigest()}
        result["sources"][key] = buckets
    (data / "size-reference-heat.json").write_text(
        json.dumps(result, ensure_ascii=False, sort_keys=True, separators=(",", ":")), encoding="utf8")
