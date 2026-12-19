"""Exercise native Chromium page zoom on loopback previews at a fixed physical window."""

import json, sys, tempfile
from pathlib import Path
from urllib.parse import quote, urlsplit
import asyncio
from playwright.async_api import async_playwright
from matrix import OUT, GEOM, loaded, routes


async def capture(stage):
    port = 9182 if stage == "before" else 9183
    host = f"http://127.0.0.1:{port}"
    out = OUT / stage / "1280x720-zoom125"
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        ext = Path(tmp) / "extension"
        ext.mkdir()
        (ext / "manifest.json").write_text(
            json.dumps(
                {
                    "manifest_version": 3,
                    "name": "Local acceptance zoom",
                    "version": "1.0",
                    "permissions": ["tabs"],
                    "background": {"service_worker": "zoom.js"},
                }
            )
        )
        (ext / "zoom.js").write_text(
            "chrome.runtime.onInstalled.addListener(() => {});"
        )
        async with async_playwright() as pw:
            ctx = await pw.chromium.launch_persistent_context(
                Path(tmp) / "profile",
                channel="chromium",
                headless=True,
                viewport={"width": 1280, "height": 720},
                locale="zh-CN",
                timezone_id="Asia/Shanghai",
                reduced_motion="reduce",
                color_scheme="light",
                args=[
                    "--disable-extensions-except=" + str(ext),
                    "--load-extension=" + str(ext),
                ],
            )
            await ctx.route(
                "**/*",
                lambda r: (
                    r.continue_()
                    if urlsplit(r.request.url).hostname in ("127.0.0.1", None)
                    else r.abort()
                ),
            )
            worker = (
                ctx.service_workers[0]
                if ctx.service_workers
                else await ctx.wait_for_event("serviceworker")
            )
            page = ctx.pages[0]
            await page.goto(host)
            zoom = await worker.evaluate(
                "async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,1.25);return chrome.tabs.getZoom(tab.id)}"
            )
            assert zoom == 1.25
            for key, route in routes():
                if "/data/source/html/" in route and not route.endswith(
                    "/tm-chart-measure.html"
                ):
                    continue
                result = {"route": route, "chromeZoom": zoom}
                try:
                    await page.goto(
                        host + quote(route, safe="/"), wait_until="domcontentloaded"
                    )
                    if route in [
                        "/car/",
                        "/car/model-compare.html",
                        "/car/model-dashboard.html",
                    ]:
                        await page.wait_for_url("**/size-match.html*")
                    await loaded(page, urlsplit(page.url).path)
                    await page.wait_for_function(
                        "innerWidth===1024 && innerHeight===576 && devicePixelRatio===1.25"
                    )
                    result.update(await page.evaluate(GEOM))
                    result["devicePixelRatio"] = await page.evaluate("devicePixelRatio")
                    await page.screenshot(
                        path=out / (key + ".png"), animations="disabled", caret="hide"
                    )
                except Exception as exc:
                    result["failure"] = str(exc)[:350]
                (out / (key + ".json")).write_text(
                    json.dumps(result, ensure_ascii=False, indent=1), "utf8"
                )
            await ctx.close()


if __name__ == "__main__":
    for stage in sys.argv[1:]:
        asyncio.run(capture(stage))
