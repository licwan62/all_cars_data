import argparse, asyncio, json, re
from urllib.parse import quote, unquote, urlsplit
from playwright.async_api import async_playwright
from settings import FIXTURES as W, CAPTURES as OUT

SITE = W / "site"
VIEWS = [(1920, 1080), (1536, 864), (1440, 900), (1280, 720)]


def routes():
    paths = []
    for f in sorted(SITE.rglob("*.html")):
        n = f.relative_to(SITE).as_posix()
        if n in ("site-navigation.html",) or "/templates/" in n:
            continue
        path = (
            "/" + n.removesuffix("index.html") if n.endswith("/index.html") else "/" + n
        )
        if n == "index.html":
            path = "/"
        key = (
            n[:-5]
            .replace("/", "_")
            .replace("01a1fc3a-6215-7fa1-8132-ffb518a192ae", "total")
        )
        paths.append((key, path))
    paths.extend(
        ("ru-" + x, "/ru-delivery/" + x) for x in ["gallery", "tracking", "erp"]
    )
    return paths


GEOM = """() => {
 const rect=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(x=>Math.round(10*x)/10)};
 const visible=e=>e.checkVisibility()&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
 const text=e=>(e.innerText||e.value||e.getAttribute('aria-label')||e.placeholder||e.title||'').trim().slice(0,45);
 const desc=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:e.classList.length?'.'+[...e.classList].slice(0,2).join('.'):'');
 const ss=e=>{const c=getComputedStyle(e);return [desc(e),rect(e),c.fontFamily,c.fontSize,c.fontWeight,c.lineHeight,c.color,c.backgroundColor,c.padding,c.gap]};
 const pick=s=>[...document.querySelectorAll(s)].filter(visible);
 const controls=pick('button,select,input:not([type=hidden]),nav a').filter(e=>{const b=e.getBoundingClientRect();return b.top<innerHeight&&b.bottom>0&&b.right>0&&b.left<innerWidth});
 const nav=document.querySelector('#ecs-switcher'), b=nav?.getBoundingClientRect();
 const overlap=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1;
 const inModal=document.querySelector('dialog:modal');
 const hits=inModal?[]:controls.filter(e=>b&&overlap(e.getBoundingClientRect(),b)&&!nav.contains(e)).map(e=>[desc(e),text(e)]);
 const titleHits=[];
 if(b&&!inModal) for(const el of pick('h1,header .brand,.rail .brand')) {
  const range=document.createRange();range.selectNodeContents(el);
  if([...range.getClientRects()].some(r=>overlap(r,b))) titleHits.push([desc(el),text(el)])
 }
 const lines={};
 for(const [key,sel] of Object.entries({
   uploads:'.toolbar :is(#search,#format,#mode,#download,#front,#scale,#export)',
   market:'#markets button,#topbar #reset',gallery:'#controls select',
   asin:'body>header :is(#batch,#filter,#download,#currentExport)',
   listing:'.batch-controls :is(input,select,button)',navigation:'.car-island>button,.car-island>a,.car-island .theme-trigger',
   keyword:'.topbar .control',store:'#store-query,.search-button',exports:'header .exports button,header .actions [id^=export]'
 })) {
   const list=pick(sel).filter(el=>el.getBoundingClientRect().top<innerHeight).map(e=>[text(e),rect(e)]);
   if(list.length>1) lines[key]=list;
 }
 const overlaps=[];
 for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){
  const a=controls[i],b=controls[j];
  if(a.parentElement!==b.parentElement||a.contains(b)||b.contains(a)||!overlap(a.getBoundingClientRect(),b.getBoundingClientRect()))continue;
  const pos=getComputedStyle(a).position+' '+getComputedStyle(b).position;
  if(!/absolute|fixed|sticky/.test(pos))overlaps.push([desc(a),text(a),desc(b),text(b)])
 }
 return {title:document.title,width:innerWidth,scroll:document.documentElement.scrollWidth,heading:pick('h1,h2').slice(0,4).map(text),navHits:hits,titleHits,overlaps,lines,
 typography:pick('h1,h2,main,header,table,th,tbody td,button,select, input[type=search]').slice(0,30).map(ss),
 controls:controls.slice(0,65).map(e=>[desc(e),text(e),rect(e)]),
 regions:pick('body>*,main,aside,.viewer-content,.workspace-controls,.search-result-toolbar, .toolbar,dialog').filter(e=>!['SCRIPT','STYLE','LINK'].includes(e.tagName)).slice(0,20).map(e=>[desc(e),rect(e)]),
 links:pick('a[href]').slice(0,28).map(e=>[text(e),e.getAttribute('href')?.slice(0,105)]),
 body:document.body.innerText.trim().slice(0,230)};
}"""


async def loaded(page, path):
    await page.wait_for_load_state("load", timeout=30000)
    await page.wait_for_function(
        "document.querySelector('#ecs-switcher')?.shadowRoot", timeout=15000
    )
    await page.evaluate("document.fonts.ready")
    if "size-match.html" in path:
        await page.locator(".search-summary[data-status=ready]").first.wait_for(
            timeout=18000
        )
    elif path.startswith("/ru-delivery/"):
        await page.locator("#summary").filter(has_text="代际").wait_for(timeout=8000)
    elif path.endswith("/eu-generations.html"):
        await page.locator("tbody tr").first.wait_for()
    elif path.startswith("/car-logos/"):
        await page.wait_for_function('!document.querySelector("#search").disabled')
    elif path.endswith(("/size-chart.html", "/size-charts.html")):
        await page.wait_for_function(
            'Array.from(document.querySelectorAll("iframe")).some(f=>f.contentDocument?.querySelector("table, main, .page"))',
            timeout=20000,
        )
    if "/data/source/html/" in path:
        await page.locator(
            ".standalone-chart-controls button[aria-pressed]"
        ).first.wait_for()
    if path.endswith(("/size-ref.html", "/store-groups.html")):
        await page.locator(".ref-card-action,.ref-rule button").first.wait_for()
    if path.startswith("/keyword-inspector/") and path.endswith("/"):
        await page.frame_locator("#report").locator("#query").first.wait_for()
    if "analysis=" in page.url:
        await page.wait_for_function(
            "document.querySelector('.analysis-drawer iframe')?.contentDocument?.body?.innerText.trim().length > 10"
        )
    if path.startswith("/ru-delivery/"):
        await page.wait_for_function(
            "[...document.querySelectorAll('#content .cover')].filter(e=>e.getBoundingClientRect().top < innerHeight).every(e=>e.querySelector('img')?.naturalWidth || e.querySelector('.muted'))"
        )
    await page.evaluate("document.fonts.ready")
    await page.evaluate(
        "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"
    )
    await page.evaluate("""Promise.all([...document.images].filter(i=> {
  const r=i.getBoundingClientRect(); return !!i.getAttribute("src") && r.width && r.bottom>0 && r.top<innerHeight;
 }).map(i=>i.decode().catch(()=>{})))""")


async def stable_screenshot(page, path):
    # Wait for font/image paint, including asynchronous embedded reports and native scrolling.
    # Only store a capture once two unmodified browser frames match exactly.
    previous = None
    for attempt in range(8):
        await page.wait_for_timeout(200)
        current = await page.screenshot(
            animations="disabled", caret="hide", timeout=30000
        )
        if current == previous:
            path.write_bytes(current)
            return
        previous = current
    raise RuntimeError("Screenshot did not settle: " + str(path))


async def run(args):
    target = OUT / args.stage
    target.mkdir(parents=True, exist_ok=True)
    items = routes()
    if args.filter:
        items = [i for i in items if re.search(args.filter, i[1])]
    if args.no_sheets:
        items = [i for i in items if "/data/source/html/" not in i[1]]
    if args.sheets:
        items = [i for i in items if "/data/source/html/" in i[1]]
    views = (
        [tuple(map(int, n.split("x"))) for n in args.views.split(",")]
        if args.views
        else VIEWS
    )
    base = "http://127.0.0.1:" + ("9182" if args.stage == "before" else "9183")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            args=[
                "--run-all-compositor-stages-before-draw",
                "--disable-skia-runtime-opts",
                "--disable-features=PaintHolding",
                "--disable-gpu",
                "--disable-gpu-compositing",
                "--num-raster-threads=1",
                "--force-color-profile=srgb",
            ]
        )
        sem = asyncio.Semaphore(args.jobs)

        async def one(key, p, width, height):
            name = f"{width}x{height}/{key}"
            shot = target / (name + ".png")
            record = target / (name + ".json")
            if args.skip and record.exists():
                return
            async with sem:
                ctx = await browser.new_context(
                    viewport=dict(width=width, height=height),
                    locale="zh-CN",
                    timezone_id="Asia/Shanghai",
                    device_scale_factor=1,
                    reduced_motion="reduce",
                    color_scheme="light",
                )
                page = await ctx.new_page()
                page.set_default_timeout(8000)
                errors = []
                http = []
                external = set()

                async def local(route):
                    host = urlsplit(route.request.url).hostname
                    if host in ["localhost", "127.0.0.1", None]:
                        return await route.continue_()
                    external.add(host)
                    await route.abort()

                await ctx.route("**/*", local)
                page.on(
                    "requestfailed",
                    lambda request: (
                        errors.append(
                            str(request.failure)
                            + " "
                            + unquote(urlsplit(request.url).path)[:120]
                        )
                        if urlsplit(request.url).hostname == "127.0.0.1"
                        and "ERR_ABORTED" not in str(request.failure)
                        else None
                    ),
                )
                page.on("pageerror", lambda e: errors.append(str(e)[:240]))
                page.on(
                    "console",
                    lambda m: (
                        errors.append(m.text[:220])
                        if m.type == "error" and "Failed to load resource" not in m.text
                        else None
                    ),
                )
                page.on(
                    "response",
                    lambda r: (
                        http.append([r.status, unquote(urlsplit(r.url).path)[:160]])
                        if r.status >= 400
                        else None
                    ),
                )
                result = {
                    "route": p,
                    "viewport": [width, height],
                    "browser": browser.version,
                }
                try:
                    await page.goto(
                        base + quote(p, safe="/#?=&"),
                        wait_until="domcontentloaded",
                        timeout=40000,
                    )
                    if re.search(
                        r"/car/(?:|index|model-compare|model-dashboard)(?:\.html)?$", p
                    ):
                        await page.wait_for_url("**/size-match.html*", timeout=12000)
                    await loaded(page, urlsplit(page.url).path)
                    result["landed"] = (
                        unquote(urlsplit(page.url).path) + urlsplit(page.url).query
                    )
                    result.update(await page.evaluate(GEOM))
                    shot.parent.mkdir(parents=True, exist_ok=True)
                    await stable_screenshot(page, shot)
                except Exception as e:
                    result["failure"] = str(e)[:380]
                    shot.unlink(missing_ok=True)
                finally:
                    result.update(
                        errors=errors, http=http[:25], external=sorted(external)
                    )
                    record.parent.mkdir(parents=True, exist_ok=True)
                    record.write_text(
                        json.dumps(result, ensure_ascii=False, indent=1), "utf8"
                    )
                    await ctx.close()

        await asyncio.gather(*(one(k, p, w, h) for w, h in views for k, p in items))
        failures = [
            json.loads(
                (target / f"{width}x{height}" / (key + ".json")).read_text("utf8")
            ).get("failure")
            for key, _ in items
            for width, height in views
        ]
        if any(failures):
            raise RuntimeError(next(v for v in failures if v))
        print(
            args.stage,
            len(items),
            "routes x",
            len(views),
            "sizes",
            browser.version,
            flush=True,
        )
        await browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("stage")
    p.add_argument("--filter")
    p.add_argument("--no-sheets", action="store_true")
    p.add_argument("--sheets", action="store_true")
    p.add_argument("--skip", action="store_true")
    p.add_argument("--views")
    p.add_argument("--jobs", type=int, default=3)
    asyncio.run(run(p.parse_args()))
