"""Apply the current store selection and chart layout to a staged A2 website."""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

from eu_generations import build_generations
from regional_charts import render_markets
from site_themes import install_themes

PROJECT = Path(__file__).resolve().parents[2]
ASSETS = PROJECT / "src/site_overrides/assets/app"
LAYOUT_ASSETS = ("batch-fitment.js", "batch-fitment-data.js", "batch-fitment-report.js", "viewer.js", "viewer.css", "viewer-data.js", "viewer-rules.js", "size-ref.js",
                 "size-evolution.js", "size-evolution-data.js", "workspace-layout.css", "regional-chart.css",
                 "fitment-scatter.js", "model-compare.js", "chart-illustrations.js", "chart-fit-text.js")
RETIRED = {"HNT", "TM_拆分"}
VERSION = "20261206-4series"


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


def referenced_files(source):
    return ({g["records_path"] for g in source.get("make_groups", [])}
            | set(source.get("kind_bundles", {}).values()) | set(source.get("csv_exports", {}).values()))


def select_sources(site):
    generated = site / "data/generated"
    for filename in ("size-match.json", "size-match-data.json"):
        path = generated / filename
        manifest = json.loads(path.read_bytes())
        keep, retired_files, kept_files = [], set(), set()
        for source in manifest["sources"]:
            if source["name"] in RETIRED:
                retired_files.update(referenced_files(source))
            else:
                keep.append(source)
                kept_files.update(referenced_files(source))
        manifest["sources"] = keep
        write_json(path, manifest)
        for name in retired_files - kept_files:
            target = (generated / name).resolve()
            target.relative_to(generated.resolve())
            target.unlink(missing_ok=True)
    for filename, field in (("store-groups.json", "stores"), ("sales-year-data.json", "source_aliases")):
        path = generated / filename
        payload = json.loads(path.read_bytes())
        for name in RETIRED:
            payload[field].pop(name, None)
        write_json(path, payload)
    config = site / "config/size-chart-view.yaml"
    text = re.sub(r"(?m)^  - name: (?:HNT|TM_拆分)[^\n]*\n(?:    [^\n]*\n)*", "", config.read_text("utf8"))
    config.write_text(text, encoding="utf8")


def apply_layout(site):
    for asset in LAYOUT_ASSETS:
        shutil.copyfile(ASSETS / asset, site / "assets/app" / asset)
    select_sources(site)
    subprocess.run([sys.executable, str(PROJECT / "src/tools/us_family_layout.py"), str(site)], check=True)
    charts = site / "data/source/html"
    for name in RETIRED:
        directory = charts / name
        if directory.exists():
            shutil.rmtree(directory)
    sizes = json.loads((PROJECT / "data/user-size-rules.json").read_bytes())["size"]
    directories, counts = render_markets(site, sizes)
    for name, files in directories.items():
        for old in (charts / name).glob("output_*.html"):
            if old.name not in files:
                old.unlink()
    for page in site.glob("*.html"):
        html = page.read_text("utf8")
        match = re.search(r"\bdirectories:\s*(?=\[)", html)
        if match:
            start = match.end()
            old, length = json.JSONDecoder().raw_decode(html[start:])
            retained = [item for item in old if item["name"].split("/")[0] not in RETIRED and item["name"] not in directories]
            listing = retained + [{"name": name, "files": files} for name, files in directories.items() if files]
            html = html[:start] + json.dumps(listing, ensure_ascii=False) + html[start + length:]
        html = re.sub(r'(?m)^\s*\{ name: "(?:HNT|TM_拆分)",[^\n]+\n', '\n', html)
        html = html.replace("US · TM", "US-TM").replace("ALL、TM、HNT", "各市场及 US-TM")
        if page.name in {"store-groups.html", "size-ref.html", "size-match.html", "size-chart.html", "size-charts.html",
                          "model-compare.html", "model-dashboard.html"}:
            sheet = f'<link rel="stylesheet" href="assets/app/workspace-layout.css?v={VERSION}">'
            if "assets/app/workspace-layout.css" not in html:
                html = html.replace("</head>", sheet + "\n</head>", 1)
        html = re.sub(r'(assets/app/[\w.-]+\.(?:css|js)\?v=)[\w.-]+', lambda m: m[1] + VERSION, html)
        if page.name == "size-match.html":
            codes = {size: rule["generic"] for size, rule in sizes.items() if rule.get("generic")}
            html = re.sub(r'<script id="match-chart-codes">.*?</script>', "", html)
            html = html.replace("</head>", '<script id="match-chart-codes">window.matchChartCodes=' +
                                json.dumps(codes, ensure_ascii=True) + ';</script></head>', 1)
        page.write_text(html, encoding="utf8")
    build_generations(site)
    shutil.copyfile(PROJECT / "src/site_overrides/eu-generations.html", site / "eu-generations.html")
    shutil.copyfile(PROJECT / "src/site_overrides/us-a6-family.html", site / "us-a6-family.html")
    install_themes(site)
    return counts

