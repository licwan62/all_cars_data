#!/bin/bash
# First install from an unpacked, verified service bundle. No existing services restarted.
set -eu
here=$(pwd -P)
chmod 644 *.py *.sh *.json *.txt *.conf *.service wheels/*.whl
chmod 755 wheels
test ! -e /opt/cover-fits/current
test ! -e /etc/systemd/system/cover-fits.service
test ! -e /etc/nginx/cover-fits.conf
test -r /opt/product-center/current/vehicles.py
python3.11 -m venv env
env/bin/pip install --no-index --find-links wheels -r requirements.txt
getent passwd cover-fits >/dev/null || useradd --system --home-dir /var/lib/cover-fits --shell /sbin/nologin cover-fits
install -d -o cover-fits -g cover-fits -m 700 /var/lib/cover-fits
runuser -u cover-fits -- env PYTHONDONTWRITEBYTECODE=1 env/bin/python -c 'from specs import specs;print(specs().version)'
ln -s "$here" /opt/cover-fits/current
install -m 644 cover-fits.service /etc/systemd/system/cover-fits.service
systemctl daemon-reload
systemctl enable --now cover-fits.service
sleep 2
test "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8856/api/v1/cover-fits/health)" = 401
install -m 644 cover-fits.conf /etc/nginx/cover-fits.conf
cp -p /etc/nginx/nginx.conf /opt/cover-fits/nginx.before
python3.11 - <<'PY'
from pathlib import Path
p=Path('/etc/nginx/nginx.conf')
s=p.read_text()
key="include /etc/nginx/product-center.conf;"
assert s.count(key)==1 and "cover-fits.conf" not in s
p.write_text(s.replace(key,key+"\n        include /etc/nginx/cover-fits.conf;"))
PY
if nginx -t; then systemctl reload nginx; else cp -p /opt/cover-fits/nginx.before /etc/nginx/nginx.conf; exit 1; fi
