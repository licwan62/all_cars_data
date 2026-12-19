"""Exercise both sizing actions in every released standalone chart."""

import asyncio
from urllib.parse import quote
from playwright.async_api import async_playwright, expect
from matrix import routes, loaded


async def main():
    sheets = [path for _, path in routes() if "/data/source/html/" in path]
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        page = await browser.new_page(viewport={"width": 1280, "height": 720})
        try:
            for path in sheets:
                await page.goto(
                    "http://127.0.0.1:9183" + quote(path, safe="/"),
                    wait_until="domcontentloaded",
                )
                await loaded(page, path)
                for label in ["原尺寸", "适宽"]:
                    btn = page.get_by_role("button", name=label, exact=True)
                    await btn.click()
                    await expect(btn).to_have_attribute("aria-pressed", "true")
                    assert await page.evaluate(
                        "document.documentElement.scrollWidth <= innerWidth+1"
                    ), path
        finally:
            await browser.close()
    print(f"{len(sheets)} chart sheets, both size controls passed.")


if __name__ == "__main__":
    asyncio.run(main())
