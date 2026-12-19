from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
svg = (root / "icon.svg").read_text()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page()
    for name, size in [("icon", 192), ("icon", 512), ("maskable", 512)]:
        source = svg
        if name == "maskable":
            source = svg.replace('rx="108"', 'rx="0"').replace("256 256)", "256 256) scale(.86)")
        page.set_viewport_size({"width": size, "height": size})
        page.set_content('<style>body{margin:0}svg{display:block}</style>' + source)
        page.screenshot(path=root / f"public/pwa/{name}-{size}.png", omit_background=True)
    browser.close()
