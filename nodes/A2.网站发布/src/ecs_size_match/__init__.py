"""Apply the current size-match UI to a staged ECS snapshot using its generated page and data."""
from hashlib import sha256
from pathlib import Path
import re

ASSETS = ("viewer.js", "viewer-data.js", "match-ui.css", "match-scatter.js", "match-scatter.css")


def apply_size_match(site: Path) -> list[str]:
    app = site / "assets/app"
    page = site / "size-match.html"
    html = page.read_bytes()
    for name in ("match-ui.js", "site-ui.js", "model-cards.js", "vehicle-images.js"):
        if not (app / name).is_file() or b"assets/app/" + name.encode() not in html:
            raise ValueError(f"Missing ECS size-match dependency: {name}")
    payloads = {name: (Path(__file__).parent / name).read_bytes() for name in ASSETS}
    for name, payload in payloads.items():
        path = b"assets/app/" + name.encode()
        url = path + b"?v=" + sha256(payload).hexdigest()[:12].encode()
        html, matches = re.subn(re.escape(path) + rb'(?:\?v=[\w.-]+)?(?=")', url, html)
        if matches == 1:
            continue
        if matches or not name.startswith("match-scatter."):
            raise ValueError(f"Expected one page reference for {name}, found {matches}")
        newline = b"\r\n" if b"\r\n" in html else b"\n"
        if name.endswith(".css"):
            anchor = b"</head>"
            tag = b'<link rel="stylesheet" href="' + url + b'">'
        else:
            anchor = b'<script src="assets/app/viewer.js'
            tag = b'<script src="' + url + b'"></script>'
        if html.count(anchor) != 1:
            raise ValueError(f"Missing unique insertion point for {name}")
        html = html.replace(anchor, tag + newline + anchor, 1)
    for name, payload in payloads.items():
        (app / name).write_bytes(payload)
    page.write_bytes(html)
    return list(payloads)
