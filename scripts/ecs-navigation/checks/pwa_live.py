"""Read-only HTTPS and authorization probes. No credentials, no TLS exceptions."""
from pathlib import Path
from playwright.sync_api import sync_playwright

base = "https://47.118.61.79"
public = Path(__file__).resolve().parents[1] / "pwa/public"
with sync_playwright() as pw:
    for channel in ("msedge", "chrome"):
        browser = pw.chromium.launch(channel=channel, args=["--no-proxy-server"])
        page = browser.new_page()
        resp = page.goto(base + "/manifest.webmanifest", timeout=15000)
        print(channel, resp.status, resp.security_details(), flush=True)
        assert resp.ok and page.evaluate("isSecureContext")
        for file in public.rglob("*"):
            if not file.is_file():
                continue
            path = "/" + file.relative_to(public).as_posix()
            r = page.request.get(base + path)
            print(path, r.status, r.headers["content-type"], r.headers.get("cache-control"))
            assert r.status == 200 and r.body() == file.read_bytes()
            assert r.headers["cache-control"] == "no-cache"
        print(page.evaluate("""async () => {
            await navigator.serviceWorker.register('/sw.js', {scope:'/', updateViaCache:'none'});
            return (await navigator.serviceWorker.ready).scope;
        }"""))
        for path in ["/", "/car/size-match.html", "/product-center/", "/api/v1/",
                     "/internal-reports/html/index.html", "/pwa/private", "/account/"]:
            r = page.request.get(base + path, max_redirects=0)
            print(path, r.status, r.body().count(b"/manifest.webmanifest"))
            assert r.status == 401 and r.headers["www-authenticate"].startswith("Basic")
        browser.close()
