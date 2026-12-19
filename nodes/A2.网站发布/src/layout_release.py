"""Build or publish a presentation-only release against an immutable ECS site snapshot."""
import argparse
import json
import re
import shutil
import subprocess
import tempfile
from contextlib import ExitStack
from datetime import datetime
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from run import PROJECT, ROOT, SRC, RunBatch, sha256, site_file_list, source_hashes
from content_store import resolve_source
from tools.acceptance_size_match import serve
from tools.ecs_site_install import read_release
from tools.materialize_input_sources import load_config
from tools.publish_ecs_site import publish_candidate
from tools.site_layout import apply_layout
from tools.site_themes import install_themes
from tools.validate_publish_site import validate_publish_site


def prepare(baseline, theme_only=False, match_only=False, shape_only=False, fitment=False, assets=(), pickup_sales=False,
            hail_patterns=False, exports=False, pickups=False):
    raw = (baseline / "release-manifest.json").read_bytes()
    original = read_release(raw)
    work = ROOT / "work/website"
    work.mkdir(parents=True, exist_ok=True)
    sources = source_hashes()
    with ExitStack() as stack:
        tmp = stack.enter_context(tempfile.TemporaryDirectory(prefix="layout-", dir=work))
        staged = Path(tmp) / "car"
        for name, expected in original["files"].items():
            source = baseline / "car" / name
            if sha256(source) != expected:
                raise ValueError(f"Baseline SHA mismatch: {name}")
            dest = staged / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, dest)
        shape_path = ROOT / "json/shape-classification/COVER_SHAPE.json"
        batch = None
        if pickups:
            assets = ("viewer.js", "model-cards.js", "viewer-rules.js")
        patterns = list(assets or ()) == ["pattern-workspace.css", "pattern-workspace.js"]
        gallery = list(assets or ()) == ["fit-gallery.js"]
        if exports:
            charts = {"match_exports": True}
        elif gallery:
            from tools.fit_gallery import install_gallery
            charts = install_gallery(staged)
        elif hail_patterns:
            from tools.hail_patterns import install_hail_patterns
            batch = stack.enter_context(RunBatch.create(PROJECT / "artifacts", "website-hail-patterns", PROJECT / "data"))
            source = PROJECT / "data/防冰雹通用/画板导出.zip"
            batch.input(source, source.name)
            snapshot = batch.directory / "input" / source.name
            digest = batch.inputs[-1]["sha256"]
            if sha256(snapshot) != digest:
                raise ValueError("Pattern archive changed while pinning")
            charts = install_hail_patterns(staged, snapshot)
            charts["inputs"] = {source.relative_to(ROOT).as_posix(): digest}
        elif patterns:
            from tools.pattern_workspace import install_patterns
            charts = install_patterns(staged)
        elif pickup_sales:
            from tools.pickup_sales_site import install_sales
            from run import configuration, node_output
            node, nodes = configuration()
            entry, = [e for e in node["inputs"] if e["node"] == "sku-sales-bi"]
            directory = node_output(ROOT, nodes[entry["node"]])
            source = directory / entry["file"]
            manifest = directory / "manifest.json"
            published, = [d for d in json.loads(manifest.read_bytes())["deliverables"] if d["file"] == source.name]
            batch = stack.enter_context(RunBatch.create(PROJECT / "artifacts", "website-pickup-sales", PROJECT / "data"))
            batch.input(source)
            if batch.inputs[-1]["sha256"] != published["sha256"]:
                raise ValueError("Sales interface differs from published manifest")
            install_sales(staged, source)
            charts = {"inputs": {source.relative_to(ROOT).as_posix(): published["sha256"]}}
        elif assets:
            for name in assets:
                if not re.fullmatch(r"[\w.-]+\.(?:css|js)", name):
                    raise ValueError(f"Invalid app asset: {name}")
                dest = staged / "assets/app" / name
                if not dest.is_file():
                    raise ValueError(f"Missing baseline asset: {name}")
                shutil.copyfile(PROJECT / "src/site_overrides/assets/app" / name, dest)
            charts = {"updated_assets": list(assets)}
            if pickups:
                from tools.pickup_fitment import install
                batch = stack.enter_context(RunBatch.create(PROJECT / "artifacts", "website-pickups", PROJECT / "data"))
                charts.update(install(staged, batch, Path(tmp)))
            if "vehicle-images.js" in assets:
                from tools.photo_years import install_years
                charts["photo_years"] = install_years(staged / "assets/app/vehicle-images.js",
                                                     PROJECT / "data/图片年款/图片年款.csv")
            versions = {name.encode(): sha256(staged / "assets/app" / name)[:12].encode() for name in assets}
            # The island loads viewer-data.js dynamically with its own query string.
            if "viewer-data.js" in assets and "site-island.js" not in assets and (staged / "assets/app/site-island.js").exists():
                versions[b"site-island.js"] = versions[b"viewer-data.js"]
            pattern = rb"(assets/app/(" + b"|".join(map(re.escape, versions)) + rb"))(?:\?v=[\w.-]+)?(?=[\"'])"
            for page in staged.rglob("*.html"):
                before = page.read_bytes()
                after = re.sub(pattern, lambda m: m[1] + b"?v=" + versions[m[2]], before)
                if before != after:
                    page.write_bytes(after)
        elif match_only and (staged / "assets/app/match-ui.js").is_file():
            # The current ECS workspace has its own page shell, tools and data contracts.
            from ecs_size_match import apply_size_match
            charts = {"ecs_size_match": apply_size_match(staged)}
        elif match_only or shape_only or fitment:
            assets = PROJECT / "src/site_overrides/assets/app"
            changed_assets = ("viewer.js", "size-evolution.js", "workspace-layout.css", "fitment-scatter.js", "batch-fitment-report.js", "model-compare.js")
            if fitment:
                changed_assets = ("viewer.js", "viewer.css", "viewer-rules.js", "batch-fitment-data.js", "workspace-layout.css")
            for name in changed_assets:
                shutil.copyfile(assets / name, staged / "assets/app" / name)
            for page in staged.glob("*.html"):
                html = page.read_text("utf8")
                for name in changed_assets:
                    html = re.sub(r"(assets/app/" + re.escape(name) + r")(?:\?v=[\w.-]+)?(?=[\"'])",
                                  lambda m: m[1] + "?v=" + sha256(assets / name)[:12], html)
                if html != page.read_text("utf8"):
                    page.write_text(html, "utf8")
            charts = {"match_layout": True, "themed_pages": install_themes(staged)}
            if fitment:
                from tools.site_fitment_update import apply
                from tools.site_shape_update import update_shapes
                batch = stack.enter_context(RunBatch.create(PROJECT / "artifacts", "website-fitment", PROJECT / "data"))
                published = json.loads((staged / "data/generated/size-match-data.json").read_bytes())
                if published.get("shape_source", {}).get("sha256") != sha256(shape_path):
                    charts.update(update_shapes(staged, shape_path))
                charts.update(apply(staged, batch, Path(tmp), set(charts.get("changed_shape_ids", ()))))
                install_themes(staged)
            if shape_only:
                from tools.site_shape_update import update_shapes
                charts.update(update_shapes(staged, shape_path))
                shutil.copyfile(PROJECT / "src/site_overrides/us-a6-family.html", staged / "us-a6-family.html")
                install_themes(staged)
        else:
            charts = {"themed_pages": install_themes(staged)} if theme_only else apply_layout(staged)
        if not exports and not gallery and not hail_patterns and ((not assets and not theme_only and not patterns and not pickup_sales)
                                                  or set(assets or ()) & {"size-ref.js","vehicle-images.js"}):
            from tools.fit_gallery import install_gallery
            charts["gallery_assets"] = install_gallery(staged)
        if pickups or exports or fitment or shape_only or match_only:
            from tools.match_exports import build_exports
            build_exports(staged / "data/generated")
        if not gallery and (staged / "data/generated/size-reference-heat.json").exists() and (
            sha256(staged / "data/generated/size-match-data.json") != original["files"]["data/generated/size-match-data.json"]
        ):
            from tools.reference_heat import build_heat
            build_heat(staged)
        summary = validate_publish_site(staged)
        server, root_url = serve(staged.parent)
        url = root_url + "car/"
        try:
            if "ecs_size_match" in charts:
                # The new workspace has a dock and a separate year reader instead of the legacy selection columns.
                test = PROJECT / "tests/acceptance/ecs_size_match.cjs"
                report = subprocess.check_output(["node", str(test), url + "size-match.html"], encoding="utf8")
                checks = {"ecs_size_match": report.splitlines()}
            else:
                # The current ECS menu puts the old persistent toolbar inside popovers.
                image_update = set(assets) in ({"vehicle-images.js", "model-cards.css", "model-cards.js"},
                                               {"vehicle-images.js", "viewer.js", "model-cards.css"})
                year_search = set(assets) == {"viewer-data.js", "viewer.js", "model-cards.js", "match-ui.css", "site-island.js"}
                record_shortcuts = set(assets) == {"viewer.js", "model-cards.js", "vehicle-insights.js",
                                                    "vehicle-insights.css", "match-scatter.js", "match-scatter.css"}
                navigation = set(assets) in ({"site-ui.js"}, {"site-ui.js", "site-island.js"})
                smart_car = set(assets) == {"viewer.js", "car-filters.js", "batch-fitment.js", "batch-fitment.css"}
                search_only = (smart_car or pickups or exports or gallery or hail_patterns or ((patterns or navigation or list(assets or ()) == ["viewer-data.js"] or image_update or year_search or record_shortcuts) and not pickup_sales
                               and (staged / "assets/app/site-island.js").is_file()
                               and b'data-menu="filters"' in (staged / "assets/app/viewer.js").read_bytes()))
                test = PROJECT / "tests/acceptance" / ("member_search.cjs" if search_only else "store_layout_browser.cjs")
                browser = subprocess.run(["node", str(test), url], text=True, encoding="utf8",
                                         stdout=subprocess.PIPE, check=True)
                checks = json.loads(browser.stdout)
                if smart_car:
                    smart_test = PROJECT / "tests/acceptance/smart_car.cjs"
                    checks["smart_car"] = json.loads(subprocess.check_output(["node", str(smart_test), url], encoding="utf8"))
                if pickups:
                    test = PROJECT / "tests/acceptance/pickup_fitment.cjs"
                    checks["pickups"] = json.loads(subprocess.check_output(["node", str(test), url], encoding="utf8"))
                if exports or pickups:
                    downloads = PROJECT / "tests/acceptance/match_exports.cjs"
                    checks["downloads"] = json.loads(subprocess.check_output(["node", str(downloads), url], encoding="utf8"))
                if gallery:
                    code_test = PROJECT / "tests/acceptance/size_codes.cjs"
                    checks["size_codes"] = json.loads(subprocess.check_output(["node", str(code_test), url], encoding="utf8"))
                    heat_test = PROJECT / "tests/acceptance/reference_heat.cjs"
                    checks["reference_heat"] = json.loads(subprocess.check_output(["node", str(heat_test), url], encoding="utf8"))
                    resources = PROJECT / "tests/acceptance/size_resources.cjs"
                    checks["size_resources"] = json.loads(subprocess.check_output(["node", str(resources), url], encoding="utf8"))
                    mobile_test = PROJECT / "tests/acceptance/mobile_workspace.cjs"
                    checks["mobile_workspace"] = json.loads(subprocess.check_output(["node", str(mobile_test), url], encoding="utf8"))
                    tools_test = PROJECT / "tests/acceptance/car_tools.cjs"
                    checks["car_tools"] = json.loads(subprocess.check_output(["node", str(tools_test), url], encoding="utf8"))
                    compact_test = PROJECT / "tests/acceptance/compact_models.cjs"
                    checks["compact_models"] = json.loads(subprocess.check_output(["node", str(compact_test), url], encoding="utf8"))
                if navigation or patterns or hail_patterns or gallery:
                    nav_test = PROJECT / "tests/acceptance/dashboard_navigation.cjs"
                    checks["navigation"] = json.loads(subprocess.check_output(["node", str(nav_test), url], encoding="utf8"))
                if patterns or hail_patterns or gallery:
                    pattern_test = PROJECT / "tests/acceptance/pattern_workspace.cjs"
                    checks["patterns"] = json.loads(subprocess.check_output(["node", str(pattern_test), url], encoding="utf8"))
                    if (staged / "assets/app/pattern-overview.js").is_file():
                        overview = PROJECT / "tests/acceptance/pattern_overview.cjs"
                        checks["pattern_overview"] = json.loads(subprocess.check_output(["node", str(overview), url], encoding="utf8"))
                if hail_patterns or (gallery and b'data-pattern-scope="hail"' in (staged / "custom-analysis.html").read_bytes()):
                    hail_test = PROJECT / "tests/acceptance/hail_patterns.cjs"
                    checks["hail_patterns"] = json.loads(subprocess.check_output(["node", str(hail_test), url], encoding="utf8"))
                if record_shortcuts:
                    shortcuts = PROJECT / "tests/acceptance/record_shortcuts.cjs"
                    checks["record_shortcuts"] = json.loads(subprocess.check_output(["node", str(shortcuts), url], encoding="utf8"))
                if year_search or image_update or gallery or record_shortcuts:
                    years = PROJECT / "tests/acceptance/search_years.cjs"
                    checks["search_years"] = json.loads(subprocess.check_output(["node", str(years), url], encoding="utf8"))
                if image_update or year_search or gallery or record_shortcuts:
                    pictures = PROJECT / "tests/acceptance/year_images.cjs"
                    checks["year_images"] = json.loads(subprocess.check_output(["node", str(pictures), url], encoding="utf8"))
                if pickup_sales:
                    from tools.pickup_sales_acceptance import verify_sales
                    checks["pickup_sales"] = verify_sales(url, batch.directory)
                if not search_only:
                    theme_test = PROJECT / "tests/acceptance/site_themes.cjs"
                    checks["themes"] = json.loads(subprocess.check_output(["node", str(theme_test), url], encoding="utf8"))
        finally:
            server.shutdown()
            server.server_close()
        if source_hashes() != sources or (baseline / "release-manifest.json").read_bytes() != raw:
            raise ValueError("Inputs changed during layout acceptance")
        files = site_file_list(staged)
        if hail_patterns:
            allowed = {"custom-analysis.html", *charts["pattern_assets"]}
            inventory = {file["path"]: file["sha256"] for file in files}
            if set(original["files"]) - inventory.keys() or any(
                original["files"].get(name) != digest for name, digest in inventory.items() if name not in allowed
            ):
                raise ValueError("Hail pattern build changed unrelated site files")
        with ExitStack() as recording:
            if batch is None:
                batch = recording.enter_context(RunBatch.create(PROJECT / "artifacts", "website-layout", PROJECT / "data"))
            if pickups or fitment or pickup_sales or hail_patterns:
                from run import verify_inputs
                verify_inputs({ROOT / p: d for p, d in charts["inputs"].items()})
            batch.input(baseline / "release-manifest.json", "ecs-release-manifest.json")
            if charts.get("shape_source_sha256"):
                if sha256(shape_path) != charts["shape_source_sha256"]:
                    raise ValueError("SHAPE input changed during acceptance")
                batch.input(shape_path)
            archive = batch.extra("website.zip", compress=False)
            with ZipFile(archive, "x", compression=ZIP_DEFLATED, compresslevel=4) as bundle:
                for item in files:
                    bundle.write(staged / item["path"], item["path"])
            data = json.loads((staged / "data/generated/size-match-data.json").read_bytes())
            candidate = dict(parent_manifest=sha256(baseline / "release-manifest.json"), origin=data["origin"],
                             files=files, archive=sha256(archive), sources=sources, charts=charts,
                             browser=checks, validation=summary)
            batch.output("网站界面候选.json").write_text(json.dumps(candidate, ensure_ascii=False), encoding="utf8")
            batch.finish({"status": "passed", "basis": "ecs-release", "site_files": len(files)})
            print(batch.directory.resolve())


def publish(directory):
    directory = directory.resolve()
    if directory.parent != (PROJECT / "artifacts").resolve():
        raise ValueError("Expected an A2 artifact batch")
    run = json.loads((directory / "run.json").read_bytes())
    item = next(i for i in run["outputs"] if i["file"] == "网站界面候选.json")
    record = resolve_source(ROOT, item["artifact_file"])
    if sha256(record) != item["sha256"]:
        raise ValueError("Layout candidate manifest SHA mismatch")
    candidate = json.loads(record.read_bytes())
    if candidate["charts"].get("inputs"):
        from run import verify_inputs
        verify_inputs({ROOT / p: d for p, d in candidate["charts"]["inputs"].items()})
    digest = candidate.get("charts", {}).get("shape_source_sha256")
    if digest and sha256(ROOT / "json/shape-classification/COVER_SHAPE.json") != digest:
        raise ValueError("SHAPE has changed since acceptance")
    if source_hashes() != candidate["sources"]:
        raise ValueError("Website sources changed since layout acceptance")
    entry = next(i for i in run["extra_records"] if i["file"] == "extra/website.zip")
    archive = resolve_source(ROOT, entry["artifact_file"])
    if sha256(archive) != candidate["archive"] or entry["sha256"] != candidate["archive"]:
        raise ValueError("Layout release archive SHA mismatch")
    with tempfile.TemporaryDirectory(prefix="website-layout-release-") as tmp:
        site = Path(tmp)
        with ZipFile(archive) as bundle:
            names = bundle.namelist()
            if len(names) != len(candidate["files"]) or set(names) != {f["path"] for f in candidate["files"]}:
                raise ValueError("Archive inventory differs from the validated candidate")
            for name in names:
                (site / name).resolve().relative_to(site.resolve())
            bundle.extractall(site)
        if site_file_list(site) != candidate["files"]:
            raise ValueError("Extracted layout release differs from the validated files")
        target = load_config(PROJECT / "data/pipeline.yaml")["ecs_publish"]
        result = publish_candidate(site, target, candidate["files"], parent_manifest=candidate["parent_manifest"])
    report = ROOT / "reports/website" / (datetime.now().strftime("%Y%m%d-%H%M%S-%f") + "-publish.json")
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps({"ecs": {"status": "published", "destination": target["url"], "result": result},
                                  "batch": directory.name, "baseline": candidate["parent_manifest"],
                                  "charts": candidate["charts"], "browser": candidate["browser"]},
                                 ensure_ascii=False, indent=2), encoding="utf8")
    print(report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build-layout", "build-themes", "build-match", "build-shapes", "build-fitment", "build-pickup-sales", "build-hail-patterns", "build-exports", "build-pickups", "publish-layout"))
    parser.add_argument("directory", type=Path)
    parser.add_argument("--assets", nargs="+", help="With build-layout, update only the named app assets and their HTML version references")
    args = parser.parse_args()
    if args.action != "publish-layout":
        prepare(args.directory.resolve(), theme_only=args.action == "build-themes", match_only=args.action == "build-match",
                shape_only=args.action == "build-shapes", fitment=args.action == "build-fitment", assets=args.assets or (),
                pickup_sales=args.action == "build-pickup-sales", hail_patterns=args.action == "build-hail-patterns", exports=args.action == "build-exports",
                pickups=args.action == "build-pickups")
    else:
        publish(args.directory)

