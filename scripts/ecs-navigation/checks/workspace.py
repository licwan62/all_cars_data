"""Playwright checks against the local ECS snapshot. All writes stay in fixtures."""

import os
import sys

from playwright.sync_api import sync_playwright
from settings import CAPTURES

w = CAPTURES / "workspace"
w.mkdir(parents=True, exist_ok=True)
pw = sync_playwright().start()
b = pw.chromium.launch(channel=os.environ.get("ECS_TEST_CHANNEL", "msedge"))
url = "http://127.0.0.1:" + str(int(sys.argv[1] if len(sys.argv) > 1 else "9183")) + "/"
errors = []


def new(width=390):
    p = b.new_page(
        viewport={"width": width, "height": 844 if width < 800 else 900},
        has_touch=width < 800,
        is_mobile=width < 800,
        locale="zh-CN",
    )
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.set_default_timeout(5000)
    return p


def snap(name):
    p.wait_for_timeout(320)
    print(
        name,
        p.evaluate(
            """[document.documentElement.scrollWidth,innerWidth,document.documentElement.scrollHeight]"""
        ),
    )
    p.screenshot(path=w / (name + ".png"))


paths = [
    "",
    "product-center/",
    "car-cover-asins/",
    "keyword-analysis/",
    "keyword-inspector/",
    "fba-labels/",
    "brand-store/",
    "ai-artboards/",
    "ai-artboards/sewing/",
    "ru-delivery/gallery",
    "listing-checker/",
    "car-logos/",
]


def product(r):
    items = [
        {
            "id": str(i),
            "local_sku": "TX-" + str(i + 111),
            "name": ["Toyota Camry", "Acura MDX", "Chevrolet Blazer", "Audi S3"][i % 4]
            + " 车衣",
            "family": ["防冰雹", "通用"][i % 2],
            "size": "3XL",
            "stock_date": "2026-12-15",
            "stock_size": "3XL",
            "stock_history_size": "3XL",
            "stock_qty": 2,
            "stock_status": "已备货",
            "listings": [
                {
                    "asin": "B0TEST" + str(1000 + i),
                    "source_fit": "2025-2026",
                    "source_check": "待核",
                }
            ],
            "assets": [],
            "fitments": [],
            "batches": [],
        }
        for i in range(76)
    ]
    suffix = r.request.url.split("/api/v1/")[-1]
    if suffix.startswith("products/"):
        r.fulfill(json=items[int(suffix.split("/")[-1])])
    elif suffix == "products":
        r.fulfill(json={"items": items})
    else:
        r.fulfill(json={"items": []})


def go(i, width=390, dark=False):
    global p
    p = new(width)
    p.route("**/api/v1/**", product)
    if dark:
        p.emulate_media(color_scheme="dark")
    p.goto(url + paths[i], wait_until="domcontentloaded")
    p.wait_for_timeout(480)
    return p


def pick(q):
    return p.locator(q).first


def click(q):
    pick(q).click()
    p.wait_for_timeout(210)


def searchfor(q):
    pick(".sx-input").fill(q)
    pick(".sx-input").blur()
    p.wait_for_timeout(265)


def back():
    p.keyboard.press("Escape")
    p.wait_for_timeout(210)


def ui(i, w0=390):
    go(i, w0)
    p.set_default_timeout(3200)


def flow(i):
    ui(i)
    if i == 0:
        searchfor("车缝")
        assert p.locator("#sites a:visible").count() == 1
    if i in (1, 2, 9):
        target = {1: "#content tbody tr", 2: "main tbody tr", 9: "#content .card"}[i]
        count = p.locator(target).count()
        p.evaluate("scrollTo(0,document.documentElement.scrollHeight)")
        p.wait_for_timeout(520)

        assert p.locator(target).count() > count
        p.evaluate("scrollTo(0,0)")
        p.wait_for_timeout(350)
    if i == 1:
        searchfor("TX-184")
        assert p.locator("#content tbody tr").count() == 1
        click("#content td:nth-child(2)")
        pick("#modal").wait_for()
        snap("product")
        p.go_back()
        pick("#modal").wait_for(state="hidden")
        searchfor("")
        click(".sx-filter")
        pick(".sx-control select").select_option(index=1)
        click(".sx-done")
        assert pick("#filter").input_value()
        click(".sx-quick")
        pick("#modal").wait_for()
        snap("pedit")
    if i == 2:
        click(".sx-title")
        pick(".sx-find").fill("Camry")
        click(".sx-index-row")
        assert "Camry" in pick("main h2").inner_text()
        with p.expect_download() as out:
            click(".sx-quick")
        assert out.value.path().stat().st_size > 0
        click("main td[data-sx-cell=title]")
        snap("asinbody")
        p.go_back()
        pick("body>dialog").wait_for(state="hidden")
        click(".sx-filter")
        pick(".sx-control select").select_option("3")
        click(".sx-done")
        assert pick("#batch").input_value() == "3"
        snap("batch3")
    if i == 3:
        searchfor("turkey")
        assert pick("[data-control=query]").input_value() == "turkey"
        click(".termcard")
        snap("adbody")
        back()
    if i == 4:
        searchfor("water")
        assert p.frames[-1].locator("#query").input_value() == "water"
        click(".sx-title")
        click(".sx-action:nth-of-type(2)")
        p.wait_for_timeout(350)
        snap("keynext")
    if i == 5:
        click("[data-view=history]")
        pick("#history-view").wait_for()
        click("[data-view=source]")
    if i == 6:
        searchfor("ford")
        snap("storeFord")
        assert p.locator(".sx-suggestions a:visible").count()
        click(".sx-suggestions a")
        assert "ford" in p.url.lower()
    if i == 7:
        click(".sx-filter")
        pick(".sx-control select").select_option(label="PLT")
        assert p.locator(".sx-control input").count() == 1
        click(".sx-done")
    if i == 8:
        pick("#files").set_input_files(
            {
                "name": "test.svg",
                "mimeType": "image/svg+xml",
                "buffer": b'<svg xmlns="http://www.w3.org/2000/svg"/>',
            }
        )
        assert pick("#export").is_enabled()
    if i == 9:
        searchfor("Toyota Camry")
        snap("rucamry")
        click(".cover")
        snap("cover")
        back()
        click(".record-link")
        snap("ruinfo")
        back()
        click(".sx-filter")
        click(".sx-action:has-text('俄罗斯')")
        searchfor("Granta")
        assert p.locator(".card").count() >= 1
    if i == 10:
        click(".sx-quick")
        pick("#upload").wait_for()
        snap("listingAdd")
        click("#cancel-upload")
        click(".sx-more")
        click(".sx-action:has-text('自定义词汇')")
        pick("#vocabulary-dialog").wait_for()
        back()
    if i == 11:
        searchfor("Audi")
        click(".brand-row:visible .logo-preview")
        pick(".picture-sheet").wait_for()
        snap("logoViewer")
        back()


def labels():
    ui(5)
    p.route(
        "**/fba-labels/api/sources",
        lambda r: r.fulfill(json={"files": ["example.pdf"]}),
    )
    p.route(
        "**/fba-labels/api/inspection?*",
        lambda r: r.fulfill(
            json={"fnskus": {"X000000001": [1]}, "total": 1, "errors": []}
        ),
    )
    p.reload()
    p.get_by_text("example.pdf", exact=True).first.wait_for()
    if pick("[data-view=mapping]").is_disabled():
        p.get_by_role("button", name="选择文件", exact=True).first.click()
    click("[data-view=mapping]")
    pick("#mapping-summary").wait_for()
    snap("maplabel")
    click("[data-view=result]")
    pick("#generate").wait_for()
    snap("resultlabel")


def listing():
    ui(10)
    job = {
        "id": "fixture",
        "name": "test.zip",
        "display_name": "本地验收样例",
        "state": "complete",
        "mode": "spell",
        "total": 72,
        "done": 72,
        "created": "2026-12-01T00:00:00Z",
        "sha": "a" * 64,
        "rows": [
            {
                "id": i,
                "path": f"示例/{i}.jpg",
                "sku": "MSKU-LONG-12345678901234567890-" + str(i),
                "status": "clean",
            }
            for i in range(72)
        ],
    }
    p.route("**/api/jobs", lambda r: r.fulfill(json=[job]))
    p.route("**/api/jobs/fixture", lambda r: r.fulfill(json=job))
    p.reload()
    p.wait_for_selector("#rows tr")
    snap("listresults")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    searchfor("LONG-12345678901234567890-48")
    assert p.locator("#rows tr").count() == 1
    click("#rows tr")
    snap("listdetail")


def gesture(selector, dx, dy):
    b = pick(selector).bounding_box()
    x = b["x"] + b["width"] / 2
    y = b["y"] + min(20, b["height"] / 2)
    c = p.context.new_cdp_session(p)

    def touch(t, x, y):
        c.send(
            "Input.dispatchTouchEvent",
            {
                "type": t,
                "touchPoints": [] if t == "touchEnd" else [{"x": x, "y": y, "id": 1}],
            },
        )

    touch("touchStart", x, y)
    for i in range(1, 6):
        touch("touchMove", x + dx * i / 5, y + dy * i / 5)
    touch("touchEnd", x + dx, y + dy)
    c.detach()
    p.wait_for_timeout(330)


def touch_checks():
    ui(1)
    click(".sx-menu")
    gesture(".sx-panel-head", -120, 0)
    pick("dialog.sx-overlay").wait_for(state="hidden")
    click(".sx-filter")
    gesture(".sx-panel-head", 0, -115)
    print("high", pick(".sx-panel").bounding_box())
    assert pick(".sx-panel").bounding_box()["height"] > 800
    gesture(".sx-panel-head", 0, 118)
    assert pick(".sx-panel").bounding_box()["height"] < 790
    gesture(".sx-panel-head", 0, 118)
    pick("dialog.sx-overlay").wait_for(state="hidden")
    click("#content tbody td:nth-child(2)")
    gesture("#modal .sx-grip", 0, -130)
    print("native", pick("#modal").bounding_box())
    assert pick("#modal").bounding_box()["height"] > 800
    gesture("#modal .sx-grip", 0, 135)
    assert pick("#modal").bounding_box()["height"] < 790
    gesture("#modal .sx-grip", 0, 135)
    pick("#modal").wait_for(state="hidden")
    print("gestures", errors)
    p.close()


def keyword_checks():
    ui(4)
    p.wait_for_timeout(450)
    f = p.frames[-1]
    target = f.locator(".table-scroll tbody tr")
    assert target.count() == 50
    print(
        "pager",
        f.locator(".pagination").is_visible(),
        f.locator(".table-scroll").evaluate(
            "el=>[el.clientHeight,el.scrollHeight,el.closest('section').className]"
        ),
    )
    snap("keywords")
    for i in range(2):
        f.locator(".table-scroll").evaluate("el=>el.scrollTop=el.scrollHeight")
        p.wait_for_timeout(530)
        print(
            target.count(),
            f.locator(".table-scroll").evaluate("el=>[el.scrollTop,el.scrollHeight]"),
        )
        assert target.count() == 100 + 50 * i
    assert not pick(".sx-input").is_visible()
    f.locator(".table-scroll").evaluate("el=>el.scrollTop-=90")
    pick(".sx-input").wait_for()
    searchfor("water")
    assert target.count() <= 50
    p.close()


def desktop_edit():
    ui(1, 1280)
    pick("#content tbody tr").focus()
    p.keyboard.press("Enter")
    pick("#modal").wait_for()
    p.wait_for_timeout(300)
    pos = pick("#modal").bounding_box()
    assert pos["x"] > 0 and pos["x"] + pos["width"] == 1280
    p.mouse.click(30, 320)
    pick("#modal").wait_for(state="hidden")
    assert pick("#content tbody tr").evaluate("e=>document.activeElement===e")
    click("#content tbody td:nth-child(2)")
    click('#modal button:has-text("编辑商品")')
    assert pick("#modal input[name=local_sku]").get_attribute("readonly") is not None
    pick("#modal input[name=name]").fill("本地修改测试")
    snap("editDesktop")
    payloads = []

    def save(r):
        payloads.append(r.request.post_data_json)
        r.fulfill(json={"id": "sample"})

    p.route("**/api/v1/batches", save)
    p.route(
        "**/api/v1/batches/sample",
        lambda r: r.fulfill(
            json={
                "id": "sample",
                "items": [],
                "status": "done",
                "batch_type": "product_update",
                "errors": [],
            }
        ),
    )
    click("#modal [data-op=save]")
    assert payloads[0]["batch_type"] == "product_update"
    assert payloads[0]["items"][0]["name"] == "本地修改测试"
    assert payloads[0]["items"][0]["local_sku"] == "TX-111"
    print("PC edit OK", errors)
    p.close()


def photo_gestures():
    ui(9)
    searchfor("Toyota Camry")
    click(".cover")
    viewer = pick("#lightbox")
    before = viewer.inner_text().strip()[:78]

    def swipePhoto(dx, dy):
        c = p.context.new_cdp_session(p)
        for step in range(7):
            c.send(
                "Input.dispatchTouchEvent",
                {
                    "type": "touchStart"
                    if step == 0
                    else "touchEnd"
                    if step == 6
                    else "touchMove",
                    "touchPoints": []
                    if step == 6
                    else [
                        {"x": 184 + dx * step / 5, "y": 350 + dy * step / 5, "id": 1}
                    ],
                },
            )
        c.detach()
        p.wait_for_timeout(290)

    swipePhoto(-115, 0)
    print("before", before, "after", viewer.inner_text().strip()[:78])
    assert before != viewer.inner_text().strip()[:78]
    c = p.context.new_cdp_session(p)
    for step in range(7):
        c.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touchStart"
                if step == 0
                else "touchEnd"
                if step == 6
                else "touchMove",
                "touchPoints": []
                if step == 6
                else [
                    {"x": 190 + (j * 2 - 1) * (45 + step * 11), "y": 400, "id": j + 1}
                    for j in range(2)
                ],
            },
        )
    p.wait_for_timeout(170)
    c.detach()
    factor = pick("#original").evaluate(
        "img=>new DOMMatrix(getComputedStyle(img).transform).a"
    )
    print("pinch", factor)
    assert factor > 1.5
    swipePhoto(0, 148)
    viewer.wait_for(state="hidden")
    assert pick(".sx-input").input_value() == "Toyota Camry"
    p.close()
    ui(11)
    searchfor("Audi")
    click(".brand-row:visible .logo-preview")
    first = pick(".picture-sheet").inner_text()
    swipePhoto(-90, 0)
    assert first != pick(".picture-sheet").inner_text()
    swipePhoto(0, 151)
    pick(".picture-sheet").wait_for(state="hidden")
    assert pick(".sx-input").input_value() == "Audi"
    p.close()


def shell(width):
    for i in range(len(paths)):
        go(i, width, width > 760)
        pick(".sx-title").wait_for()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
            paths[i],
            width,
        )
        snap(f"main-{width}-{i}")
        for slug in ("menu", "title", "more", "filter"):
            control = ".sx-" + slug
            if not pick(control).is_visible():
                continue
            click(control)
            pick("dialog.sx-overlay").wait_for()
            if slug == "menu":
                assert p.locator(".sx-entry").count() == 17
                pick(".sx-find").fill("套车效果")
                assert p.locator(".sx-entry:visible").count() == 1
                assert "定制&通用版型" in p.locator(".sx-entry:visible").inner_text()
            if width < 760 and slug == "menu":
                p.go_back()
            else:
                p.keyboard.press("Escape")
            pick("dialog.sx-overlay").wait_for(state="hidden")
            p.wait_for_timeout(85)
        if width <= 760:
            click(".sx-tab:nth-child(2)")
            assert p.locator(".sx-entry").count() == 6
            click(".sx-close")
        p.close()


try:
    for i in range(len(paths)):
        flow(i)
        p.close()
    labels()
    p.close()
    listing()
    p.close()
    touch_checks()
    keyword_checks()
    desktop_edit()
    photo_gestures()
    if "--full" in sys.argv:
        for width in (390, 1280):
            shell(width)
    assert not errors, errors
    print("Workspace checks passed")
finally:
    b.close()
    pw.stop()
