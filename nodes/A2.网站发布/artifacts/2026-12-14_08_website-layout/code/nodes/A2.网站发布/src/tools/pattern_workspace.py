"""Update the pattern workspace while preserving the published data and drawing assets."""
import re
from hashlib import sha256
from pathlib import Path


def install_patterns(site: Path):
    page = site / "custom-analysis.html"
    html = page.read_text("utf8")
    app = Path(__file__).parents[1] / "site_overrides/assets/app"
    css = (app / "pattern-workspace.css").read_text("utf8")
    js = (app / "pattern-workspace.js").read_text("utf8")
    if '<style id="pattern-layout">' not in html:
        ui = re.findall(r'<link [^>]*href="assets/app/site-ui.css[^>]*>|<script src="assets/app/site-ui.js[^>]*></script>', html)
        if len(ui) != 2 or html.count('id="pattern-board-data"') != 1:
            raise ValueError("Unexpected pattern page or shared navigation")
        html = html[:html.index("<title>")] + """<title>定制&amp;通用版型</title>
""" + "".join(ui) + """
<style id="pattern-layout"></style></head>
<body>
<header class="workspace-title">
<h1>定制&amp;通用版型</h1>
<nav class="modes" aria-label="分析视图"><a href="#patterns">版型图纸</a><a href="#reports">车型分析报告</a></nav>
<a class="back" href="size-match.html">尺码配对 ↗</a>
</header>
<main><div id="patterns">
<section class="pattern-board" id="pattern-board" aria-label="版型图纸">
""" + html[html.index('<div class="pattern-tools">'):]
        html = html.replace('<div class="pattern-directory-title">车型 / 版型目录</div>',
                            '<div class="pattern-directory-title">版型目录<span id="pattern-count" role="status"></span></div>')
        html = html.replace('  <script src="assets/app/site-common.js?v=c2c636493986"></script>', '')
        html = html.replace('</body>', '<script id="pattern-controls"></script></body>')
    for tag, name, code in [('style', 'pattern-layout', css), ('script', 'pattern-controls', js)]:
        start = html.index('>', html.index(f'<{tag} id="{name}"')) + 1
        html = html[:start] + '\n' + code + html[html.index(f'</{tag}>', start):]
    island = (app / "site-island.js").read_bytes()
    (site / "assets/app/site-island.js").write_bytes(island)
    version = sha256(island).hexdigest()[:12]
    html = re.sub(r'<script data-pattern-search .*?</script>', '', html)
    html = html.replace('</body>', f'<script data-pattern-search src="assets/app/site-island.js?v={version}"></script></body>')
    page.write_text(html, encoding="utf8", newline="\n")
    return {"updated_pages": [page.name]}
