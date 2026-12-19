"""Run from the repository root after the Frontier exercise. Each stage starts a fresh process."""
from pathlib import Path
import io
import json
import os
import sys
import tempfile
import subprocess
import time
import uuid
import hashlib
import zipfile

root=Path(__file__).resolve().parents[3]
work=root/"work/f1"
if len(sys.argv)==1:
    home=tempfile.mkdtemp(prefix="recovery-",dir=work)
    for step in ["pause","resume","process","check"]:
        subprocess.run([sys.executable,__file__,home,step],check=True)
    raise SystemExit()
home=Path(sys.argv[1])
step=sys.argv[2]
os.environ.update(PRODUCT_CENTER=str(work/"base"),CAR_DATA=str(work/"base/car/data/generated"),FIT_PATTERNS=str(work/"patterns.json"),FIT_DATA=str(home))
sys.path.insert(0,str(root/"nodes/F1.套车效果图库/src/service"))
import server as s
s.urlopen=lambda *a,**kw:io.BytesIO(json.dumps({"name":actor,"role":"admin"}).encode())
actor="A"
client=s.app.test_client()
def api(path,body=None,method="POST",raw=None,status=200):
    resp=client.open(s.BASE+path,method=method,json=body,data=raw,headers={"X-Fit-Request":"1","Idempotency-Key":uuid.uuid4().hex})
    assert resp.status_code==status,(resp.status_code,resp.data[:150])
    return resp.json

source=next((work/"sample").glob("*Frontier*/SIX_VIEWS.svg")).read_bytes()
control=home/"id.txt"
if step=="pause":
    job=api("/imports",dict(files=[dict(name="001.svg",size=len(source),sha=s.sha(source))]))
    jid=job["id"]
    control.write_text(jid)
    api("/imports/"+jid+"?offset=0",method="PUT",raw=source[:8192])
    api("/jobs/"+jid,dict(action="pause"))
    print("paused",jid)
elif step=="resume":
    jid=control.read_text()
    job=api("/jobs/"+jid,dict(action="resume"))
    assert job["offset"]==8192
    api("/imports/"+jid+"?offset=0",method="PUT",raw=b"x",status=409)
    # Deliberately leave the persisted job in queued state to simulate death before consumption.
    s.executor.submit=lambda *a:None
    for off in range(8192,len(source),s.M):
        api("/imports/"+jid+"?offset="+str(off),method="PUT",raw=source[off:off+s.M])
    assert api("/jobs",method="GET")["items"][0]["state"]=="排队中"
    print("resumed",len(source))
elif step=="process":
    s.executor.shutdown(wait=True)
    job=api("/jobs",method="GET")["items"][0]
    assert job["state"]=="待确认"
    item=job["items"][0]
    assert item["complete"] and item["assets"]["SVG"]==s.sha(source)
    fit=api("",dict(job=job["id"],item=item["id"]))
    control.write_text(fit["id"])
    print("recovered",fit["id"])
else:
    key=control.read_text()
    f=api("/"+key,method="GET")
    cat=s.specs()
    candidate=cat.search(dict(q="2021 Nissan Frontier",market="US"))["items"][0]
    data=dict(fit_id=key,scope="fit",rev=f["rev"],source_version=cat.version,reason="并发验收",links=[dict(vehicle_id=candidate["vehicle_id"],type="精确模拟",basis="QA")])
    mid=f["model_id"]
    action="/models/"+mid
    data["token"]=api(action+"/impact",data)["token"]
    api("/corrections",dict(changes=[dict(mid=mid,body=data),dict(mid=mid,body=data)]),status=409)
    assert not api("/"+key,method="GET")["links"]
    actor="B"
    api(action+"/links",data)
    actor="A"
    api(action+"/links",data,status=409)
    assert api("/"+key,method="GET")["links"][0]["actor"]=="B"
    print("transaction rollback and stale actor A blocked")
    assert client.post(s.BASE+"/imports",json={}).status_code==403
    bad=b'<svg><g id="LEFT"><image href="LEFT.png"/></g></svg>'
    from importer import svg
    labels,embedded=svg(bad,{"LEFT.png":b"fixture"})
    assert list(embedded)==["LEFT"]
    print("missing CSRF header rejected and single-view reference recognized")
