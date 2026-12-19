"""Chromium checks on the staged A2 site and its real published sales interface."""
import re
from pathlib import Path
from collections import Counter
from datetime import date, timedelta
from playwright.sync_api import sync_playwright, expect


def check_chart_contrast(page, mobile=False):
    def luminance(rgb):
        channels=[int(n)/255 for n in re.findall(r"\d+",rgb)]
        assert len(channels)==3, rgb
        return sum(weight*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)
                   for v,weight in zip(channels,(.2126,.7152,.0722)))

    original=page.locator("html").get_attribute("data-car-theme")
    results={}
    palettes={}
    for theme in ("blue","green","paper","iris","night"):
        page.evaluate("t=>document.documentElement.dataset.carTheme=t",theme)
        pairs=page.evaluate("""mobile=>{
            const chart=document.querySelector('#overviewCharts figure');
            const rows=[...chart.querySelectorAll('.pie-legend>ul>li')];
            const bg=getComputedStyle(chart).backgroundColor;
            const swatches=rows.map(r=>getComputedStyle(r.querySelector('i')).backgroundColor);
            const gradient=getComputedStyle(chart.querySelector('.pie-disc')).backgroundImage;
            const familyPairs=mobile?[...document.querySelectorAll('.card-family')].map(el=>[
                getComputedStyle(el).color,getComputedStyle(el).backgroundColor
            ]):[...document.querySelectorAll('.seg b')].map(el=>[
                getComputedStyle(el).color,getComputedStyle(el.parentNode).backgroundColor
            ]);
            return {swatches,gradient,marks:swatches.map(c=>[c,bg]),
                text:[[getComputedStyle(rows[0]).color,bg],[getComputedStyle(rows[0].querySelector('small')).color,bg],...familyPairs]};
        }""",mobile)
        palettes[theme]=pairs["swatches"]
        assert len(set(palettes[theme]))==7
        assert all(color in pairs["gradient"] for color in palettes[theme])
        results[theme]={}
        for kind,threshold in (("marks",3),("text",4.5)):
            ratios=[]
            for foreground,background in pairs[kind]:
                a,b=sorted([luminance(foreground),luminance(background)])
                ratios.append((b+.05)/(a+.05))
            minimum=min(ratios)
            assert minimum>=threshold,(theme,kind,minimum)
            results[theme][kind]=round(minimum,2)
    assert all(a!=b for a,b in zip(palettes["blue"],palettes["night"]))
    page.evaluate("t=>document.documentElement.dataset.carTheme=t",original)
    return results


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
        chart_totals=page.locator("#overviewCharts h3 small")
        assert chart_totals.all_text_contents()==[f"{sum(totals.values())-totals['待匹配']} 件"]*4
        def verify_beds(selector,records):
            expected=Counter()
            for r in records:
                label="–".join(format(float(n),"g") for n in r["bed"].split("/"))+" ft" if r["bed"] else "未登记"
                expected[label]+=r["units"]
            def bounds(label):
                values=[float(n) for n in re.findall(r"\d+(?:\.\d+)?",label)]
                return (min(values),max(values)) if values else (float("inf"),float("inf"))
            rows=page.locator(selector+" .bed-bars li")
            actual=rows.evaluate_all("els=>els.map(el=>[el.firstElementChild.textContent,parseInt(el.lastElementChild.textContent)])")
            assert actual==[[k,expected[k]] for k in sorted(expected,key=bounds) if expected[k]>0]
            assert page.locator(selector+" .bed-bars").evaluate("e=>e.clientHeight<=120")
        verify_beds("#overviewCharts",[r for r in data["sales"] if r["category"]=="皮卡" and r["model"]!="待匹配"])
        desktop_contrast=check_chart_contrast(page)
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
        assert chart_totals.all_text_contents()==[f"{totals['Ford Ranger']} 件"]*4
        row.focus()
        row.press("Enter")
        expect(page.locator("#drawer")).to_be_visible()
        expect(page.locator(".detail-charts figure")).to_have_count(2)
        expect(page.locator(".detail-charts .pie-disc")).to_have_count(1)
        def verify_daily(records):
            daily=Counter()
            for r in records:
                daily[r["day"]]+=r["units"]
            if not daily:
                expect(page.locator("#dailyTrend")).to_contain_text("暂无可计入销量")
                return
            first=date.fromisoformat(page.locator("#start").input_value())
            last=date.fromisoformat(page.locator("#end").input_value())
            readings=page.locator("#dailyCursor").evaluate("""el=>Array.from({length:Number(el.max)+1},(_,i)=>{
                el.value=i;el.dispatchEvent(new Event('input'));return el.getAttribute('aria-valuetext');
            })""")
            days=[str(first+timedelta(days=i)) for i in range((last-first).days+1)]
            assert readings==[f"{day} · {daily[day]} 件" for day in days]
            expect(page.locator(".trend-total")).to_contain_text(f"{sum(daily.values())} 件")
        ranger=[r for r in data["sales"] if r["model"]=="Ford Ranger"]
        verify_daily(ranger)
        def verify_toggles(records):
            chart=page.locator("#dailyTrend")
            buttons=chart.locator(".trend-keys:not(.bed-type-keys) .trend-key")
            visible=chart.locator('.spec-line[visibility="visible"]')
            total_line=chart.locator(".total-line")
            baseline=total_line.get_attribute("points")
            day=page.locator("#dailyCursor").input_value()
            by_spec=Counter()
            for r in records:
                bed="–".join(format(float(b),"g") for b in r["bed"].split("/"))+" ft"
                by_spec[" · ".join(filter(None,[r["cab"],r["bedType"],bed]))]+=r["units"]
            assert {b.get_attribute("aria-label"):int(b.locator("small").inner_text().split()[0])
                    for b in buttons.all()}==by_spec
            expect(chart.locator("figcaption strong")).to_have_text("销量趋势")
            assert chart.locator(".trend-plot").bounding_box()["height"]>=126
            columns=chart.locator(".cab-columns fieldset")
            if len(by_spec)>=5:
                assert set(columns.locator("legend").all_text_contents())=={r["cab"] for r in records}
                for col in columns.all():
                    prefix=col.locator("legend").inner_text()+" · "
                    assert all(b.get_attribute("aria-label")==prefix+b.locator("span").inner_text() for b in col.locator("button").all())
            else:
                expect(columns).to_have_count(0)
            chart.get_by_role("button",name="只看总计").click()
            expect(visible).to_have_count(0)
            bed_labels={"LB":"Long Bed","SB":"Short Bed"}
            bed_totals=Counter()
            for r in records:
                bed_totals[bed_labels.get(r["bedType"],"未标明箱型")]+=r["units"]
            bed_buttons=chart.locator(".bed-type-keys button")
            assert {b.get_attribute("aria-label"):int(b.locator("small").inner_text().split()[0])
                    for b in bed_buttons.all()}==bed_totals
            bed_lines=chart.locator('.bed-type-line[visibility="visible"]')
            bed_buttons.first.click()
            expect(bed_lines).to_have_count(1)
            expect(visible).to_have_count(0)
            buttons.first.click()
            expect(visible).to_have_count(1)
            expect(buttons.first).to_have_attribute("aria-pressed","true")
            buttons.nth(1).press("Enter")
            expect(visible).to_have_count(2)
            assert {el.get_attribute("data-series") for el in visible.all()}=={
                buttons.first.get_attribute("data-series"),buttons.nth(1).get_attribute("data-series")}
            buttons.first.click()
            expect(visible).to_have_count(1)
            expect(buttons.first).to_have_attribute("aria-pressed","false")
            chart.get_by_role("button",name="全部显示").click()
            expect(visible).to_have_count(len(by_spec))
            expect(bed_lines).to_have_count(len(bed_totals))
            # Each day must reconcile to the immutable total even for multi-Cab records.
            cursor=page.locator("#dailyCursor")
            first=date.fromisoformat(page.locator("#start").input_value())
            for i in range(int(cursor.get_attribute("max"))+1):
                cursor.evaluate("(el,i)=>{el.value=i;el.dispatchEvent(new Event('input'))}",i)
                current=str(first+timedelta(days=i))
                values=chart.locator(".trend-day-values").inner_text().split(" ｜ ")
                actual={k:int(v.split()[0]) for k,v in (item.rsplit("：",1) for item in values)}
                assert sum(actual.values())==sum(r["units"] for r in records if r["day"]==current)
                bed_parts=chart.locator(".bed-day-values").inner_text().split(" ｜ ")
                bed_actual={k:int(v.split()[0]) for k,v in (part.rsplit("：",1) for part in bed_parts)}
                assert bed_actual=={k:sum(r["units"] for r in records if r["day"]==current and
                    bed_labels.get(r["bedType"],"未标明箱型")==k) for k in bed_totals}
                assert sum(bed_actual.values())==sum(actual.values())
                for key in by_spec:
                    expected=sum(r["units"] for r in records if r["day"]==current and key==" · ".join(
                        filter(None,[r["cab"],r["bedType"],"–".join(format(float(b),"g") for b in r["bed"].split("/"))+" ft"])))
                    assert actual[key]==expected
            cursor.evaluate("(el,i)=>{el.value=i;el.dispatchEvent(new Event('input'))}",day)
            chart.get_by_role("button",name="只看总计").click()
            expect(visible).to_have_count(0)
            expect(bed_lines).to_have_count(0)
            expect(total_line).to_be_visible()
            assert total_line.get_attribute("points")==baseline
        verify_toggles(ranger)
        verify_beds(".detail-charts",[r for r in data["sales"] if r["model"]=="Ford Ranger"])
        expect(page.get_by_text("销售原行",exact=True)).to_have_count(0)
        page.locator("#detailSpec").select_option(label="Regular · 6 ft")
        expected_direct=sum(r["units"] for r in data["sales"] if r["model"]=="Ford Ranger" and r["cab"]=="Regular" and float(r["bed"].split("/")[0])==6 and "/" not in r["bed"])
        assert page.locator(".detail-charts h3 small").all_text_contents()==[f"{expected_direct} 件"]*2
        verify_daily(ranger)
        reference = sum(r["units"] for r in data["sales"] if r["model"]=="Ford Ranger" and
                        "Regular" in r["cab"].split("/") and "/" in r["cab"] and r["bed"]=="6.0")
        expect(page.locator(".metrics b").nth(1)).to_have_text(f"{reference} 件")
        page.locator("#detailTitle").click()
        expect(page.locator("#drawer")).to_be_visible()
        page.keyboard.press("Escape")
        expect(row).to_be_focused()
        day=ranger[0]["day"]
        page.locator("#start").fill(day)
        page.locator("#end").fill(day)
        row.press("Enter")
        verify_daily([r for r in ranger if r["day"]==day])
        page.keyboard.press("Escape")
        page.locator("#reset").click()
        page.locator("#scope [value=sold]").click()
        page.locator("#search").fill("Ford Ranger")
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
        mobile_contrast=check_chart_contrast(page,mobile=True)
        toggle=page.locator("#toggleOptions")
        expect(page.locator("#salesOptions")).to_be_hidden()
        strip=page.locator("#overviewCharts")
        assert strip.evaluate("e=>e.scrollWidth>e.clientWidth")
        strip.evaluate("e=>e.scrollLeft=e.scrollWidth")
        page.wait_for_function("document.querySelector('#overviewCharts').scrollLeft>0")
        strip.evaluate("e=>e.scrollLeft=0")
        toggle.click()
        expect(page.locator("#salesOptions")).to_be_visible()
        toggle.click()
        expect(page.locator("#salesOptions")).to_be_hidden()
        toggle.click()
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
        toggle.click()
        page.screenshot(path=dest/"手机销量排行.png")

        cards.first.press("Enter")
        expect(page.locator("#drawer")).to_be_visible()
        page.locator("#detailTitle").click()
        box=page.locator("#drawer").bounding_box()
        assert abs(box["y"]+box["height"]-844)<2
        page.screenshot(path=dest/"手机销量底部明细.png",animations="disabled")
        mobile_model=page.locator("#detailTitle").inner_text()
        verify_toggles([r for r in data["sales"] if r["model"]==mobile_model])
        page.mouse.click(4,8)
        expect(cards.first).to_be_focused()
        touch=page.context.new_cdp_session(page)
        def swipe(target,dy):
            box=target.bounding_box()
            x=box["x"]+box["width"]/2
            y=box["y"]+box["height"]/2
            touch.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
            for step in range(1,7):
                touch.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x,"y":y+dy*step/6}]})
            touch.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
        sheet=page.locator("#drawer")
        cards.first.click()
        expect(sheet.get_by_role("button",name="关闭明细")).to_have_count(0)
        grip=sheet.locator(".sheet-grip")
        swipe(grip,30)
        page.wait_for_function("!document.querySelector('#drawer').getAnimations().length")
        expect(sheet).to_be_visible()
        swipe(page.locator("#detailTitle"),-85)
        page.wait_for_function("document.querySelector('#drawer').scrollTop>5")
        expect(sheet).to_be_visible()
        swipe(grip,130)
        expect(sheet).to_be_hidden()
        expect(cards.first).to_be_focused()
        toggle.click()
        page.locator("#openFilters").click()
        page.locator('#bed input[value="8"]').check()
        swipe(page.locator("#filterSheet .sheet-grip"),130)
        expect(page.locator("#filterSheet")).to_be_hidden()
        expect(page.locator("#openFilters")).to_be_focused()
        expect(page.locator("#status")).to_have_text(counts)
        page.locator("#openFilters").click()
        expect(page.locator('#bed input[value="8"]')).not_to_be_checked()
        page.keyboard.press("Escape")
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
                    desktop="1536x864",mobile="390x844",contrast={"desktop":desktop_contrast,"mobile":mobile_contrast},csv=True,keyboard=True,backdrop=True,hover=True,trend_combo_toggles=["individual","multiple","all","total_only","daily_reconciliation"])

