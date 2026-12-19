"""Install F1 without replacing year, image index, pattern or shop data in an A2 baseline."""
import hashlib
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


def install_gallery(site):
    app=site/"assets/app"
    patterns = site / "custom-analysis.html"
    if patterns.is_file() and 'id="pattern-board-data"' in patterns.read_text("utf8"):
        from tools.pattern_workspace import install_patterns
        install_patterns(site)
    mobile_results(app / "viewer.js")
    mobile_session(app / "viewer.js")
    names=["car-mobile.css","car-mobile.js","model-cards.js","model-cards.css","fit-ui.js","fit-ui.css","fit-gallery.js","fit-links.js","fit-gallery.css","site-ui.js","site-island.js"]
    for name in names:
        shutil.copyfile(OVERRIDES/"assets/app"/name,app/name)
    shutil.copyfile(OVERRIDES/"fit-gallery.html",site/"fit-gallery.html")
    patches={
        "vehicle-images.js":("select.title=source.dimension_id;",
            'window.FitLinks?.mount(slot,{store:market==="TM"?"TM":""},source);'),
        "size-ref.js":("dialog.showModal();",
            'window.FitLinks?.mount(dialog.querySelector(".ref-dialog-content"),{market:region,size:item.size});'),
    }
    for name,(match,addition) in patches.items():
        file=app/name
        text=file.read_text("utf8")
        if addition not in text:
            if text.count(match)!=1:
                raise ValueError("Missing detail hook "+name)
            text=text.replace(match,match+addition)
        file.write_text(text,encoding="utf8",newline="\n")
    versions={name:hashlib.sha256((app/name).read_bytes()).hexdigest()[:12] for name in [*names,*patches,"site-ui.css","viewer.js"]}
    target={"size-match.html","size-ref.html","store-groups.html","custom-analysis.html"}
    version=re.compile(r'(assets/app/('+"|".join(map(re.escape,versions))+r'))(?:\?v=[\w.-]+)?(?=["\'])')
    for path in site.glob("*.html"):
        before=path.read_bytes().decode("utf8")
        html=before
        if path.name in target and 'src="assets/app/fit-links.js' not in html:
            html=html.replace("</head>",'<script src="assets/app/fit-links.js"></script></head>',1)
        if path.name in target and 'assets/app/fit-ui.css' not in html:
            html=html.replace("</head>",'<link rel="stylesheet" href="assets/app/fit-ui.css"></head>',1)
        if path.name in {"size-match.html","fit-gallery.html","custom-analysis.html"} and "assets/app/car-mobile.js" not in html:
            html=html.replace("</head>", '<link rel="stylesheet" href="assets/app/car-mobile.css">'
                             '<script src="assets/app/car-mobile.js"></script></head>', 1)
        html=version.sub(lambda m:m[1]+"?v="+versions[m[2]],html)
        if html!=before:
            path.write_bytes(html.encode("utf8"))
    return {"gallery":"fit-gallery.html","versions":versions}
