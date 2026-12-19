"""Install the BI page against pinned sales data and register it in A2 navigation."""
import hashlib
import json
import re
import shutil
from pathlib import Path

OVERRIDES = Path(__file__).resolve().parents[1] / "site_overrides"


def install_sales(site, source):
    data = json.loads(source.read_bytes())
    if data["schema"] != "vehicle-pipeline/pickup-sales-v1" or not data["sales"]:
        raise ValueError("缺少可发布的皮卡销量接口")
    shutil.copyfile(source,site / "data/generated/pickup-sales.json")
    for name in ("pickup-sales.html","assets/app/pickup-sales.css","assets/app/pickup-sales.js"):
        shutil.copyfile(OVERRIDES/name,site/name)
    island = site / "assets/app/site-island.js"
    script = island.read_text("utf8")
    # Keep the single overview at the position of the previous Size Chart shortcut.
    legacy = '["size-chart.html", "Size Chart"]'
    overview = '["size-charts.html", "尺码表总览"]'
    if legacy in script:
        script = re.sub(r',\s*\["size-charts\.html", "尺码表总览"\]', '', script)
        script = script.replace(legacy, overview, 1)
    if overview not in script:
        raise ValueError("未找到尺码表总览导航")
    script = script.replace('["pickup-sales.html", "皮卡销量 BI"]','["pickup-sales.html", "销量 BI"]')
    if '["pickup-sales.html"' not in script:
        script = script.replace(overview, overview+', ["pickup-sales.html", "销量 BI"]',1)
    island.write_text(script,"utf8")
    home = site / "index.html"
    if home.is_file():
        html = home.read_text("utf8").replace('href="size-chart.html"', 'href="size-charts.html"').replace('<span>Size Chart</span>', '<span>尺码表总览</span>')
        if 'href="pickup-sales.html"' not in html:
            html = html.replace('</nav>', '<a class="home-action" href="pickup-sales.html"><span>销量 BI</span><strong>按车类和车型查看店铺销量</strong></a></nav>',1)
        home.write_text(html,"utf8")
    old_page = site / "size-chart.html"
    if old_page.is_file():
        html = old_page.read_text("utf8")
        redirect = '<script>if(!location.search)location.replace("size-charts.html"+location.hash)</script>'
        if redirect not in html:
            old_page.write_text(html.replace('<head>', '<head>'+redirect,1),"utf8")
    digest = hashlib.sha256(island.read_bytes()).hexdigest()[:12]
    theme = site / "assets/app/site-theme.js"
    shutil.copyfile(OVERRIDES/"assets/app/site-theme.js", theme)
    theme_version = hashlib.sha256(theme.read_bytes()).hexdigest()[:12].encode()
    for page in site.rglob("*.html"):
        raw = page.read_bytes()
        updated = re.sub(rb'(assets/app/site-island\.js)(?:\?v=[\w.-]+)?(?=["\'])',lambda m:m[1]+b'?v='+digest.encode(),raw)
        updated = re.sub(rb'(assets/app/site-theme\.js)(?:\?v=[\w.-]+)?(?=["\'])',lambda m:m[1]+b'?v='+theme_version,updated)
        if updated != raw:
            page.write_bytes(updated)
    page = site / "pickup-sales.html"
    html = page.read_text("utf8")
    for ext in ("js","css"):
        asset = "assets/app/pickup-sales." + ext
        version = hashlib.sha256((site/asset).read_bytes()).hexdigest()[:12]
        html = html.replace(asset+'"',asset+'?v='+version+'"')
    tags = '<link rel="stylesheet" href="assets/app/site-theme.css"><script src="assets/app/site-theme.js"></script>'
    page.write_text(html.replace('</head>',tags+'</head>'),"utf8")

