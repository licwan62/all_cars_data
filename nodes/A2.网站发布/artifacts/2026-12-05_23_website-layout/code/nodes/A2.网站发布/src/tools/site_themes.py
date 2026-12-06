"""Install shared appearance controls into full pages and embedded size charts."""
import hashlib
import os
import re
import shutil
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "site_overrides/assets/app"


def install_themes(site):
    destination = site / "assets/app"
    files = ("site-theme.css", "site-theme.js")
    revision = hashlib.sha256()
    for name in files:
        revision.update((ASSETS / name).read_bytes())
        shutil.copyfile(ASSETS / name, destination / name)
    version = revision.hexdigest()[:12]
    island = destination / "site-island.js"
    island_version = None
    if island.exists():
        nav = island.read_text("utf-8")
        nav = re.sub(r'\["model-(?:dashboard|compare)\.html",\s*"[^"]+"\],\s*', "", nav)
        island.write_text(nav, "utf-8")
        island_version = hashlib.sha256(island.read_bytes()).hexdigest()[:12]
    pages = sorted(site.rglob("*.html"))
    for page in pages:
        html = page.read_text("utf-8")
        if island_version:
            html = re.sub(r'(assets/app/site-island\.js)(?:\?v=[\w.-]+)?(?=["\'])', lambda m: m[1]+"?v="+island_version, html)
        html = re.sub(r"<!-- car-theme:start -->.*?<!-- car-theme:end -->", "", html, flags=re.S)
        prefix = Path(os.path.relpath(destination, page.parent)).as_posix()
        tags = (f'<!-- car-theme:start --><link rel="stylesheet" href="{prefix}/site-theme.css?v={version}">'
                f'<script src="{prefix}/site-theme.js?v={version}"></script><!-- car-theme:end -->')
        head = re.search(r"</head\s*>", html, re.I)
        title = re.search(r"</title\s*>", html, re.I)
        if head:
            index = head.start()
        elif title:
            index = title.end()
        else:
            opening = re.search(r"<(?:html|!doctype)[^>]*>", html, re.I)
            index = opening.end() if opening else 0
        page.write_text(html[:index] + tags + html[index:], "utf-8")
    return len(pages)
