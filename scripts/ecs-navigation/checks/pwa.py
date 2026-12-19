"""Run with checks/serve.py PORT candidate using a throwaway browser profile."""
import sys
import tempfile
from playwright.sync_api import sync_playwright

origin = "http://127.0.0.1:" + str(int(sys.argv[1]))
app = {"manifestId": origin + "/"}
with sync_playwright() as pw:
    for channel in ("chrome", "msedge"):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            ctx = pw.chromium.launch_persistent_context(
                tmp, channel=channel, headless="--install" not in sys.argv, no_viewport=True,
                http_credentials={"username": "ecs", "password": "preview", "origin": origin},
                args=["--window-position=-2400,0", "--no-proxy-server"],
            )
            page = ctx.pages[0]
            cdp = ctx.new_cdp_session(page)
            print(channel, cdp.send("Browser.getVersion")["product"], flush=True)
            for path in ["/", "/product-center/", "/car/size-match.html"]:
                page.goto(origin + path, wait_until="domcontentloaded")
                page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=10000)
                assert page.locator('link[rel="manifest"]').count() == 1, path
                manifest = cdp.send("Page.getAppManifest")
                assert manifest["url"] == origin + "/manifest.webmanifest" and not manifest["errors"], manifest
                assert manifest["parsed"]["scope"] == origin + "/"
                errors = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
                print(path, errors, flush=True)
                assert not errors
            assert page.evaluate("""async () => {
                const m = await (await fetch('/manifest.webmanifest')).json();
                if (m.id !== '/' || m.start_url !== '/' || m.display !== 'standalone') return false;
                for (const icon of m.icons) {
                    const img = new Image();
                    img.src = icon.src;
                    await img.decode();
                    if (img.naturalWidth + 'x' + img.naturalHeight !== icon.sizes) return false;
                }
                await fetch('/api/v1/');
                return true;
            }""")
            keys = page.evaluate("""async () => (await Promise.all((await caches.keys()).map(async k =>
                (await (await caches.open(k)).keys()).map(r => r.url)))).flat()""")
            print("cache", keys, flush=True)
            assert len(keys) == 3 and all(k.startswith(origin + "/pwa/") for k in keys)
            if "--install" in sys.argv:
                cdp.send("PWA.install", {**app, "installUrlOrBundleUrl": page.url})
                try:
                    print("installed", flush=True)
                    # CDP silent installs can default to a tab. Select the window option explicitly.
                    cdp.send("PWA.changeAppUserSettings", {**app, "displayMode": "standalone"})
                    with ctx.expect_page(timeout=10000) as opened:
                        cdp.send("PWA.launch", app)
                    window = opened.value
                    window.wait_for_url(origin + "/")
                    assert window.evaluate("matchMedia('(display-mode: standalone)').matches")
                    print("standalone", window.url, flush=True)
                    window.goto(origin + "/product-center/", wait_until="domcontentloaded")
                    assert window.evaluate("matchMedia('(display-mode: standalone)').matches")
                    assert window.evaluate("navigator.serviceWorker.controller.scriptURL") == origin + "/sw.js"
                    window.close()
                finally:
                    cdp.send("PWA.uninstall", app)
            ctx.close()

