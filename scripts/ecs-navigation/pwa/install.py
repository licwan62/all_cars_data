"""Run from a fresh, private upload directory on ECS. Retain config backups there."""
from pathlib import Path
import os
import shutil
import subprocess

here = Path(__file__).resolve().parent
root = Path("/srv/ecs-pwa")
current = root / "current"
release = root / here.name
nginx = Path("/etc/nginx")
head = "include /srv/ecs-pwa/current/head.conf;"
routes = "include /srv/ecs-pwa/current/routes.conf;"


def patch(name, anchor, insert):
    path = nginx / name
    before = path.read_text()
    if insert.strip() in before:
        return
    if before.count(anchor) != 1:
        raise ValueError("Unexpected config: " + name)
    changes[path] = (before, before.replace(anchor, anchor + insert, 1))


def write(path, content):
    temp = path.with_name("." + path.name + "." + here.name)
    shutil.copy2(str(path), str(temp))
    temp.write_text(content)
    os.replace(str(temp), str(path))


changes = {}
patch("nginx.conf", "root /srv/www;", "\n        " + routes)
for location in ["= /", "= /account", "^~ /account/"]:
    anchor = "location " + location + " {"
    # The HTTP redirect uses 'location /', only the TLS server uses '= /'.
    path = nginx / "nginx.conf"
    before, after = changes.get(path, (path.read_text(), path.read_text()))
    if after.count(anchor) != 1:
        raise ValueError(anchor)
    snippet = anchor + "\n            " + head
    if snippet not in after:
        changes[path] = (before, after.replace(anchor, snippet))
patch("internal-reports.conf", "location ^~ /internal-reports/ {", "\n    " + head)
nav = nginx / "site-return-navigation.conf"
text = nav.read_text()
if text.count("sub_filter '</title>'") != 1:
    raise ValueError("Check shared navigation")
if head not in text:
    changes[nav] = (text, head + "\n" + text)
patch("product-center.conf", "location ^~ /product-center/ {", '\n    proxy_set_header Accept-Encoding "";')

backup = here / "backup"
backup.mkdir()
previous = os.readlink(str(current)) if current.is_symlink() else None
(backup / "previous").write_text(previous or "")
root.mkdir(mode=0o755, exist_ok=True)
release.mkdir()
shutil.copytree(str(here / "public"), str(release / "public"))
for name in ["head.conf", "routes.conf"]:
    shutil.copyfile(str(here / name), str(release / name))
for f in [root, release] + list(release.rglob("*")):
    f.chmod(0o755 if f.is_dir() else 0o644)
for path in changes:
    shutil.copy2(str(path), str(backup / path.name))
link = root / ("next-" + here.name)
link.symlink_to(release)
os.replace(str(link), str(current))
written = []
try:
    for path, (before, after) in changes.items():
        if path.read_text() != before:
            raise ValueError("Concurrent edit: " + str(path))
        write(path, after)
        written.append(path)
    subprocess.check_call(["nginx", "-t"])
    subprocess.check_call(["systemctl", "reload", "nginx"])
except Exception:
    for path in written:
        write(path, changes[path][0])
    if previous:
        link.symlink_to(previous)
        os.replace(str(link), str(current))
    raise
print("Installed", release, "backups", backup)
