"""Build the EU generation view from the site's full rows and EU source links."""
import csv
import hashlib
import json
import re
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]


def load(path):
    return json.loads(path.read_bytes())


def year_segments(years):
    spans = []
    for year in sorted(years):
        if spans and spans[-1][1] == year - 1:
            spans[-1][1] = year
        else:
            spans.append([year, year])
    return "、".join(str(a) if a == b else f"{a}–{b}" for a, b in spans)


def build_generations(site):
    generated = site / "data/generated"
    manifest = load(generated / "size-match-data.json")
    eu = next(s for s in manifest["sources"] if s["name"] == "EU")
    records = {}
    for group in eu["make_groups"]:
        shard = load(generated / group["records_path"])
        for row in shard["records"]:
            v = row["values"]
            records[v["DIMENSION-ID"]] = v
    if len(records) != eu["record_count"]:
        raise ValueError("EU full-row identity count mismatch")
    evidence = {}

    def interface(node, file):
        path = ROOT / "json" / node / file
        evidence[node + "/" + file] = hashlib.sha256(path.read_bytes()).hexdigest()
        return load(path)

    mapping = dict(interface("dimension-library", "来源映射_EU.json")["rows"])
    if set(mapping.values()) != set(records):
        raise ValueError("EU source mapping and site refer to different dimension identities")
    raw = interface("dimension-crawler", "EU/KtypeMatched.json")
    sys.path.insert(0, str(ROOT / "lib"))
    from regional_size_common import read_repaired_csv
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "KtypeMatched.csv"
        with path.open("w", encoding="utf8", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(raw["columns"])
            writer.writerows(raw["rows"])
        matches, _ = read_repaired_csv(path)

    def key(v):
        return (v["MAKE"], v["MODEL"], v["代际"] or "", "" if v["代际"] else v["DIMENSION-ID"])

    groups = defaultdict(list)
    for v in records.values():
        groups[key(v)].append(v)
    dimension_labels = defaultdict(set)
    owners = defaultdict(set)
    for r in matches.itertuples(index=False):
        v = records[mapping["EU-KTYPE-MAP-" + r.id]]
        dg = (v["MAKE"], v["MODEL"], r.DIMENSION_GROUP_ID)
        dimension_labels[dg].add(r.Generation)
        owners[dg].add(key(v))
    aliases = defaultdict(set)
    references = defaultdict(dict)
    priority = set()
    for dg, labels in dimension_labels.items():
        affected = owners[dg]
        all_labels = labels | {k[2] for k in affected}
        if len(all_labels) < 2:
            continue
        outcomes = {(v["SHAPE"], v["自动尺码"]) for k in affected for v in groups[k]}
        for k in affected:
            aliases[k].update(all_labels - {k[2]})
            references[k][dg[2]] = sorted(all_labels)
            if len(outcomes) > 1:
                priority.add(k)

    def summarize(rows):
        years = set()
        for r in rows:
            endpoints = [int(y) for y in re.findall(r"\d{4}", r["YEAR"])]
            if endpoints:
                years.update(range(endpoints[0], endpoints[-1] + 1))
        ranges = []
        for field in ("L-MM", "W-MM", "H-MM"):
            numbers = [int(r[field]) for r in rows if str(r[field]).isdigit() and int(r[field]) > 0]
            ranges.append("—" if not numbers else str(min(numbers)) if min(numbers) == max(numbers) else f"{min(numbers)}–{max(numbers)}")
        return [year_segments(years) or "年份待核", *ranges]

    result = []
    for k, rows in groups.items():
        branches = defaultdict(list)
        for v in rows:
            version = re.sub(r"\bL\d{3,5}\s+W\d{3,5}\s+H\d{3,5}\b", "", v["版本"], flags=re.I).strip()
            config = " · ".join(filter(None, (v["结构"], version, v["CAB"], v["BED"])))
            branches[(config, v["SHAPE"], v["自动尺码"])].append(v)
        shapes = sorted({v["SHAPE"] for v in rows})
        sizes = sorted({v["自动尺码"] for v in rows})
        result.append(dict(make=k[0], model=k[1], gen=k[2], aliases=sorted(aliases[k]),
                           refs=references[k], review=2 if k in priority else int(bool(aliases[k]) or not k[2]),
                           summary=summarize(rows), shapes=shapes, sizes=sizes, count=len(rows),
                           configs=[[c, sh, sz, *summarize(rs)] for (c, sh, sz), rs in sorted(branches.items())]))
    payload = dict(groups=result, labels=manifest["shape_labels"], evidence=evidence, origin=manifest["origin"])
    (generated / "eu-generations.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
