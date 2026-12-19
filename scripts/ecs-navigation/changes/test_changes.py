import json
import sqlite3
import sys
from pathlib import Path
from threading import Thread

from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError

import pytest
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import server as app

sys.path.insert(0, str(Path(__file__).parents[1] / "checks"))
from serve import H, PreviewServer


@pytest.fixture
def service(tmp_path):
    folder = tmp_path / ("a"*16 + "-" + "1"*12)
    live = folder / "car"
    live.mkdir(parents=True)
    log = dict(previous="b"*16+"-"+"2"*12, published="2026-12-17T05:37:46+00:00", entries=[
        dict(title="尺码配对、车型资料更新", category="版本摘要", body="更新 19 个数据文件"),
        *[dict(title=f"US · 尺码 M → L（{i} 条）", category="尺寸匹配",
               body=f"Toyota Camry {i}｜自动尺码 M → L") for i in range(1, 8)]])
    (folder / "changes.json").write_text(json.dumps(log))
    db = tmp_path / "test.db"
    with sqlite3.connect(db) as conn:
        app.initialize(conn)
    with patch.object(app,"LIVE",live), patch.object(app,"DB",db), patch.object(app,"identity",lambda auth: auth):
        http = app.ThreadingHTTPServer(("127.0.0.1",0), app.Handler)
        Thread(target=http.serve_forever, daemon=True).start()
        preview = PreviewServer(("127.0.0.1",0), H)
        preview.candidate = True
        Thread(target=preview.serve_forever, daemon=True).start()
        try:
            yield "http://127.0.0.1:" + str(http.server_port), "http://127.0.0.1:" + str(preview.server_port)
        finally:
            preview.shutdown()
            preview.server_close()
            http.shutdown()
            http.server_close()


def test_access(service):
    service, _ = service
    for name, status in [("",401),("user",403),("admin",403),("root",403)]:
        headers = {"Authorization":name, "Content-Type":"application/json"}
        if name != "root":
            headers["X-Change-Request"]="1"
        with pytest.raises(HTTPError) as error:
            urlopen(Request(service,b"{}",headers))
        assert error.value.code == status
    with urlopen(Request(service,headers={"Authorization":"user"})) as result:
        assert json.load(result)["root"] is False


def test_home(service, tmp_path):
    service, preview = service
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        for width, user in [(1440,"root"),(390,"user")]:
            p = browser.new_page(viewport={"width":width,"height":900},is_mobile=width<760)
            p.set_default_timeout(4000)
            def proxy(route):
                req = route.request
                result = p.request.fetch(service + "/?" + req.url.partition("?")[2],
                    method=req.method, data=req.post_data, headers={**req.headers, "authorization":user})
                route.fulfill(response=result)
            p.route("**/home-changes?*",proxy)
            p.goto(preview + "/")
            p.wait_for_selector("#entries button")
            p.screenshot(path=str(tmp_path/f"home-{width}.png"))
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert p.is_visible("#create") == (user=="root")
            p.click("#next")
            p.wait_for_selector("#page:text('2 / 2')")
            p.fill("#lookup","Camry 7")
            p.wait_for_selector("#count:text('1 条')")
            row = p.locator("#entries button").first
            row.press("Enter")
            p.wait_for_selector("#details strong")
            assert p.is_visible("#editor") == (user=="root")
            p.click("#details strong")
            assert p.is_visible("#change")
            p.mouse.click(3,4)
            p.wait_for_selector("#change",state="hidden")
            assert row.evaluate("e => e === document.activeElement")
            row.click()
            p.wait_for_selector("#details strong")
            if user=="root":
                p.select_option("#decision","尝试性")
                p.fill("#note","验证/备注")
                p.click("#save")
                p.wait_for_selector("#entries em:text('尝试性')")
                assert p.locator("#create").bounding_box()["width"] > 80
                p.click("#create")
                p.fill("#subject","新增验证")
                p.select_option("#decision","决定性")
                p.click("#save")
                p.wait_for_selector("#entries strong:text('新增验证')")
                row.click()
                p.once("dialog",lambda d:d.accept())
                p.click("#remove")
                p.wait_for_selector("#count:text('8 条')")
            else:
                assert p.inner_text("#content p")=="验证/备注"
                p.go_back()
                p.wait_for_selector("#change",state="hidden")
            p.close()
        browser.close()


def test_delete_survives_reimport_and_stale_edits_fail():
    with sqlite3.connect(":memory:") as db:
        db.row_factory = sqlite3.Row
        app.initialize(db)
        log = dict(previous="a", published="2026-12-18", entries=[
            dict(title="尺码变化", category="尺寸匹配", body="A → B")])
        app.ingest(db, "b", log)
        edit = dict(id=1, revision=1, action="update", title="校订", body="说明", mark="决定性")
        assert app.write(db, edit)[0] == 200
        assert app.write(db, edit)[0] == 409
        assert app.read(db, {"id":["1"]})[1]["evidence"] == "A → B"
        assert app.write(db, dict(id=1, revision=2, action="delete"))[0] == 200
        app.ingest(db, "b", log)
        assert app.read(db, {})[1]["total"] == 0
