"""Run the same user actions in isolated browser contexts against the two local releases."""

import json, re, sys
from urllib.parse import quote, urlsplit, unquote
from playwright.sync_api import sync_playwright, expect
from settings import REPO
from matrix import OUT, GEOM, routes
import os

stage = sys.argv[1]
wanted = sys.argv[2:] or ["*"]
width, height = map(int, os.getenv("ECS_TEST_VIEW", "1440x900").split("x"))
base = "http://127.0.0.1:" + ("9182" if stage == "before" else "9183")
out = (
    OUT
    / stage
    / ("states" if (width, height) == (1440, 900) else f"states-{width}x{height}")
)
out.mkdir(exist_ok=True, parents=True)


def go(path):
    p.goto(base + quote(path, safe="/#?=&"), wait_until="domcontentloaded")
    p.wait_for_function(
        "document.querySelector('#ecs-switcher')?.shadowRoot", timeout=15000
    )


def click(s):
    p.locator(s).first.click()


def shot(key):
    p.evaluate("document.fonts.ready")
    p.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    p.screenshot(path=out / (key + ".png"), animations="disabled", caret="hide")
    g = p.evaluate(GEOM)
    states.append(
        {
            "state": key,
            "title": g["title"],
            "route": unquote(urlsplit(p.url).path),
            "hash": urlsplit(p.url).fragment,
            "viewport": g["width"],
            "scroll": g["scroll"],
            "dialog": p.locator("dialog[open]").count(),
            "heading": g["heading"],
            "navHits": g["navHits"],
            "overlaps": g["overlaps"],
        }
    )
    assert g["scroll"] <= g["width"] + 1, (
        f"Page overflow in {key}: {g['scroll']} > {g['width']}"
    )


def select(s, i):
    p.locator(s).select_option(index=i)


def download(action):
    with p.expect_download() as received:
        action()
    file = received.value.path()
    assert file.stat().st_size
    return received.value.suggested_filename


def home():
    go("/")
    p.get_by_role("button", name="切换站点").click()
    expect(p.get_by_role("navigation", name="跨站导航").locator("a")).to_have_count(12)
    shot("home-menu")
    p.keyboard.press("Escape")


def boards():
    import pymupdf as fitz

    root = REPO.parent / "Car Cover Cloth Simulation"
    sys.path[:0] = [str(root / "web"), str(root)]
    from app import app

    client = app.test_client()

    def call(r):
        res = client.post(
            "/" + r.request.url.split("/")[-1],
            data=r.request.post_data_buffer,
            content_type=r.request.headers["content-type"],
        )
        r.fulfill(
            status=res.status_code,
            body=res.data,
            headers={
                k: v
                for k, v in res.headers
                if k in ("Content-Type", "Content-Disposition")
            },
        )

    p.route("**/ai-artboards/preview", call)
    p.route("**/ai-artboards/export", call)
    go("/ai-artboards/")
    doc = fitz.open()
    for i in range(2):
        doc.new_page().insert_text((40, 40), "Demo " + str(i))
    p.locator("#upload").set_input_files(
        dict(name="sample.pdf", mimeType="application/pdf", buffer=doc.tobytes())
    )
    doc.close()
    expect(p.locator("#boards article")).to_have_count(2)
    click("#all")
    expect(p.locator("#boards :checked")).to_have_count(2)
    select("#format", 2)
    expect(p.locator("#pltWidth")).to_be_visible()
    shot("artboards-selected")
    select("#format", 0)
    p.evaluate("window.showSaveFilePicker=undefined")
    download(lambda: click("#download"))
    p.locator("#upload").set_input_files(
        dict(name="invalid.pdf", mimeType="application/pdf", buffer=b"bad pdf")
    )
    expect(p.locator("#details")).to_contain_text("无法读取")


def sew():
    go("/ai-artboards/sewing/")
    select("#front", 1)
    p.locator("#scale").fill("8")
    p.locator("#files").set_input_files(
        dict(
            name="test.svg",
            mimeType="image/svg+xml",
            buffer=b'<svg xmlns="http://www.w3.org/2000/svg"/>',
        )
    )
    expect(p.locator("#export")).to_be_enabled()
    # Invalid source makes the local service return the same validation error shape.
    p.route(
        "**/sewing/export",
        lambda r: r.fulfill(status=400, json={"error": "缺少三片式版型"}),
    )
    p.evaluate("window.showSaveFilePicker=undefined")
    click("#export")
    expect(p.locator("#status")).to_contain_text("缺少三片式版型")
    shot("sewing-error")
    root = REPO.parent / "Car Cover Cloth Simulation"
    sys.path[:0] = [str(root / "web"), str(root)]
    from sewing import app

    client = app.test_client()

    def convert(r):
        response = client.post(
            "/export",
            data=r.request.post_data_buffer,
            content_type=r.request.headers["content-type"],
        )
        r.fulfill(
            status=response.status_code,
            body=response.data,
            headers={
                k: v
                for k, v in response.headers
                if k in ("Content-Type", "Content-Disposition")
            },
        )

    p.route("**/sewing/export", convert)
    sample = root / "SVG/示例/Dodge Challenger 495-125 (+12).svg"
    p.locator("#files").set_input_files(
        dict(name="pattern.svg", mimeType="image/svg+xml", buffer=sample.read_bytes())
    )
    name = download(lambda: click("#export"))
    assert name.endswith((".svg", ".zip"))


def gallery():
    go("/ru-delivery/gallery?category=美国&images=effect")
    p.locator("#model-search").fill("Toyota Camry")
    click(".model-row")
    expect(p.locator(".card")).to_have_count(9)
    shot("ru-camry-generations")
    click(".cover")
    expect(p.locator("#lightbox")).to_be_visible()
    p.keyboard.press("Escape")
    t = p.locator(".record-link").first
    t.focus()
    t.press("Enter")
    expect(p.locator("#inspector")).to_be_visible()
    shot("ru-record")
    p.keyboard.press("Escape")
    expect(t).to_be_focused()
    click('[data-category="俄罗斯"]')
    p.locator("#model-search").fill("Granta")
    click(".model-row")
    expect(p.locator(".card")).to_have_count(2)
    shot("ru-granta-generations")
    t = p.locator(".record-link").first
    t.press("Enter")
    box = p.locator("#inspector").bounding_box()
    p.mouse.click(max(1, box["x"] - 8), 100)
    expect(p.locator("#inspector")).not_to_be_visible()
    expect(t).to_be_focused()
    click("#reset")
    click('[data-category="老车"]')
    select("#list-field", 1)
    expect(p.locator("#gallery-title")).not_to_be_empty()
    shot("ru-list")
    click("#reset")
    expect(p.locator("#model-search")).to_have_value("")


def logos():
    go("/car-logos/")
    p.locator("#search").fill("audi")
    expect(p.locator(".brand-row:visible").first).to_contain_text(
        re.compile("Audi", re.I)
    )
    link = p.locator(".brand-row:visible a").first
    assert link.get_attribute("target") == "_blank"
    with p.expect_popup() as opened:
        link.click()
    opened.value.wait_for_load_state()
    assert "/images/" in opened.value.url
    opened.value.close()
    p.locator("#search").fill("no-such-test-brand")
    expect(p.locator(".brand-row:visible")).to_have_count(0)
    shot("logo-empty")


def store():
    go("/brand-store/")
    click('main a[href="#/sedan"]')
    expect(p.locator("main h1")).to_have_text(re.compile("sedan", re.I))
    shot("store-category")
    click('main a[href^="#/sedan/"]')
    expect(p.locator("main h1")).to_contain_text("Toyota")
    shot("store-brand")
    click("main .model-grid a")
    expect(p.locator("main h1")).to_contain_text("Camry")
    shot("store-model")
    expect(p.locator("main")).to_contain_text("Fitment Options")
    p.locator("#store-query").fill("ford")
    expect(p.locator("body")).to_contain_text(re.compile("Ford", re.I))


def asins():
    go("/car-cover-asins/")
    p.locator("#find").fill("Toyota Camry")
    click("aside nav button:visible")
    expect(p.locator("main h2")).to_contain_text("Camry")
    download(lambda: click("#currentExport"))
    row = p.locator("main tbody tr[tabindex], main tbody tr").first
    row.click()
    expect(p.locator("dialog[open]")).to_be_visible()
    shot("asins-detail")
    p.keyboard.press("Escape")
    p.locator("#find").fill("")
    p.locator("#batch").select_option("3")
    select("#vehicle", 1)
    expect(p.locator("#includeWords")).to_be_visible()
    shot("asins-batch3")
    p.locator("#batch").select_option("4")
    select("#fourthKind", 1)
    shot("asins-batch4")


def ads():
    go("/keyword-analysis/")
    p.locator("header select[data-control=theme]").select_option(index=1)
    assert p.locator("html").get_attribute("data-theme") == "light"
    click("[data-act=pick]")
    expect(p.locator("dialog[open]")).to_be_visible()
    shot("ads-detail")
    p.keyboard.press("Escape")


def listing():
    go("/listing-checker/")
    click("#new-batch")
    select("#mode", 1)
    expect(p.locator("#targets")).to_be_visible()
    shot("listing-import")
    click("#cancel-upload")
    click("#batch-trash")
    expect(p.locator("#batch-trash")).to_have_attribute("aria-pressed", "true")
    click("#batch-trash")
    click("#edit-model")
    expect(p.locator("#model-base")).to_have_attribute("readonly", "")
    shot("listing-model")
    p.keyboard.press("Escape")
    click("#edit-vocabulary")
    expect(p.locator("dialog[open]")).to_be_visible()
    shot("listing-vocabulary")
    p.keyboard.press("Escape")
    name = "TEST-MSKU-VERY-LONG-" + ("1234567890" * 4)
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
            {"id": i, "path": f"示例/{i}.jpg", "sku": name + str(i), "status": "clean"}
            for i in range(72)
        ],
    }
    p.route("**/api/jobs", lambda r: r.fulfill(json=[job]))
    p.route("**/api/jobs/fixture", lambda r: r.fulfill(json=job))
    go("/listing-checker/")
    expect(p.locator("#rows tr")).to_have_count(35)
    click("#next")
    expect(p.locator("#page-info")).to_contain_text("36")
    p.locator("#search").fill(name + "48")
    row = p.locator('#rows tr[data-id="48"]')
    row.focus()
    row.press("Enter")
    expect(p.locator("#detail")).to_be_visible()
    shot("listing-long-sku")
    p.keyboard.press("Escape")
    expect(row).to_be_focused()
    p.locator("#search").fill("no-such-row")
    expect(p.locator("#rows")).to_contain_text("没有符合条件")


def labels():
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
    go("/fba-labels/")
    expect(p.locator("body")).to_contain_text("example.pdf")
    if p.locator("[data-view=mapping]").is_disabled():
        p.get_by_role("button", name="选择文件", exact=True).first.click()
    click("[data-view=mapping]")
    expect(p.locator("#mapping-summary")).to_be_visible()
    shot("labels-mapping")
    click("[data-view=result]")
    expect(p.locator("#generate")).to_be_visible()
    shot("labels-result")
    result = {
        "source": "example.pdf",
        "total": 1,
        "success": 0,
        "rows": [
            {
                "PAGE": 1,
                "FNSKU": "X000000001",
                "SKU": "TEST",
                "STATUS": "MAPPING_NOT_FOUND",
            }
        ],
        "downloads": {
            "reports/manifest.csv": "fixture.csv",
            "reports/errors.csv": "fixture-errors.csv",
        },
    }
    p.route("**/fba-labels/api/batches", lambda r: r.fulfill(json=result))
    click("#generate")
    expect(p.locator("#result-summary")).to_contain_text("失败 1 页")
    click("#failed-filter")
    shot("labels-generated")
    click("[data-view=history]")
    shot("labels-history")


def match():
    go("/car/size-match.html")
    p.locator(".search-summary[data-status=ready]").wait_for()
    p.locator(".global-search-input").fill("Toyota Camry")
    p.locator("tr.vehicle-detail-row").filter(has_text="Camry").first.wait_for()
    p.keyboard.press("Escape")
    click("tr.vehicle-detail-row [data-model-cell]")
    expect(p.locator("dialog[open]")).to_be_visible()
    shot("car-match-detail")
    p.keyboard.press("Escape")
    click("[data-table-mode=full]")
    p.locator(".search-summary[data-view-mode=full][data-status=ready]").wait_for()
    click("th[data-col-key=MAKE] .th-filter-button")
    shot("car-column-filter")
    p.keyboard.press("Escape")


def chart():
    go("/car/size-chart.html")
    sel = p.locator(".size-chart-filters select").first
    sel.select_option(index=1)
    expect(p.locator(".size-chart-jumps a").first).to_be_visible()
    click(".size-chart-jumps a")
    shot("car-chart-region")
    sheet = next(
        path for k, path in routes() if "/data/source/html/" in path and "001" in path
    )
    go(sheet)
    p.get_by_role("button", name="适宽", exact=True).click()
    p.get_by_role("button", name="原尺寸", exact=True).click()
    assert p.locator(".standalone-chart-scroll").evaluate(
        "e=>e.scrollWidth>=e.clientWidth"
    )
    shot("car-sheet-original")


def batch():
    go("/car/size-match.html")
    click("[data-batch-fitment]")
    click(".bf-file-options summary")
    download(lambda: click("[data-action=template]"))
    p.locator("[data-upload]").set_input_files(
        dict(
            name="fixture.csv",
            mimeType="text/csv",
            buffer="车厂,车型,结构,年份,尺码\n丰田,Camry,Sedan,2017,3XL".encode("utf8"),
        )
    )
    expect(p.locator("[data-preview]")).to_contain_text("Camry")
    click("[data-action=begin]")
    expect(p.locator(".bf-content")).to_contain_text("Camry")
    shot("car-batch-review")


def ref():
    for key in ["size-ref", "store-groups"]:
        go("/car/" + key + ".html")
        p.locator(".ref-filters input").fill("S")
        click(".ref-card-action, .ref-rule button")
        expect(p.locator("dialog[open]")).to_be_visible()
        shot("car-" + key + "-detail")
        p.keyboard.press("Escape")


def pattern():
    go("/car/custom-analysis.html")
    click("#pattern-gallery-toggle")
    shot("car-pattern-gallery")
    click("#pattern-gallery-close")
    click("#pattern-enlarge")
    expect(p.locator("#pattern-dialog")).to_be_visible()
    shot("car-pattern-drawing")
    p.keyboard.press("Escape")
    download(lambda: click("#pattern-export"))


def eu():
    go("/car/eu-generations.html")
    p.locator("#query").fill("Alfa Romeo")
    click("button.toggle")
    shot("car-eu-generations")


def family():
    go("/car/us-a6-family.html")
    summary = p.locator("details summary").first
    summary.click()
    expect(p.locator("details[open]").first).to_be_visible()
    shot("car-family-source")


def keywords():
    go("/keyword-inspector/")
    tree = p.locator("#tree")
    links = tree.locator("a")
    assert links.count() >= 3
    links.nth(1).click()
    expect(p.locator("#report")).to_have_attribute("src", re.compile("classification"))
    click("#toggle-nav")
    click("#toggle-rail")
    click("#focus")
    shot("keyword-workspace-focus")


def reports():
    for key, path in routes():
        if not path.startswith("/keyword-inspector/") or path == "/keyword-inspector/":
            continue
        go(path)
        field = p.locator(
            "input[type=search]:visible, #query:visible,#keyword-query:visible"
        ).first
        if field.count():
            field.fill("car cover")
        if (
            p.locator("#export-filtered").count()
            and "classification-phase2" not in path
        ):
            download(lambda: click("#export-filtered"))
        if "classification-phase2" in path:
            detail = p.locator("button.detail-link").first
            detail.press("Enter")
            expect(p.locator("#detail-drawer")).to_be_visible()
            shot("classification-detail")
            p.keyboard.press("Escape")
            expect(detail).to_be_focused()
            click("#export-filtered")
            expect(p.locator("#export-dialog")).to_be_visible()
            shot("classification-export")
            p.keyboard.press("Escape")
        if p.locator("details summary").count():
            click("details summary")
        if p.locator("main table").count():
            assert p.locator("main table").first.locator("tr").count() > 0
        shot("report-" + key.split("_")[-1])


def analysis():
    for kind in ["dashboard", "compare"]:
        go("/car/model-" + kind + ".html")
        p.wait_for_url("**/size-match.html?analysis=*")
        fr = p.locator('iframe[src*="model-"]').first
        fr.wait_for(state="attached")
        shot("car-analysis-" + kind)
        p.keyboard.press("Escape")


def feedback():
    paused = []
    p.route("**/ru-delivery/tasks", lambda request: paused.append(request))
    go("/ru-delivery/gallery")
    expect(p.locator("#summary")).to_contain_text("正在读取")
    shot("ru-loading")
    p.wait_for_function('document.readyState==="complete"')
    assert paused
    paused[0].fulfill(status=503, body="fixture unavailable")
    expect(p.locator("#summary")).to_have_text("数据加载失败")
    shot("ru-load-error")


def compare_ads():
    go("/keyword-analysis/")
    terms = p.locator("input[data-control=compare-term]")
    terms.nth(0).check()
    terms.nth(1).check()
    click("[data-act=compare-open]")
    expect(p.locator("[data-act=compare-back]")).to_be_visible()
    shot("ads-comparison")
    click("[data-act=compare-back]")
    p.locator("[data-act=view]").filter(has_text="列表").first.click()
    expect(p.locator("[data-control=query]").last).to_be_visible()
    shot("ads-list")


def pattern_report():
    go("/car/custom-analysis.html")
    click('.modes a[href="#reports"]')
    expect(p.locator("#reports")).to_be_visible()
    shot("car-custom-reports")


checks = dict(
    home=home,
    boards=boards,
    sewing=sew,
    gallery=gallery,
    logos=logos,
    store=store,
    asins=asins,
    ads=ads,
    listing=listing,
    labels=labels,
    match=match,
    chart=chart,
    ref=ref,
    pattern=pattern,
    eu=eu,
    family=family,
    keywords=keywords,
    reports=reports,
    analysis=analysis,
)
checks["batch"] = batch
failures = []
checks.update(feedback=feedback, compare_ads=compare_ads, pattern_report=pattern_report)
with sync_playwright() as pw, pw.chromium.launch() as browser:
    for key, case in checks.items():
        if "*" not in wanted and key not in wanted:
            continue
        states = []
        errors = []
        result = {}
        with browser.new_context(
            viewport={"width": width, "height": height},
            reduced_motion="reduce",
            locale="zh-CN",
            timezone_id="Asia/Shanghai",
        ) as ctx:
            ctx.route(
                "**/*",
                lambda r: (
                    r.continue_()
                    if urlsplit(r.request.url).hostname in ("127.0.0.1", None)
                    else r.abort()
                ),
            )
            p = ctx.new_page()
            p.set_default_timeout(4200)
            p.on("pageerror", lambda e: errors.append(str(e)[:350]))
            try:
                case()
                result["pass"] = not errors
            except Exception as e:
                result.update({"pass": False, "failure": str(e)[:490]})
                print(key, result["failure"][:150], flush=True)
            if not result["pass"]:
                failures.append(key)
            result.update(states=states, errors=errors)
            (out / (key + ".json")).write_text(
                json.dumps(result, ensure_ascii=False, indent=1), "utf8"
            )
    print(stage, "flows finished")


if failures:
    raise SystemExit("Failed cases: " + ", ".join(failures))
