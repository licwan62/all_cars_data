"""Install F1 without replacing year, image index, pattern or shop data in an A2 baseline."""
import hashlib
import json
import re
import shutil
from pathlib import Path

OVERRIDES=Path(__file__).parents[1]/"site_overrides"


def mobile_results(path):
    """Keep the active release's viewer and extend its existing page rendering."""
    text = path.read_text("utf8")
    if "const continuousResults =" in text:
        return
    if 'const selectMode = app.querySelector(".match-select-mode");' in text:
        text = text.replace('    if (selectMode) {', """    if (selectMode) {
      const inMenu = matchMedia("(max-width:760px)").matches && !selectingVehicles;
      const target = app.querySelector(inMenu ? '[data-pane="more"]' : '.match-dock');
      if (target && selectMode.parentElement !== target) {
        if (inMenu) target.append(selectMode);
        else target.prepend(selectMode);
      }""", 1)
        text = text.replace("      selectingVehicles = !selectingVehicles;",
                            "      window.MatchUI.close();\n      selectingVehicles = !selectingVehicles;", 1)
    changes = (
        ("const limit = pageSizeFor(total);", """const continuousResults = matchMedia("(max-width:760px)").matches;
    const pageLength = pageSizeFor(total);"""),
        ("const maxPage = Math.max(1, Math.ceil(total / limit));",
         "const maxPage = Math.max(1, Math.ceil(total / pageLength));"),
        ("const start = (searchState.resultPage - 1) * limit;",
         """const limit = continuousResults ? searchState.resultPage * pageLength : pageLength;
    const start = continuousResults ? 0 : (searchState.resultPage - 1) * limit;"""),
        ('app.querySelector("[data-page-slot]").innerHTML = resultPaginationMarkup(',
         'app.querySelector("[data-page-slot]").innerHTML = continuousResults ? "" : resultPaginationMarkup('),
        ("    bindResultPagination(maxPage);", """    if (continuousResults && wrap && limit < total) {
      const loadNext = () => {
        if (wrap.scrollTop + wrap.clientHeight < wrap.scrollHeight - 420) return;
        wrap.removeEventListener("scroll", loadNext);
        searchState.resultPage += 1;
        updateSearchResults();
      };
      wrap.addEventListener("scroll", loadNext, {passive:true});
    }
    bindResultPagination(maxPage);""")
    )
    for old, new in changes:
        if text.count(old) != 1:
            raise ValueError(f"Unexpected vehicle viewer pagination: {old}")
        text = text.replace(old, new)
    path.write_text(text, encoding="utf8", newline="\n")


def mobile_session(path):
    """Reuse the viewer's own snapshot format without replacing a live data viewer."""
    text = path.read_text("utf8")
    if "window.CarMobile?.matchReady" in text:
        return
    hooks = {
        "window.MatchUI.bind(app, searchState);":
            "window.CarMobile?.matchReady(app, rememberDashboardReturn);",
        "window.MatchUI.update(app, searchState, scope, conditions);":
            "window.CarMobile?.matchScope(searchState, conditions);",
        "if (cardMode) bindModelCards(results,visibleGroups);":
            "window.CarMobile?.matchResults(total, cardMode, results);",
    }
    for anchor, hook in hooks.items():
        if text.count(anchor) != 1:
            raise ValueError(f"Unexpected vehicle viewer hook: {anchor}")
        text = text.replace(anchor, anchor + "\n    " + hook)
    path.write_text(text, encoding="utf8", newline="\n")


def integrated_filters(path):
    """Keep the site's version of the search engine and extend its controls."""
    source = path.read_text("utf8")
    if "window.CarFilters?.bind" in source:
        return
    changes = (
        ('return new URLSearchParams(window.location.search).get("q") || "";',
         'return window.CarFilters?.initial.query ?? (new URLSearchParams(window.location.search).get("q") || "");'),
        ('return cleanField(viewConfig.match_sources?.[0]?.name);',
         'return window.CarFilters?.market || cleanField(viewConfig.match_sources?.[0]?.name);'),
        ('window.CarMobile?.matchReady(app, rememberDashboardReturn);',
         'window.CarMobile?.matchReady(app, rememberDashboardReturn);\n    window.CarFilters?.bind(app, searchState, updateSearchResults);'),
        ('window.CarMobile?.matchScope(searchState, conditions);',
         'window.CarMobile?.matchScope(searchState, conditions);\n    window.CarFilters?.refresh();'),
    )
    changes += (
        ('if (event.target===globalInput || suggestions.contains(event.target)) return;',
         'if (event.target===globalInput || suggestions.contains(event.target) || event.target.closest?.(".global-search .market-options")) return;'),
        ('const kind = mixed ? "all" : kinds[0] || (searchState.vehicleKind === "all" ? "nonpick" : "");',
         'const kind = window.CarFilters?.kind(query) || (mixed ? "all" : kinds[0] || (searchState.vehicleKind === "all" ? "nonpick" : ""));'),
        ('    return result.records;\n  }\n\n  function ignoredTokenHint', '    return window.CarFilters?.restrict(result.records,searchState) ?? result.records;\n  }\n\n  function ignoredTokenHint'),
    )
    for anchor, replacement in changes:
        if source.count(anchor) != 1:
            raise ValueError(f"Unexpected viewer search binding: {anchor}")
        source = source.replace(anchor, replacement)
    path.write_text(source, encoding="utf8", newline="\n")


def compact_rows(app):
    """Use the deployed year index and A1 source references, including for full-table entry."""
    path = app / "viewer.js"
    marker = "indexModelMetrics(full.records, compressed?.records || []);"
    hook = "window.VehicleCards?.indexCompression(full.records, compressed?.records || []);"
    code = path.read_text("utf8")
    if hook not in code:
        if code.count(marker) != 1:
            raise ValueError("Missing model compression index")
        path.write_text(code.replace(marker, marker+"\n        "+hook), "utf8", newline="\n")
    if "window.VehicleCards.presentRecord(" not in code:
        code = path.read_text("utf8")
        for anchor, replacement in (
            ('        document.querySelector(\'.vehicle-detail-drawer [data-detail-tab="vehicle"]\').click();',
             '        const tab = detailFrame.closest(".vehicle-detail-drawer").querySelector(\'[data-detail-tab="vehicle"]\');\n        tab.click();\n        tab.focus({preventScroll:true});'),
            ('  let vehicleDialog;',
             '  let standaloneVehicleDialog;'),
            ('    if (!vehicleDialog) {\n      vehicleDialog = document.createElement("dialog");',
             '    const embedded = trigger?.closest?.(".model-records");\n    let vehicleDialog = embedded ? null : standaloneVehicleDialog;\n    if (!vehicleDialog) {\n      vehicleDialog = document.createElement("dialog");\n      if (!embedded) standaloneVehicleDialog = vehicleDialog;'),
            ('    window.VehicleCards.bindSheet(vehicleDialog,vehicleDialog.querySelector(".vehicle-detail-head"));\n    vehicleDialog.showModal();',
             '    window.VehicleCards.presentRecord(vehicleDialog, trigger);'),
        ):
            if code.count(anchor) != 1:
                raise ValueError("Unexpected vehicle detail renderer")
            code = code.replace(anchor, replacement)
        path.write_text(code, "utf8", newline="\n")
    # Retain the currently published search and dimension data. Mobile details
    # use the same normalized history and annual sales loader as the dashboard.
    code = path.read_text("utf8")
    if "section.renderEvolution" not in code:
        for anchor, replacement in (
            ('button.closest("details").open = false;','button.closest("details")?.removeAttribute("open");'),
            ('      const allYears = section.querySelector("[data-history-all]");',
             '      if (section.renderEvolution) {\n        const origin = history.origin?.data;\n        if (section.renderEvolution({records, anchors, format, data:evolutionData,\n          version:origin?.a0_version || origin?.version, sales:()=>loadModelSales(modelKeys)})) return;\n      }\n      const allYears = section.querySelector("[data-history-all]");'),
            ('    window.VehicleCards.presentRecord(vehicleDialog, trigger);',
             '    window.VehicleCards.presentRecord(vehicleDialog, trigger, {fit, format:detailFormat, preferredYear});'),
            ('            openVehicleDetail(item, anchor, "vehicle", year);',
             '            openVehicleDetail(item, anchor, "fitment", year);'),
        ):
            if code.count(anchor) != 1:
                raise ValueError("Unexpected history or detail renderer")
            code = code.replace(anchor, replacement)
        path.write_text(code, "utf8", newline="\n")
    path = app / "vehicle-images.js"
    code = path.read_text("utf8")
    source = (OVERRIDES / "assets/app" / path.name).read_text("utf8")
    for start, end in (("  function enlarge(", "    closePreview();"),
                       ('    button.className="model-photo";', '    button.title="放大查看 "')):
        start_at = code.index(start)
        code = code[:start_at]+source[source.index(start):source.index(end, source.index(start))]+code[code.index(end,start_at):]
    start, end = "  async function decorateYears(", "  function bind(results,"
    # Only the thumbnail renderer is replaced. The active image index is release-specific.
    code = code[:code.index(start)]+source[source.index(start):source.index(end)]+code[code.index(end):]
    path.write_text(code, "utf8", newline="\n")


def install_gallery(site):
    app=site/"assets/app"
    patterns = site / "custom-analysis.html"
    if patterns.is_file() and 'id="pattern-board-data"' in patterns.read_text("utf8"):
        from tools.pattern_workspace import install_patterns
        install_patterns(site)
    for name in ("viewer.js", "size-ref.js", "batch-fitment-report.js", "fitment-scatter.js",
                 "model-dashboard.js", "size-evolution.js"):
        shutil.copyfile(OVERRIDES / "assets/app" / name, app / name)
    mobile_results(app / "viewer.js")
    mobile_session(app / "viewer.js")
    integrated_filters(app / "viewer.js")
    compact_rows(app)
    from tools.fit_catalog import install_catalog
    install_catalog(site)
    from tools.reference_heat import build_heat, reference_catalog
    build_heat(site)
    source = (OVERRIDES / "assets/app/size-codes.js").read_text("utf8")
    payload = json.dumps(reference_catalog(), ensure_ascii=False, separators=(",", ":"))
    (app / "size-codes.js").write_text(source.replace("/*SIZE_CATALOG*/null", payload), "utf8", newline="\n")
    names=["viewer-rules.js","size-ref.css","vehicle-insights.js","vehicle-insights.css","car-sheet.js","car-sheet.css","car-tools.js","car-tools.css","fit-match.js","car-filters.css","car-filters.js","car-mobile.css","car-mobile.js","model-cards.js","model-cards.css","fit-ui.js","fit-ui.css","fit-gallery.js","fit-links.js","fit-gallery.css","site-ui.js","site-island.js"]
    for name in names:
        shutil.copyfile(OVERRIDES/"assets/app"/name,app/name)
    shutil.copyfile(OVERRIDES/"fit-gallery.html",site/"fit-gallery.html")
    patches={
        "size-evolution.js":('    back.setAttribute("aria-label", options.dashboard ? "返回一览表" : "关闭可视化");',
            '\n    if (options.dashboard && window.frameElement?.closest("[data-detail-panel]")) {\n      back.textContent = "← 车辆参数";\n      back.setAttribute("aria-label", "返回车辆参数");\n    }'),
        "vehicle-images.js":("select.title=source.dimension_id;",
            'window.FitLinks?.mount(slot,{store:market==="TM"?"TM":""},source);'),
    }
    for name,(match,addition) in patches.items():
        file=app/name
        text=file.read_text("utf8")
        if addition not in text:
            if text.count(match)!=1:
                raise ValueError("Missing detail hook "+name)
            text=text.replace(match,match+addition)
        file.write_text(text,encoding="utf8",newline="\n")
    versions={name:hashlib.sha256((app/name).read_bytes()).hexdigest()[:12] for name in [*names,*patches,"size-codes.js","size-ref.js","model-dashboard.js","fitment-scatter.js","batch-fitment-report.js","site-ui.css","viewer.js","fit-catalog.js"]}
    tools={"size-ref.html":"ref","product-fitment.html":"batch","eu-generations.html":"eu",
           "size-chart.html":"charts","size-charts.html":"charts","pickup-sales.html":"sales"}
    target={"size-match.html","size-ref.html","store-groups.html","custom-analysis.html"}
    resource_pages=target | {"product-fitment.html","model-dashboard.html","model-compare.html"}
    version=re.compile(r'(assets/app/('+"|".join(map(re.escape,versions))+r'))(?:\?v=[\w.-]+)?(?=["\'])')
    for path in site.glob("*.html"):
        before=path.read_bytes().decode("utf8")
        html=before
        if path.name in resource_pages | {"eu-generations.html"} and 'src="assets/app/size-codes.js' not in html:
            html=html.replace("</head>", '<script src="assets/app/size-codes.js"></script></head>', 1)
        if path.name=="eu-generations.html":
            html=html.replace('g.sizes.join(" / ")','g.sizes.map(s=>SizeCodes.label(s,"EU")).join(" / ")')
            html=html.replace('cell(r,size);','cell(r,SizeCodes.label(size,"EU"));')
            html=html.replace('terms.every(t=>[g.make,g.model,g.gen,...g.aliases]',
                 'terms.every(t=>terms.length===1&&SizeCodes.isCode(t)?g.sizes.some(s=>SizeCodes.code(s,"EU")===t.toUpperCase()):[g.make,g.model,g.gen,...g.aliases,...g.sizes.map(s=>SizeCodes.label(s,"EU"))]')
        if path.name=="product-fitment.html":
            for old,new in [
                ('element("td",r["自动尺码"],','element("td",SizeCodes.label(r["自动尺码"]),'),
                ('element("td",tm?r["匹配尺码"]:', 'element("td",tm?SizeCodes.label(r["匹配尺码"]):'),
                ('element("dd",r[c])','element("dd",["自动尺码","匹配尺码"].includes(c)?SizeCodes.label(r[c]):r[c])'),
                ('size.add(new Option(s,s))','size.add(new Option(SizeCodes.label(s),s))'),
                ('words.every(w=>r.search.includes(w))',
                 'words.every(w=>SizeCodes.isCode(w)?[r["自动尺码"],r["匹配尺码"]].some(s=>SizeCodes.code(s)===w.toUpperCase()):r.search.includes(w))'),
            ]:
                html=html.replace(old,new)
        if path.name in resource_pages and 'src="assets/app/fit-links.js' not in html:
            html=html.replace("</head>",'<script src="assets/app/fit-links.js"></script></head>',1)
        if path.name in resource_pages and 'assets/app/fit-ui.css' not in html:
            html=html.replace("</head>",'<link rel="stylesheet" href="assets/app/fit-ui.css"></head>',1)
        if path.name in {"size-match.html","custom-analysis.html"} and "assets/app/car-mobile.js" not in html:
            html=html.replace("</head>", '<link rel="stylesheet" href="assets/app/car-mobile.css">'
                             '<script src="assets/app/car-mobile.js"></script></head>', 1)
        if path.name=="size-match.html" and "assets/app/car-filters.js" not in html:
            html=html.replace("</head>", '<link rel="stylesheet" href="assets/app/car-filters.css">'
                             '<script src="assets/app/car-filters.js"></script></head>', 1)
        if path.name in target and "assets/app/fit-match.js" not in html:
            html=html.replace("</head>", '<script src="assets/app/fit-catalog.js"></script>'
                             '<script src="assets/app/fit-match.js"></script></head>', 1)
        if path.name in tools and "assets/app/car-tools.js" not in html:
            tool = tools[path.name]
            if tool=="eu" and "</head>" not in html:
                html=html.replace("<main>","</head><body><main>",1)
            if tool=="sales" and "car-theme:start" in html:
                html=html.replace('<link rel="stylesheet" href="assets/app/site-theme.css"><script src="assets/app/site-theme.js"></script>',"")
            # Only change the page slice in narrow mode. Preserve the full filtered array for export.
            if tool=="batch":
                html=html.replace("filtered.slice(page*limit,page*limit+limit)",
                                  "filtered.slice(window.CarTools?.continuous()?0:page*limit,page*limit+limit)")
                html=html.replace('$(".grid").scrollTop=0;', 'if(!window.CarTools?.continuous()||page===0)$(".grid").scrollTop=0;')
            if tool=="eu":
                html=html.replace("list.slice(page*40,page*40+40)",
                                  "list.slice(window.CarTools?.continuous()?0:page*40,page*40+40)")
            html=html.replace("</head>", '<link rel="stylesheet" href="assets/app/car-mobile.css">'
                              '<link rel="stylesheet" href="assets/app/car-tools.css">'
                              f'<script data-tool="{tool}" src="assets/app/car-mobile.js"></script>'
                              f'<script defer data-tool="{tool}" src="assets/app/car-tools.js"></script></head>', 1)
        if path.name in target and "assets/app/car-sheet.js" not in html:
            html=html.replace("</head>", '<link rel="stylesheet" href="assets/app/car-sheet.css">'
                             '<script src="assets/app/car-sheet.js"></script></head>', 1)
        if path.name=="size-match.html" and "assets/app/vehicle-insights.js" not in html:
            html=html.replace("</head>", '<link rel="stylesheet" href="assets/app/vehicle-insights.css">'
                              '<script src="assets/app/vehicle-insights.js"></script></head>', 1)
        html=version.sub(lambda m:m[1]+"?v="+versions[m[2]],html)
        if html!=before:
            path.write_bytes(html.encode("utf8"))
    return {"gallery":"custom-analysis.html#fits","versions":versions}
