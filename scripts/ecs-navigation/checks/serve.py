import gzip
import json
import mimetypes
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from settings import FIXTURES as W
from settings import REPO

SITE = W / "site"
CANDIDATE = REPO / "scripts/ecs-navigation"


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(SITE), **kw)

    def log_message(self, *args):
        pass

    def emit(self, data, mime="application/json", status=200):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (ConnectionError, OSError):
            pass

    def do_GET(self):
        p = unquote(urlsplit(self.path).path)
        name = p.strip("/")
        if self.server.candidate and name in ("home-changes.css", "home-changes.js"):
            return self.emit((CANDIDATE / "changes" / name).read_bytes(), "text/css" if name.endswith("css") else "text/javascript")
        if self.server.candidate and name == "home-changes":
            return self.emit({"root":False,"rows":[],"total":0})
        public = CANDIDATE / "pwa/public"
        if self.server.candidate and name in (
            "manifest.webmanifest", "sw.js", "pwa/register.js", "pwa/icon-192.png",
            "pwa/icon-512.png", "pwa/maskable-512.png",
        ):
            mime = {"webmanifest": "application/manifest+json", "js": "application/javascript", "png": "image/png"}
            return self.emit((public / name).read_bytes(), mime[name.split(".")[-1]])
        if getattr(self.server, "basic", False) and self.headers.get("Authorization") != "Basic ZWNzOnByZXZpZXc=":
            self.send_response(401)
            self.send_header("WWW-Authenticate", 'Basic realm="Local preview"')
            self.end_headers()
            return
        if (
            name in ("ecs-quick-nav.css", "ecs-quick-nav.js")
            and self.server.candidate
            and (CANDIDATE / name).is_file()
        ):
            return self.emit(
                (CANDIDATE / name).read_bytes(),
                "text/css" if name.endswith("css") else "text/javascript",
            )
        if p == "/car/" or p == "/car/index.html":
            self.send_response(302)
            self.send_header("Location", "/car/size-match.html")
            self.end_headers()
            return
        if name.startswith("car-logos/images/") and ".." not in name:
            f = (REPO.parent / "Car-Logos-Dataset/data") / name.removeprefix(
                "car-logos/"
            )
            if f.is_file():
                return self.emit(
                    f.read_bytes(), mimetypes.guess_type(f.name)[0] or "image/png"
                )
        if name in ("ru-delivery/tasks", "ru-delivery/rows"):
            return self.emit(gzip.decompress((SITE / (name + ".gz")).read_bytes()))
        if name.startswith(("ru-delivery/thumb/", "ru-delivery/original/")):
            sha = name.split("/")[-1]
            if re.fullmatch("[0-9a-f]{64}", sha):
                f = W / "media" / sha
                if f.is_file():
                    return self.emit(f.read_bytes(), "image/webp")
            return self.emit(
                b'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="100"><rect width="100%" height="100%" fill="#e6ebef"/><text x="90" y="54" font-size="12" fill="#576775" text-anchor="middle">Preview fixture</text></svg>',
                "image/svg+xml",
            )
        if name in ("ru-delivery/api/config-work", "listing-checker/api/jobs"):
            return self.emit([])
        if name == "ru-delivery/api/row-permissions":
            return self.emit({"read": True})
        if name == "listing-checker/api/model":
            return self.emit(
                {
                    "base": "https://example.invalid",
                    "model": "fixture",
                    "editable": False,
                    "key_configured": False,
                }
            )
        if name == "listing-checker/api/vocabulary":
            return self.emit({"words": ["Example"]})
        if name == "fba-labels/api/sources":
            return self.emit({"files": []})
        if name == "fba-labels/api/history":
            return self.emit({"items": [], "cursor": ""})
        if name == "__keyword_workbench__/catalog":
            docs = sorted((SITE / "keyword-inspector").glob("*/*.html"))
            return self.emit(
                [
                    {
                        "path": f.relative_to(SITE / "keyword-inspector").as_posix(),
                        "title": f.stem,
                        "branch": "产品与竞品",
                    }
                    for f in docs
                ]
            )
        if name in ("ru-delivery/gallery", "ru-delivery/tracking", "ru-delivery/erp"):
            name = "ru-delivery/index.html"
        if name == "favicon.ico":
            return self.emit(b"", "image/x-icon", 204)
        f = (SITE / (name or "index.html")).resolve()
        if self.server.candidate and not name:
            f = CANDIDATE / "changes/site-navigation.html"
        elif not f.is_relative_to(SITE):
            return self.send_error(404)
        if f.is_dir():
            f = f / "index.html"
        if f.suffix == ".html" and f.is_file():
            txt = f.read_bytes()
            if self.server.candidate:
                replacement = (CANDIDATE / "pwa/head.conf").read_bytes().split(b"'")[3]
                txt = re.sub(b"<title>", replacement, txt, count=1, flags=re.I)
            nav = b'<link rel="stylesheet" href="/ecs-quick-nav.css"><script async src="/ecs-quick-nav.js"></script>'
            if b"data-site-home" not in txt or b"/ecs-quick-nav.js" not in txt:
                txt = txt.replace(b"</title>", b"</title>" + nav, 1)
            return self.emit(txt, "text/html; charset=utf-8")
        return super().do_GET()


class PreviewServer(ThreadingHTTPServer):
    request_queue_size = 128


if __name__ == "__main__":
    srv = PreviewServer(("127.0.0.1", int(sys.argv[1])), H)
    srv.candidate = len(sys.argv) > 2
    srv.basic = "--basic" in sys.argv
    srv.serve_forever()
