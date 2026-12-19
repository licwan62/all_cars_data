"""Install the drawing workspace while retaining the live records and analysis reports."""
import re
from hashlib import sha256
from pathlib import Path


def install_patterns(site: Path):
    page = site / "custom-analysis.html"
    html = page.read_text("utf8")
    app = Path(__file__).parents[1] / "site_overrides/assets/app"
    if html.count('id="pattern-board-data"') != 1 or html.count('id="pattern-fitment-data"') != 1:
        raise ValueError("Missing pattern records")
    if '<style id="pattern-layout">' not in html:
        ui = re.findall(r'<link [^>]*href="assets/app/site-ui.css[^>]*>|<script src="assets/app/site-ui.js[^>]*></script>', html)
        if len(ui) != 2:
            raise ValueError("Unexpected pattern navigation")
        html = (html[:html.index("<title>")] + "<title>定制&amp;通用版型</title>" + "".join(ui)
                + '<style id="pattern-layout"></style></head><body>' + html[html.index('<div class="pattern-tools">'):])
    start = html.index('<style id="pattern-layout">')
    head = html[:start]
    data_start = html.index('<script id="pattern-fitment-data"')
    data_end = html.index('</script>', html.index('<script id="pattern-board-data"')) + len('</script>')
    # Keep optional gallery hooks when only rebuilding the drawing workspace.
    hooks = "".join(re.findall(
        r'<link [^>]*href="assets/app/(?:car-mobile|car-sheet)\.css[^>]*>|<script src="assets/app/(?:size-codes|fit-links|car-mobile|fit-match|fit-catalog|car-sheet)\.js[^>]*></script>',
        html[start:data_start],
    ))
    reports = html[html.index('<section id="reports"', data_end):]
    reports = reports.split('<script id="pattern-controls">')[0].split('</body>')[0]
    reports = reports.split('<script src="assets/app/pattern-overview.js')[0]
    reports = re.sub(r'<script data-pattern-search .*?</script>', '', reports)
    reports = re.sub(r'<script src="assets/app/site-common.js[^>]*></script>', '', reports)
    versions = {}
    for name in ("site-island.js", "fit-ui.js", "fit-ui.css", "pattern-overview.js", "pattern-pdf.js", "fit-mapping.js",
                 "fit-gallery.css", "fit-gallery.js", "site-ui.js", "fit-links.js", "car-mobile.js"):
        content = (app / name).read_bytes()
        (site / "assets/app" / name).write_bytes(content)
        versions[name] = sha256(content).hexdigest()[:12]
    library = Path("assets/vendor/pdf-lib/pdf-lib-1.17.1.min.js")
    (site / library).parent.mkdir(parents=True, exist_ok=True)
    (site / library).write_bytes((app.parents[1] / library).read_bytes())
    css = (app / "pattern-workspace.css").read_text("utf8")
    controls = (app / "pattern-workspace.js").read_text("utf8")
    markup = (app / "pattern-workspace.html").read_text("utf8")
    markup = markup.replace("<!-- fit-manager -->", (app / "pattern-cases.html").read_text("utf8"))
    (site / "fit-gallery.html").write_bytes((app.parents[1] / "fit-gallery.html").read_bytes())
    page.write_text(f'''{head}<style id="pattern-layout">
{css}</style>
<link href="assets/app/fit-gallery.css?v={versions["fit-gallery.css"]}" rel="stylesheet">
<link href="assets/app/fit-ui.css?v={versions["fit-ui.css"]}" rel="stylesheet">
<script src="assets/app/fit-ui.js?v={versions["fit-ui.js"]}"></script>{hooks}</head>
<body class="fit-space">
{markup}
{html[data_start:data_end]}
</div>
{reports.strip()}
<script src="assets/app/pattern-overview.js?v={versions["pattern-overview.js"]}"></script>
<script src="assets/app/pattern-pdf.js?v={versions["pattern-pdf.js"]}"></script>
<script src="assets/app/fit-mapping.js?v={versions["fit-mapping.js"]}"></script>
<script src="assets/app/fit-gallery.js?v={versions["fit-gallery.js"]}"></script>
<script id="pattern-controls">
{controls}</script>
<script data-pattern-search src="assets/app/site-island.js?v={versions["site-island.js"]}"></script>
</body></html>
''', encoding="utf8", newline="\n")
    updated = [page.name, "fit-gallery.html"]
    assets = re.compile(r'(assets/app/(site-ui\.js|site-island\.js|fit-links\.js|car-mobile\.js))(?:\?v=[\w.-]+)?(?=["\'])')
    for path in site.glob("*.html"):
        before = path.read_bytes()
        after = assets.sub(lambda m: m[1] + "?v=" + versions[m[2]], before.decode("utf8")).encode("utf8")
        if after != before:
            path.write_bytes(after)
            if path.name not in updated:
                updated.append(path.name)
    return {"updated_pages": updated}
