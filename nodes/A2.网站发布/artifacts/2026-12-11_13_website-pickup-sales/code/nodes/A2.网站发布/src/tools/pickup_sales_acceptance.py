"""Chromium checks on the staged A2 site and its real published sales interface."""
from pathlib import Path
from collections import Counter
from playwright.sync_api import sync_playwright, expect


def verify_sales(url, evidence):
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        page = browser.new_page(viewport={"width":1536,"height":864}, locale="zh-CN")
        errors = []
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(url+"size-match.html")
        page.locator(".ci-pages").click()
        expect(page.locator(".ci-pop a[href$='size-chart.html']")).to_have_count(0)
        expect(page.locator(".ci-pop a[href$='size-charts.html']")).to_have_count(1)
        expect(page.locator(".ci-pop a[href$='pickup-sales.html']")).to_have_text("销量 BI")
        page.locator(".ci-pop a[href$='pickup-sales.html']").click()
        expect(page).to_have_url(url+"pickup-sales.html")
        ranks = page.locator("#ranking tr[data-index]")
        expect(ranks.first).to_be_visible()
        data = page.request.get(url+"data/generated/pickup-sales.json").json()
        totals = Counter()
        for r in data["sales"]:
            if r["category"]=="皮卡":
                totals[r["model"]] += r["units"]
        for category in ["普通车","经典车","其他"]:
            page.locator(f'#categories button[value="{category}"]').click()
            expect(page.locator("#family")).to_be_hidden()
            active = {r["model"] for r in data["catalog"]+data["listings"] if r["category"]==category}
            assert active <= set(page.evaluate("groups.map(g=>g.model)"))
            expect(ranks.first).to_be_visible()
            ranks.first.press("Enter")
            expect(page.locator("#drawer")).to_contain_text("车型库规格")
            page.keyboard.press("Escape")
            page.locator("#scope [value=sold]").click()
            if not any(r["category"]==category for r in data["sales"]):
                expect(page.locator("#status")).to_contain_text("尚无该类销售明细")
                expect(ranks).to_have_count(0)
            page.locator("#scope [value=all]").click()
        page.locator('#categories button[value="皮卡"]').click()
        counts = page.locator("#status").inner_text()
        keys = page.locator("#legend button")
        initial_rows = ranks.all_text_contents()
        for key in (keys.first, keys.nth(1)):
            key.press("Enter")
            expect(key).to_have_attribute("aria-pressed","true")
            family = key.get_attribute("value")
            segments = page.locator("#ranking .seg")
            assert segments.evaluate_all(
                "(els,f)=>els.every(el=>el.classList.contains('highlighted')===(el.dataset.family===f))",family)
            assert 0 < page.locator(".seg.highlighted").count() < segments.count()
        keys.nth(1).click()
        expect(page.locator(".seg.highlighted")).to_have_count(0)
        assert ranks.all_text_contents()==initial_rows and page.locator("#status").inner_text()==counts
        headers = page.locator("#salesTable th")
        def widths():
            return headers.evaluate_all("ths=>ths.map(th=>th.getBoundingClientRect().width)")
        initial = widths()
        assert initial[3]==max(initial)
        grip = headers.nth(1).get_by_role("separator")
        box = grip.bounding_box()
        x,y = box["x"]+box["width"]/2,box["y"]+box["height"]/2
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+70,y,steps=5)
        page.mouse.up()
        enlarged = widths()
        assert enlarged[1]>initial[1]+65 and enlarged[3]<initial[3]-65
        grip.press("ArrowLeft")
        assert widths()[1]<enlarged[1]-10
        page.get_by_role("button",name="恢复自动列宽").click()
        assert all(abs(a-b)<1 for a,b in zip(widths(),initial))
        assert f"已归属 {sum(totals.values()) - totals['待匹配']} 件" in counts
        assert f"待匹配 {totals['待匹配']} 件" in counts
        page.locator("#scope [value=sold]").click()
        page.locator("#search").fill("Ford Ranger")
        row = ranks.filter(has=page.get_by_text("Ford Ranger",exact=True)).first
        expect(row.locator("td").nth(2)).to_have_text(str(totals["Ford Ranger"]))
        segment = row.locator(".seg").first
        segment.hover()
        expect(page.locator("#tip")).to_be_visible()
        row.focus()
        row.press("Enter")
        expect(page.locator("#drawer")).to_be_visible()
        page.locator("#detailSpec").select_option(label="Regular · 6 ft")
        reference = sum(r["units"] for r in data["sales"] if r["model"]=="Ford Ranger" and
                        "Regular" in r["cab"].split("/") and "/" in r["cab"] and r["bed"]=="6.0")
        expect(page.locator(".metrics b").nth(1)).to_have_text(f"{reference} 件")
        page.locator("#detailTitle").click()
        expect(page.locator("#drawer")).to_be_visible()
        page.keyboard.press("Escape")
        expect(row).to_be_focused()
        page.locator('#cab input[value="Regular"]').check()
        page.locator("h1").click()
        part = row.locator("td").nth(4).inner_text()
        refs = sum(r["units"] for r in data["sales"] if r["model"]=="Ford Ranger" and "Regular" in r["cab"].split("/") and "/" in r["cab"])
        assert part == str(refs)
        page.locator('#cab input[value="SuperCab"]').check()
        page.locator("h1").click()
        expected = sum(r["units"] for r in data["sales"] if r["model"]=="Ford Ranger" and set(r["cab"].split("/")) <= {"Regular","SuperCab"})
        expect(row.locator("td").nth(2)).to_have_text(str(expected))
        for grain in ("Model + Cab","Model + Bed","Model + Cab + Bed"):
            page.locator(f'#grain input[value="{grain}"]').check()
            expect(ranks.first).to_be_visible()
        page.locator('#level input[value="family"]').check()
        expect(ranks.first).to_be_visible()
        page.locator("#reset").click()
        page.locator('#family input[value="单排"]').check()
        page.locator('#box input[value="LB"]').check()
        page.locator("#minFt").fill("7")
        page.locator("#minFt").press("Tab")
        expect(ranks.first).to_be_visible()
        assert all(float(r["bed"].split("/")[0]) >= 7 for r in page.evaluate("groups.flatMap(g=>g.sales)"))
        page.locator("#reset").click()
        visibility = page.locator(".seg b").evaluate_all("els=>els.map(el=>getComputedStyle(el).visibility)")
        assert {"visible","hidden"} == set(visibility)
        page.locator("#search").fill("Silverado 2500")
        expect(ranks.first).to_be_visible()
        page.locator("#reset").click()
        page.locator("#reset").click()
        page.locator("#next").click()
        expect(page.locator("#prev")).to_be_enabled()
        page.locator("#prev").click()
        with page.expect_download():
            page.locator("#download").click()
        page.locator("#start").fill("2099-01-01")
        expect(page.locator("#status")).to_contain_text("起始日期")
        page.locator("#reset").click()
        dest=Path(evidence)/"extra"
        dest.mkdir(exist_ok=True)
        page.screenshot(path=dest/"皮卡销量排行.png")
        keys.first.click()
        page.locator(".seg.highlighted").first.scroll_into_view_if_needed()
        page.screenshot(path=dest/"驾驶室图例高亮.png", animations="disabled")
        keys.first.click()
        ranks.first.click()
        page.screenshot(path=dest/"规格销量侧栏.png")
        page.mouse.click(10,400)
        expect(page.locator("#drawer")).not_to_be_visible()
        for width in (320,390,768):
            page.set_viewport_size({"width":width,"height":844})
            cards=page.locator(".sales-card")
            expect(cards.first).to_be_visible()
            expect(page.locator("#salesTable")).to_be_hidden()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            expect(page.locator("#status")).to_have_text(counts)
        page.set_viewport_size({"width":390,"height":844})
        page.locator("#openFilters").click()
        page.locator('#bed input[value="8"]').check()
        page.keyboard.press("Escape")
        expect(page.locator("#openFilters")).to_be_focused()
        expect(page.locator("#status")).to_have_text(counts)
        page.locator("#openFilters").click()
        expect(page.locator('#bed input[value="8"]')).not_to_be_checked()
        page.locator('#bed input[value="8"]').check()
        page.locator("#applyFilters").click()
        expect(page.locator("#openFilters")).to_contain_text("1")
        page.locator("#openFilters").click()
        page.locator("#reset").click()
        page.locator("#applyFilters").click()
        expect(page.locator("#status")).to_have_text(counts)
        page.screenshot(path=dest/"手机销量排行.png")
        cards.first.press("Enter")
        expect(page.locator("#drawer")).to_be_visible()
        page.locator("#detailTitle").click()
        box=page.locator("#drawer").bounding_box()
        assert abs(box["y"]+box["height"]-844)<2
        page.screenshot(path=dest/"手机销量底部明细.png",animations="disabled")
        page.mouse.click(4,8)
        expect(cards.first).to_be_focused()
        page.locator('#categories button[value="普通车"]').click()
        expect(cards.first).to_be_visible()
        total=page.evaluate("groups.length")
        assert total>50 and cards.count()<total
        page.locator("#cards > div").last.scroll_into_view_if_needed()
        expect(page.locator(f'.sales-card[data-index="{total-1}"]')).to_be_visible()
        page.set_viewport_size({"width":769,"height":844})
        expect(ranks.first).to_be_visible()
        assert not errors, errors
        return dict(rows=len(data["sales"]), units=sum(totals.values()),models=len(totals),
                    grain_modes=4,scope_modes=2,combined_ranger_reference=refs,combined_selection_units=expected,
                    desktop="1536x864",mobile="390x844",csv=True,keyboard=True,backdrop=True,hover=True)

