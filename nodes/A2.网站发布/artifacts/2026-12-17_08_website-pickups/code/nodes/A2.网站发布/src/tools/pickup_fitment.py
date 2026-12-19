"""Refresh US and TM pickup identities and fitment while preserving unrelated live modules."""
import hashlib
import json
import re
import shutil
from collections import defaultdict
from html import unescape

from build_sales_year_data import build as build_sales
from build_size_match_code_data import build as build_matches, kind_counts
from build_size_match_data import write_json
from build_size_rules_data import build as build_rules
from build_vehicle_names import build as build_names
from run import PROJECT, ROOT, configuration, pin_inputs
from tools.site_fitment_update import load, refresh_files, refresh_charts


def verify_pickups(rows, members):
    models = {r["model"] for r in rows if r["make"] == "Chevrolet"}
    if "C/K" in models or not set(members) <= models or not {"C10", "K10", "C1500"} <= set(members):
        raise ValueError("Missing independent Chevrolet pickup models")
    c10 = [r for r in rows if (r["make"], r["model"]) == ("Chevrolet", "C10")]
    if {(r["year"], r["bed"]) for r in c10} != {(str(y), b) for y in range(1960, 1987) for b in ("6.5", "8")}:
        raise ValueError("Incomplete C10 year or bed coverage")
    if any(not r["values"].get("尺寸依据") for r in c10):
        raise ValueError("Missing C10 dimension evidence")
    square = 0
    for row in rows:
        v = row["values"]
        if (row["make"] == "Chevrolet" and row["model"] in members
                and "1960" <= row["year"] <= "1966" and v["车形"] != "P0"):
            raise ValueError(f"Missing first-generation C/K square front: {v['DIMENSION-ID']}")
        offset = 200 if v["车形"] == "P0" else 0
        if int(v["匹配车长-MM"]) != int(v["L-MM"]) + offset:
            raise ValueError(f"Unexpected pickup reference length: {v['DIMENSION-ID']}")
        square += bool(offset)
    if not square:
        raise ValueError("Missing square-front pickups")
    return square


def update_legacy(folder, pickups):
    manifest = load(folder / "size-match.json")
    for source in manifest["sources"]:
        if source["name"] not in pickups:
            continue
        by_make = defaultdict(list)
        for row in pickups[source["name"]]:
            by_make[row["make"]].append(row)
        for group in source["make_groups"]:
            path = folder / group["records_path"]
            shard = load(path)
            rows = [r for r in shard["records"] if r["values"]["分类"] != "皮卡"]
            rows.extend(by_make.pop(group["make"], []))
            if rows == shard["records"]:
                continue
            shard["records"] = rows
            data = json.dumps(shard, ensure_ascii=False, separators=(",", ":")).encode()
            name = re.sub(r"[0-9a-f]{12}(?=\.json$)", hashlib.sha256(data).hexdigest()[:12], path.name)
            (folder / name).write_bytes(data)
            if name != path.name:
                path.unlink()
            group.update(records_path=name, record_count=len(rows))
        if by_make:
            raise ValueError(f"Missing legacy pickup groups: {list(by_make)}")
        source["record_count"] = sum(g["record_count"] for g in source["make_groups"])
    write_json(folder / "size-match.json", manifest)


def chart_targets(root):
    pattern = (r'<section class="brand-table" id="(pickup-\d+)"><header class="pickup-title">'
               r'<h2><span class="pickup-make">([^<]+)</span> <span>([^<]+)</span>')
    return {f"../pick/{p.name}#{anchor}": (unescape(make), unescape(model))
            for p in (root / "pick").glob("output_*.html")
            for anchor, make, model in re.findall(pattern, p.read_text("utf8"))}


def update_pickup_charts(site, lines):
    # Keep the existing passenger charts. Their links use positional pickup anchors.
    root = site / "data/source/html/US"
    previous = chart_targets(root)
    html = (root / "pick/output_001.html").read_text("utf8")
    theme = re.search(r"<!-- car-theme:start -->.*?<!-- car-theme:end -->", html, re.S)
    totals = refresh_charts(site, lines, pickup_only=True)
    if theme:
        for line in lines:
            for page in (root.parent / line / "pick").glob("output_*.html"):
                page.write_text(page.read_text("utf8").replace("</head>", theme[0] + "</head>"), "utf8")
    targets = {key: url for url, key in chart_targets(root).items()}

    def replace_link(match):
        make, model = previous[match[1]]
        if (make, model) == ("Chevrolet", "C/K"):
            model = "C10 (C/K)"
        return f'href="{targets[make, model]}"'

    for page in (root / "nonpick").glob("output_*.html"):
        before = page.read_text("utf8")
        after = re.sub(r'href="(\.\./pick/output_\d+\.html#pickup-\d+)"', replace_link, before)
        if before != after:
            page.write_text(after, encoding="utf8", newline="\n")
    return totals


def install(site, batch, work):
    node, nodes = configuration()
    upstream, fresh = work / "upstream", work / "pickup-data"
    lines = {"US", "TM"}
    wanted = {"US_CK原厂车型.json", "原子销量.json", "US/店铺货架.json", "US/全量/全量表.json", "US/店铺/店铺全量_TM.json"}
    selected = [e for e in node["inputs"] if e["file"] in wanted or e["file"].endswith("/尺码规则.json")
                or (e["node"] == "size-compression" and e["file"].split("/")[0] in lines)]
    inputs = pin_inputs(batch, dict(node, inputs=selected), nodes, upstream)
    a0 = upstream / "size-calculation"
    build_matches(upstream / "size-compression", fresh, a0, lines=lines)
    build_rules(a0, fresh, allow_markdown=False)
    folder = site / "data/generated"
    manifest = load(folder / "size-match-data.json")
    new = load(fresh / "size-match-data.json")
    codes = load(folder / "vehicle-codes.json")
    updated = load(fresh / "vehicle-codes.json")
    family, = updated["model_groups"]
    codes["model_groups"] = [g for g in codes.get("model_groups", []) if g["name"] != "C/K"] + [family]
    codes["codes"] = {k: v for k, v in codes["codes"].items()
                      if (v["make"], v["model"]) != ("Chevrolet", "C/K")}
    for key, entry in updated["codes"].items():
        if "pick" not in entry["kinds"]:
            continue
        previous = codes["codes"].get(key, entry)
        if (entry["make"], entry["model"]) != (previous["make"], previous["model"]):
            raise ValueError(f"Pickup code collision: {key}")
        codes["codes"][key] = dict(entry, kinds=sorted(set(entry["kinds"] + previous["kinds"])))
    codes["pickup_origin"] = new["origin"]
    write_json(folder / "vehicle-codes.json", codes)
    picks, counts = {}, {}
    for source in manifest["sources"]:
        line = source["name"]
        if line not in lines:
            continue
        latest = next(s for s in new["sources"] if s["name"] == line)
        # Keep the live Audi presentation and verify all passenger sizes before reusing it.
        def passenger_sizes(directory, info):
            return {r["values"]["DIMENSION-ID"]: r["size"] for g in info["make_groups"]
                    if g["kind"] == "nonpick" for r in load(directory / g["records_path"])["records"]}
        if passenger_sizes(folder, source) != passenger_sizes(fresh, latest):
            raise ValueError(f"{line} passenger sizes changed independently")
        rows = picks[line] = []
        groups = [g for g in source["make_groups"] if g["kind"] != "pick"]
        for g in latest["make_groups"]:
            if g["kind"] != "pick":
                continue
            path = fresh / g["records_path"]
            rows.extend(load(path)["records"])
            shutil.copyfile(path, folder / path.name)
            groups.append(g)
        square = verify_pickups(rows, family["members"])
        source.update(make_groups=groups, kind_counts=kind_counts(groups),
                      compressed_kind_counts=kind_counts(groups, "compressed_count"))
        source["record_count"] = sum(source["kind_counts"].values())
        source["compressed_count"] = sum(source["compressed_kind_counts"].values())
        if "kind_bundles" in source:
            refresh_files(folder, source, {"pick"})
        counts[line] = dict(full=len(rows), compressed=source["compressed_kind_counts"]["pick"], square=square)
    if set(picks) != lines:
        raise ValueError("Both US and TM must be present")
    manifest["pickup_fitment"] = dict(origin=new["origin"], members=family["members"], counts=counts,
                                       baseline_origin=manifest["origin"])
    manifest["origin"] = new["origin"]
    write_json(folder / "size-match-data.json", manifest)
    update_legacy(folder, picks)
    for file in ("size-rules.json", "store-groups.json"):
        current, latest = load(folder / file), load(fresh / file)
        if file == "size-rules.json":
            current["regions"]["US"] = latest["regions"]["US"]
        else:
            current["stores"]["TM"] = latest["stores"]["TM"]
        current["source"] = latest["source"]
        write_json(folder / file, current)
    sales = build_sales(upstream / "sales-estimation", folder, a0)
    sales["source_aliases"] = {line: "US" for line in sorted(lines)}
    write_json(folder / "sales-year-data.json", sales)
    build_names(folder, PROJECT / "data/vehicle-name-aliases.json")
    totals = update_pickup_charts(site, lines)
    return dict(pickups=counts, regional_charts=totals,
                inputs={p.relative_to(ROOT).as_posix(): d for p, d in inputs.items()})
