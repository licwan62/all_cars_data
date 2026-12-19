"""Render regional chart pages from each market's released A1 records."""
import json
import subprocess
from collections import defaultdict
from html import escape
from itertools import groupby
from pathlib import Path
from urllib.parse import quote
from zipfile import ZipFile

from build_user_size_json import load_type_confirmations, long_type_for_row, type_parts_needed

ASSETS = "../../../../../assets/app"
UNAVAILABLE = {"", "无可用尺码", "数据不全", "NULL"}
COLORS = {"coupe": "#d62828", "sedan": "#f28c28", "hatchback": "#00a6a6", "suv": "#596471"}


DATA = Path(__file__).resolve().parents[2] / "data"


def restore_tm_charts(site):
    directories = {}
    with ZipFile(DATA / "us-tm-charts.zip") as archive:
        for path in archive.namelist():
            kind, filename = path.split("/")
            directory = f"TM/{kind}"
            folder = site / "data/source/html" / directory
            folder.mkdir(parents=True, exist_ok=True)
            (folder / filename).write_bytes(archive.read(path))
            directories.setdefault(directory, []).append(filename)
    return directories


def render_markets(site: Path, sizes: dict, markets=("US", "EU", "RU", "TM"), *, pickup_only=False) -> tuple[dict, dict]:
    generated = site / "data/generated"
    manifest = json.loads((generated / "size-match-data.json").read_bytes())
    refresh_tm = bool(manifest.get("pickup_fitment"))
    directories = restore_tm_charts(site) if "TM" in markets and not refresh_tm else {}
    if refresh_tm and "TM" in markets and not pickup_only:
        directories["TM/nonpick"] = sorted(p.name for p in (site / "data/source/html/TM/nonpick").glob("output_*.html"))
    counts = {}
    confirmed = load_type_confirmations(DATA / "type-manual-confirm.csv", 16)
    for source in manifest["sources"]:
        market = source["name"]
        if (market == "TM" and not refresh_tm) or market not in markets:
            continue
        only_pick = pickup_only or market == "TM"
        groups = {"pick": defaultdict(list), "nonpick": defaultdict(list)}
        skipped = 0
        for group in source["make_groups"]:
            if only_pick and group["kind"] != "pick":
                continue
            shard = json.loads((generated / group["records_path"]).read_bytes())
            rows = shard["compressed"]
            if len(rows) != group["compressed_count"] or shard["name"] != market:
                raise ValueError(f"Wrong chart input {group['records_path']}")
            if group["kind"] == "nonpick":
                # Unavailable variants still matter when distinguishing which vehicles fit.
                inputs = [dict(item["values"], VERSION=item["values"].get("版本", "")) for item in rows]
                needed = type_parts_needed(inputs, [row["SIZE"] for row in inputs])
                for item, row, flags in zip(rows, inputs, needed):
                    label = long_type_for_row(row, *flags)
                    item["values"]["_chart_type"] = confirmed.get(label, label)
            for item in rows:
                values = item["values"]
                size = values["SIZE"].strip()
                if size in UNAVAILABLE:
                    skipped += 1
                    continue
                code = (sizes.get(size, {}).get("generic") or size) if market in {"US","TM"} else size
                if market in {"US", "TM"} and group["kind"] == "pick" and group["make"] == "Chevrolet" and values["MODEL"] in manifest.get("pickup_fitment", {}).get("members", []):
                    values = dict(values, MODEL=values["MODEL"] + " (C/K)")
                groups[group["kind"]][group["make"]].append((values, code))
        # Generate pickup pages first so links in passenger charts land on the right model.
        links = {}
        total = 0
        for kind in (("pick",) if only_pick else ("pick", "nonpick")):
            data = groups[kind]
            if kind == "nonpick":
                for make, model in links:
                    data[make].append(({"MODEL": model, "_guide": links[make, model]}, ""))
            folder = site / "data/source/html" / market / kind
            folder.mkdir(parents=True, exist_ok=True)
            trial_links = {}
            trial, _ = paginate(folder, market, kind, data, trial_links)
            script = Path(__file__).resolve().parents[1] / "chart_generator/measure_columns.cjs"
            measured = subprocess.run(["node", str(script)], input=json.dumps({"folder": str(folder.resolve()), "files": trial}),
                                      text=True, encoding="utf8", stdout=subprocess.PIPE, check=True)
            files, rendered = paginate(folder, market, kind, data, links, json.loads(measured.stdout))
            directories[f"{market}/{kind}"] = files
            total += rendered
        expected = source["compressed_kind_counts"]["pick"] if only_pick else source["compressed_count"]
        if total + skipped != expected:
            raise ValueError(f"{market}: chart row count differs from A1")
        counts[market] = {"rows": total, "without_size": skipped, "source": expected}
    return directories, counts


def row_markup(values, code, pickup, stripe):
    def cell(key, text):
        return f'<td class="{key}" title="{escape(text)}"><span class="two-lines">{escape(text)}</span></td>'

    if "_guide" in values:
        return (f'<tr class="pickup-guide">{cell("model", values["MODEL"])}<td class="guide" colspan="3">'
                f'<a href="{escape(values["_guide"])}">Pickup · See Pickup Chart →</a></td></tr>')
    year = values["YEAR"]
    version = values.get("版本", "").strip()
    if pickup:
        cab = " · ".join(filter(None, [values.get("CAB"), version]))
        bed = " ".join(filter(None, [values.get("BED"), values.get("BED-TYPE")]))
        columns = cell("year", year) + cell("cab", cab) + cell("bed", bed)
    else:
        structure = values["_chart_type"]
        columns = cell("model", values["MODEL"]) + cell("year", year) + cell("type", structure)
    color = code[0].lower() if code[0].lower() in "cash" else "other"
    return f'<tr class="{stripe}" data-chart-row>{columns}<td class="size size-{color}">{escape(code)}</td></tr>'


def page_header(market):
    illustrations = "".join(
        f'<div class="vehicle-card" style="--category:{color}"><canvas data-shape="{shape}" width="540" height="252"></canvas>'
        f'<span>{label}</span></div>' for (shape, color), label in zip(COLORS.items(), ("Coupe", "Sedan", "Hatchback", "SUV")))
    return ('<header class="hero"><div class="hero-copy"><h1>FIND THE <b>RIGHT SIZE</b>'
            f'<span>FOR YOUR CAR COVER</span></h1><p>{market} · Match your model, year and type.</p></div>{illustrations}</header>')


def paginate(folder, market, kind, data, links, metrics=None):
    pickup = kind == "pick"
    column_count = 4 if pickup else 5
    pages = []
    columns = []
    blocks = []
    used = 0
    rendered = 0
    row_index = 0

    def finish_column():
        nonlocal used, blocks, columns
        columns.append("<article>" + "".join(blocks) + "</article>")
        blocks, used = [], 0
        if len(columns) == column_count:
            pages.append(columns)
            columns = []

    # Reserve space for each repeated brand/title and table header. Long notes receive extra rows.
    for make, records in sorted(data.items(), key=lambda entry: entry[0].casefold()):
        records.sort(key=lambda item: tuple(str(item[0].get(k, "")).casefold() for k in ("MODEL", "YEAR", "版本", "CAB", "BED")))
        grouped = groupby(records, key=lambda item: item[0]["MODEL"]) if pickup else [(make, records)]
        for model, items in grouped:
            segment = []
            first_id = ""
            key = (make, model)
            for values, code in items:
                length = len(values.get("版本", "")) + len(values.get("CAB" if pickup else "TYPE", ""))
                cost = (34 if pickup else 28) + 16 * (length // (35 if pickup else 22) + len(values.get("BED", "")) // 14)
                available = (1740 if pickup else (1480 if pages else 1308))
                overhead = 82 if pickup else 69
                if metrics is not None:
                    cost, overhead = metrics[row_index]
                row_index += 1
                if used + cost + (0 if segment else overhead) > available and (blocks or segment):
                    if segment:
                        blocks.append(section(make, model, pickup, segment, first_id, folder))
                        segment, first_id = [], ""
                    finish_column()
                if not segment:
                    used += overhead
                    if pickup and key not in links:
                        first_id = f"pickup-{len(links) + 1}"
                        links[key] = f"../pick/output_{len(pages) + 1:03d}.html#{first_id}"
                segment.append(row_markup(values, code, pickup, "dark" if len(segment) % 2 else "light"))
                used += cost
                rendered += "_guide" not in values
            if segment:
                blocks.append(section(make, model, pickup, segment, first_id, folder))
    if blocks:
        finish_column()
    if columns:
        pages.append(columns)
    if metrics is not None and len(metrics) != row_index:
        raise ValueError(f"{market} {kind}: chart measurement count mismatch")
    files = []
    for number, cols in enumerate(pages, 1):
        name = f"output_{number:03d}.html"
        first = number == 1 and not pickup
        css_class = "pickup" if pickup else "nonpickup with-hero" if first else "nonpickup"
        title = f"{market} {'Pickup' if pickup else 'Vehicle'} Size Chart · {number}"
        size = 1800 if pickup else 1501
        markup = (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>'
                  f'<link rel="stylesheet" href="{ASSETS}/regional-chart.css"><style>:root{{--page-width:{size}px;--page-height:{size}px}}</style>'
                  f'</head><body><main class="{css_class}">{page_header(market) if first else ""}{"".join(cols)}</main>'
                  f'<script src="{ASSETS}/chart-illustrations.js"></script><script src="{ASSETS}/chart-fit-text.js"></script></body></html>')
        (folder / name).write_text(markup, encoding="utf8")
        files.append(name)
    return files, rendered


def section(make, model, pickup, rows, anchor, folder):
    logo = folder / "img_logos" / (make + ".png")
    image = f'<img alt="" src="img_logos/{quote(logo.name)}">' if logo.is_file() else ""
    if pickup:
        title = (f'<header class="pickup-title"><h2><span class="pickup-make">{escape(make)}</span>'
                 f' <span>{escape(model)}</span></h2>{image}</header>')
        headings, widths = ("year", "cab", "bed", "size"), (23, 34, 24, 19)
    else:
        title = f'<h2><span>{escape(make)}</span>{image}</h2>'
        headings, widths = ("model", "year", "type", "size"), (32, 23, 26, 19)
    cols = "".join(f'<col style="width:{w}%">' for w in widths)
    heads = "".join(f'<th class="{h}">{h.upper()}</th>' for h in headings)
    identifier = f' id="{anchor}"' if anchor else ""
    return (f'<section class="brand-table"{identifier}>{title}<table><colgroup>{cols}</colgroup><thead><tr>{heads}</tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table></section>')

