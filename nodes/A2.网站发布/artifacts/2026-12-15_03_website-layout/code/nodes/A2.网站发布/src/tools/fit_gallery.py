"""Install F1 without replacing year, image index, pattern or shop data in an A2 baseline."""
import hashlib
import re
import shutil
from pathlib import Path

OVERRIDES=Path(__file__).parents[1]/"site_overrides"


def install_gallery(site):
    app=site/"assets/app"
    names=["fit-gallery.js","fit-links.js","fit-gallery.css","site-ui.js","site-island.js"]
    for name in names:
        shutil.copyfile(OVERRIDES/"assets/app"/name,app/name)
    shutil.copyfile(OVERRIDES/"fit-gallery.html",site/"fit-gallery.html")
    patches={
        "vehicle-images.js":("select.title=source.dimension_id;",
            'window.FitLinks?.mount(slot,{store:market==="TM"?"TM":""},source);'),
        "size-ref.js":("dialog.showModal();",
            'window.FitLinks?.mount(dialog.querySelector(".ref-dialog-content"),{market:region,size:item.size});'),
    }
    for name,(match,addition) in patches.items():
        file=app/name
        text=file.read_text("utf8")
        if addition not in text:
            if text.count(match)!=1:
                raise ValueError("Missing detail hook "+name)
            text=text.replace(match,match+addition)
        file.write_text(text,encoding="utf8",newline="\n")
    versions={name:hashlib.sha256((app/name).read_bytes()).hexdigest()[:12] for name in [*names,*patches,"site-ui.css"]}
    target={"size-match.html","size-ref.html","store-groups.html","custom-analysis.html"}
    version=re.compile(r'(assets/app/('+"|".join(map(re.escape,versions))+r'))(?:\?v=[\w.-]+)?(?=["\'])')
    for path in site.glob("*.html"):
        before=path.read_bytes().decode("utf8")
        html=before
        if path.name in target and 'src="assets/app/fit-links.js' not in html:
            html=html.replace("</head>",'<script src="assets/app/fit-links.js"></script></head>',1)
        html=version.sub(lambda m:m[1]+"?v="+versions[m[2]],html)
        if html!=before:
            path.write_bytes(html.encode("utf8"))
    return {"gallery":"fit-gallery.html","versions":versions}
