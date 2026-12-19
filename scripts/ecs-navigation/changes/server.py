"""Loopback API for the ECS directory. Keep annotations outside static releases."""
import json
import re
import sqlite3
from datetime import datetime, timezone
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

DB = "/var/lib/ecs-changes/history.db"
LIVE = Path("/srv/www/car")
MARKS = ("待标记", "尝试性", "决定性")


def initialize(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS releases (name TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT, published TEXT, version TEXT, previous TEXT,
            category TEXT, title TEXT, body TEXT, evidence TEXT DEFAULT '', mark TEXT DEFAULT '待标记', revision INTEGER DEFAULT 1
        );
    """)


def ingest(db, name, log):
    if not db.execute("INSERT OR IGNORE INTO releases VALUES (?)", (name,)).rowcount:
        return
    for item in log["entries"]:
        db.execute("""INSERT INTO entries(published,version,previous,category,title,evidence)
                      VALUES(?,?,?,?,?,?)""", (log["published"], name, log["previous"], item["category"],
                                             item["title"], item["body"]))


def sync(db, current):
    pending = {}
    while current.name not in pending:
        if db.execute("SELECT 1 FROM releases WHERE name=?", (current.name,)).fetchone():
            break
        path = current / "changes.json"
        if not path.exists():
            break
        log = pending[current.name] = json.loads(path.read_bytes())
        if not re.fullmatch("[a-f0-9]{16}-[a-f0-9]{12}", log["previous"]):
            raise ValueError("Invalid predecessor")
        current = current.parent / log["previous"]
    for name in reversed(pending):
        ingest(db, name, pending[name])


def read(db, params):
    if "id" in params:
        row = db.execute("SELECT * FROM entries WHERE id=?", (params["id"][0],)).fetchone()
        return (200, dict(row)) if row else (404, {"error": "日志已删除"})
    args = []
    clauses = []
    for key in ("mark", "category"):
        if key in params:
            clauses.append(key + "=?")
            args.append(params[key][0])
    if "q" in params:
        clauses.append("instr(lower(title||' '||coalesce(body,'')||' '||evidence||' '||version||' '||previous),lower(?))>0")
        args.append(params["q"][0])
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    total = db.execute("SELECT count(*) FROM entries" + where, args).fetchone()[0]
    offset = min(10000000, max(0, int(params.get("offset", ["0"])[0])))
    rows = db.execute("SELECT id,published,category,title,mark,version,previous FROM entries" + where +
                      " ORDER BY published DESC,id ASC LIMIT 5 OFFSET ?", [*args, offset])
    return 200, dict(total=total, rows=[dict(r) for r in rows])


def write(db, data):
    if not isinstance(data, dict):
        raise ValueError
    action = data["action"]
    if action in ("update", "delete"):
        old = db.execute("SELECT * FROM entries WHERE id=? AND revision=?",
                         (int(data["id"]), int(data["revision"]))).fetchone()
        if not old:
            return 409, {"error": "记录已变动，请重新打开"}
        if action == "delete":
            db.execute("DELETE FROM entries WHERE id=?", (old["id"],))
            return 200, {}
    title, body, mark = data["title"].strip(), data["body"].strip(), data["mark"]
    if not title or len(title) > 180 or len(body) > 50000 or mark not in MARKS:
        raise ValueError
    if action == "create":
        db.execute("""INSERT INTO entries(published,version,previous,category,title,body,mark)
                      VALUES(?,'','','手动记录',?,?,?)""",
                   (datetime.now(timezone.utc).isoformat(), title, body, mark))
    elif action == "update":
        db.execute("UPDATE entries SET title=?,body=?,mark=?,revision=revision+1 WHERE id=?",
                   (title, body, mark, old["id"]))
    else:
        raise ValueError
    return 200, {}


def identity(auth):
    client = HTTPConnection("127.0.0.1", 8779, timeout=5)
    try:
        client.request("GET", "/account/me", headers={"Authorization": auth})
        response = client.getresponse()
        return json.loads(response.read())["name"] if response.status == 200 else None
    finally:
        client.close()


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, data):
        raw = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def handle_api(self):
        try:
            name = identity(self.headers.get("Authorization", ""))
            if not name:
                return self.reply(401, {})
            editing = self.command == "POST"
            if editing:
                if name != "root" or self.headers.get("X-Change-Request") != "1" or self.headers.get_content_type() != "application/json":
                    return self.reply(403, {})
                size = int(self.headers.get("Content-Length", 0))
                if not 0 < size <= 256000:
                    return self.reply(413, {})
                payload = json.loads(self.rfile.read(size))
            with sqlite3.connect(DB, timeout=10) as db:
                db.row_factory = sqlite3.Row
                db.execute("BEGIN IMMEDIATE")
                sync(db, LIVE.resolve(strict=True).parent)
                status, result = write(db, payload) if editing else read(db, parse_qs(urlsplit(self.path).query))
            self.reply(status, dict(result, root=name == "root"))
        except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
            self.reply(400, {"error": "请检查标题、正文和标记"})
        except (OSError, sqlite3.Error):
            self.reply(503, {"error": "日志服务暂不可用"})

    do_GET = do_POST = handle_api


if __name__ == "__main__":
    with sqlite3.connect(DB) as connection:
        initialize(connection)
    ThreadingHTTPServer(("127.0.0.1", 18943), Handler).serve_forever()
