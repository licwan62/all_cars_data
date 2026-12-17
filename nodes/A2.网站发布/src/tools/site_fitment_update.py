"""Apply published shape exclusions to a pinned ECS release by dimension ID and year."""
import csv
import gzip
import hashlib
import json
import re

from build_publish_site import build_size_match_code_data, build_size_rules_data
from build_size_match_data import write_json
from regional_charts import render_markets
from run import PROJECT, ROOT, configuration, pin_inputs

ID = "DIMENSION-ID"
SIZES = ("SIZE", "自动尺码", "匹配尺码", "发货尺码", "候选")
MATCH = (*SIZES, "OZON尺码", "规则ID", "长度余量", "自动长度余量", "原因", "相差数值")


def load(path):
    return json.loads(path.read_bytes())


def update_record(record, match):
    values = record["values"]
    for key in MATCH:
        if key in values or key in match:
            values[key] = match.get(key, "")
    if "确认尺码" in values:
        values["确认尺码"] = match["SIZE"]
    record["size"] = match["SIZE"]


def regroup(old, new, affected):
    """Replace entire overlapping A1 groups only when both releases cover identical source years."""
    def memberships(shard):
        return [set((shard["records"][i]["values"][ID], year) for i, year in row["refs"])
                for row in shard["compressed"]]
    before, after = memberships(old), memberships(new)
    scope = set().union(*(group for group in [*before, *after] if any(key in affected for key, year in group)))
    # Some store lines publish full records without any corresponding compressed row.
    if not scope:
        return
    while True:
        expanded = set().union(*(group for group in [*before, *after] if group & scope))
        if expanded == scope:
            break
        scope = expanded
    for title, groups in (("baseline", before), ("candidate", after)):
        missing = scope - set().union(*(g for g in groups if g & scope))
        if missing:
            raise ValueError(f"Source-year coverage changed in {old['name']}/{old['make']}: {title} missing {sorted(missing)[:12]}")
    positions = {r["values"][ID]: i for i, r in enumerate(old["records"])}
    new_rows = []
    for row, group in zip(new["compressed"], after):
        if not group & scope:
            continue
        refs = []
        for i, year in row["refs"]:
            values = new["records"][i]["values"]
            pos = positions[values[ID]]
            current = old["records"][pos]["values"]
            for key in ("SIZE", "SHAPE", "MAKE", "MODEL", "YEAR", "L-MM", "W-MM", "H-MM", "尺寸组销量", "市场潜力"):
                if current.get(key) != values.get(key):
                    raise ValueError(f"Conflicting {key} for {values[ID]}")
            refs.append([pos, year])
        new_rows.append(dict(row, refs=refs))
    keep = [row for row, group in zip(old["compressed"], before) if not group & scope]
    old["compressed"] = sorted(keep + new_rows, key=lambda r: (r["values"]["MODEL"], r["values"]["YEAR"]))


def refresh_files(folder, source, touched):
    for kind, name in list(source["kind_bundles"].items()):
        if kind not in touched:
            continue
        shards = [load(folder / g["records_path"]) for g in source["make_groups"] if g["kind"] == kind]
        raw = gzip.compress(json.dumps(shards, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
        filename = re.sub(r"[0-9a-f]{16}(?=\.json\.gz$)", hashlib.sha256(raw).hexdigest()[:16], name)
        (folder / filename).write_bytes(raw)
        if filename != name:
            (folder / name).unlink()
        source["kind_bundles"][kind] = filename
    for mode, name in source["csv_exports"].items():
        path = folder / name
        with path.open(encoding="utf-8-sig", newline="") as stream:
            fields = next(csv.reader(stream))
        with path.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, fields, extrasaction="ignore")
            writer.writeheader()
            for g in source["make_groups"]:
                shard = load(folder / g["records_path"])
                writer.writerows(r["values"] for r in shard["records" if mode == "full" else "compressed"])


def apply(site, batch, work, changed_shape_ids=()):
    node, nodes = configuration()
    inputs = pin_inputs(batch, node, nodes, work / "upstream")
    a0, a1 = (work / "upstream" / name for name in ("size-calculation", "size-compression"))
    fresh = work / "fitment"
    build_size_rules_data(a0, fresh)
    build_size_match_code_data(a1, fresh, a0)
    folder = site / "data/generated"
    name = "size-match-data.json"
    manifest, latest = load(folder / name), load(fresh / name)
    rules, new_rules = load(folder / "size-rules.json"), load(fresh / "size-rules.json")
    for region, entry in rules["regions"].items():
        entry["shape_exclusions"] = new_rules["regions"][region]["shape_exclusions"]
    expected = {}
    counts, touched_markets = {}, set()
    for source in manifest["sources"]:
        line = source["name"]
        policy = rules["regions"][source["group"]]["shape_exclusions"]
        denied = set(policy["sizes"])
        latest_source = next(s for s in latest["sources"] if s["name"] == line)
        groups = {(g["make"], g["kind"]): g for g in latest_source["make_groups"]}
        touched = set()
        changed = {}
        for group in source["make_groups"]:
            path = folder / group["records_path"]
            shard = load(path)
            affected = [r for r in shard["records"] if r["values"]["SHAPE"] in policy["shapes"]
                        and (r["values"][ID] in changed_shape_ids or any(r["values"].get(key) in denied for key in SIZES))]
            if affected:
                new = load(fresh / groups[group["make"], group["kind"]]["records_path"])
                lookup = {r["values"][ID]: r["values"] for r in new["records"]}
                grouped = {shard["records"][i]["values"][ID] for row in shard["compressed"] for i, _ in row["refs"]}
                regroup_ids = set()
                for record in affected:
                    key = record["values"][ID]
                    v = lookup[key]
                    if v["SHAPE"] != record["values"]["SHAPE"] or any(v.get(k) in denied for k in SIZES):
                        raise ValueError(f"Unresolved exclusion: {line}/{key}")
                    # Update full-only store rows without introducing new historical groups.
                    if key in grouped:
                        regroup_ids.add(key)
                    update_record(record, v)
                    changed[key] = v
                if regroup_ids:
                    regroup(shard, new, regroup_ids)
                count = len(shard["compressed"])
                delta = count - group["compressed_count"]
                source["compressed_count"] += delta
                source["compressed_kind_counts"][group["kind"]] += delta
                write_json(path, shard)
                group.update(compressed_count=count, sha256=hashlib.sha256(path.read_bytes()).hexdigest())
                touched.add(group["kind"])
            for record in shard["records"]:
                v = record["values"]
                if v["SHAPE"] in policy["shapes"]:
                    expected[line, v[ID]] = v
            for row in shard["compressed"]:
                if row["values"]["SIZE"] in denied and any((line, shard["records"][i]["values"][ID]) in expected for i, _ in row["refs"]):
                    raise ValueError(f"Forbidden compressed group: {line}/{group['make']}")
        if touched:
            refresh_files(folder, source, touched)
            touched_markets.add(line)
        counts[line] = len(changed)
    provenance = dict(a0=latest["origin"]["a0_version"], a1=latest["origin"]["version"], changed=counts)
    manifest["shape_fitment_update"] = rules["shape_fitment_update"] = provenance
    write_json(folder / name, manifest)
    write_json(folder / "size-rules.json", rules)
    # The original viewer also has an A0-only fallback, with older SHAPE aliases.
    legacy = load(folder / "size-match.json")
    for source in legacy["sources"]:
        for group in source["make_groups"]:
            path = folder / group["records_path"]
            shard = load(path)
            dirty = False
            for record in shard["records"]:
                v = record["values"]
                target = expected.get((source["name"], v[ID]))
                if target and (v.get("SHAPE") != target["SHAPE"] or
                               any(v.get(k) != target.get(k) for k in MATCH if k in v or k in target)):
                    update_record(record, target)
                    v["SHAPE"] = target["SHAPE"]
                    dirty = True
            if dirty:
                write_json(path, shard)
                digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
                filename = re.sub(r"[0-9a-f]{12}(?=\.json$)", digest, path.name)
                if filename != path.name:
                    path.rename(path.with_name(filename))
                    group["records_path"] = filename
    write_json(folder / "size-match.json", legacy)
    totals = refresh_charts(site, touched_markets)
    return dict(fitment_update=provenance, regional_charts=totals, inputs={p.relative_to(ROOT).as_posix(): d for p,d in inputs.items()})


def refresh_charts(site, touched_markets, *, pickup_only=False):
    sizes = load(PROJECT / "data/user-size-rules.json")["size"]
    charts, totals = render_markets(site, sizes, touched_markets, pickup_only=pickup_only)
    html_root = site / "data/source/html"
    for directory, files in charts.items():
        for old in (html_root / directory).glob("output_*.html"):
            if old.name not in files:
                old.unlink()
    for page in site.glob("*.html"):
        text = page.read_text("utf8")
        marker = re.search(r"\bdirectories:\s*(?=\[)", text)
        if marker:
            entries, length = json.JSONDecoder().raw_decode(text[marker.end():])
            for entry in entries:
                if entry["name"] in charts:
                    entry["files"] = charts[entry["name"]]
            page.write_text(text[:marker.end()] + json.dumps(entries, ensure_ascii=False) + text[marker.end()+length:], "utf8")
    return totals
