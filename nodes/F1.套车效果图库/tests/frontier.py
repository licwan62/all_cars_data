"""Integration against verified ECS release and real read-only 303 exports; isolated local role fixture."""
import os,sys,json,time,io,hashlib,uuid,tempfile,zipfile,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3]
WORK=ROOT/"work/f1"
base=WORK/"base"
home=Path(tempfile.mkdtemp(prefix="qa-",dir=WORK))
os.environ.update(CAR_DATA=str(base/"car/data/generated"),PRODUCT_CENTER=str(base),FIT_DATA=str(home),FIT_PATTERNS=str(WORK/"patterns.json"))
sys.path.insert(0,str(ROOT/"nodes/F1.套车效果图库/src/service"))
import server as s
from importer import identify,unzip,svg
role="admin"
s.urlopen=lambda *a,**kw:io.BytesIO(json.dumps(dict(name="qa",role=role)).encode())
c=s.app.test_client()
B=s.BASE
def api(path="",data=None,method=None,status=200,key=None,raw=None):
    resp=c.open(B+path,method=method or ("GET" if data is None else "POST"),json=data,data=raw,headers={"X-Fit-Request":"1","Idempotency-Key":key or uuid.uuid4().hex})
    assert resp.status_code==status,(path,resp.status_code,resp.data[:250])
    return resp.json if resp.is_json else resp.data

def upload(files):
    manifest=[dict(name=n,size=len(b),sha=s.sha(b)) for n,b in files]
    j=api("/imports",dict(files=manifest))
    data=b"".join(b for n,b in files)
    for offset in range(0,len(data),2*s.M):
        api("/imports/"+j["id"]+"?offset="+str(offset),method="PUT",raw=data[offset:offset+2*s.M])
    for _ in range(900):
        job=next(t for t in api("/jobs")["items"] if t["id"]==j["id"])
        if job["state"] not in ("排队中","识别中"):
            assert job["state"]=="待确认",job.get("error")
            return job
        time.sleep(.1)
    raise TimeoutError()

def run():
    global role
    started=time.monotonic()
    specs=s.specs()
    page=c.get(s.SPEC+"/resolve?market=US&q=2021%20Nissan%20Frontier.001").json
    assert page["total"]==3
    a,b,k=page["items"]
    assert [v["auto_size"] for v in [a,b,k]]==["PK-S","PK-M","PK-S"]
    assert c.get(s.SPEC+"/facets?market=US&make=Nissan&model=Frontier&year=2021&cab_oem=King").json["facets"]["bed_label"]=={"6":1}
    assert c.get(s.SPEC+"/resolve?market=US&model=Frontier&year=2021&offset=1&limit=1").json["items"]==[b]
    assert c.get(s.SPEC+"/"+b["vehicle_id"]).json["stores"]["TM"]["shipping"]=="PK-L"
    r=WORK/"sample"
    log=next(r.rglob("*progress.json"))
    files=[("progress.json",log.read_bytes())]
    for folder in r.glob("*HAIL*"):
        for p in folder.iterdir():
            if p.is_file() and p.suffix in (".svg",".png",".json"):
                files.append((folder.name+"/"+p.name,p.read_bytes()))
    files.append(("bad/SIX_VIEWS.svg",b"<svg><script/></svg>"))
    j=upload(files)
    print([(i["name"][:18],i.get("error",i.get("complete"))) for i in j["items"]])
    good=[i for i in j["items"] if i.get("complete")]
    assert len(good)==11 and j["items"][-1].get("error")
    item=next(i for i in good if "Frontier" in i["name"])
    original=item["assets"]["SVG"]
    assert s.sha(api("/assets/"+original))==original
    assert len(item["recognition"]["candidates"])==3
    pat=next(p for p in api("/health")["patterns"] if p["id"]=="GEN-PK-S")
    d=dict(job=j["id"],item=item["id"],pattern_id=pat["id"],edition=pat["edition"])
    f=api("",d)
    repeat=upload([("test.svg",api("/assets/"+original))])
    reuse=dict(d,job=repeat["id"],item=repeat["items"][0]["id"])
    assert api("",reuse)["reused"]
    def link(f,v,scope="model",**kw):
        f=api("/"+f["id"])
        body=dict(source_version=specs.version,scope=scope,rev=f["model_rev" if scope=="model" else "rev"],fit_id=f["id"],links=[dict(vehicle_id=v["vehicle_id"],type="精确模拟",basis="QA")],reason="隔离验收")
        body.update(kw)
        path="/models/"+f["model_id"]
        impact=api(path+"/impact",body)
        body["token"]=impact["token"]
        key=uuid.uuid4().hex
        result=api(path+"/links",body,key=key)
        assert api(path+"/links",body,key=key)==result
        api(path+"/links",body,status=409)
        api(path+"/impact",dict(body,source_version="old"),status=409)
        return result
    def count(**kw):return api("/resolve",kw)["total"]
    link(f,a)
    assert count(vehicle_id=a["vehicle_id"])==1
    evidence=link(f,b)
    assert count(vehicle_id=a["vehicle_id"])==0 and count(vehicle_id=b["vehicle_id"])==1
    assert count(size="PK-S")==1 and count(size="PK-M")==0
    j2=upload([("another.svg",api("/assets/"+original))])
    f2=api("",dict(job=j2["id"],item=j2["items"][0]["id"],series="B",model_id=f["model_id"]))
    assert f2["model_id"]==f["model_id"]
    link(f2,k,"fit")
    assert link(f,a)["count"]==1 and count(vehicle_id=k["vehicle_id"])==1
    link(f,b,undo=True)
    assert count(vehicle_id=b["vehicle_id"])==1
    link(f2,b,"fit",undo=True)
    assert count(vehicle_id=b["vehicle_id"])==2
    f=api("/"+f["id"])
    j3=upload([("again.svg",api("/assets/"+original))])
    new=api("",dict(d,job=j3["id"],item=j3["items"][0]["id"],mode="current",rev=f["rev"]))
    assert new["version_count"]==2
    api("/"+f["id"],dict(rev=new["rev"],current=f["current"]),"PATCH")
    old=api("/"+f["id"])
    assert old["versions"][0]["assets"]["SVG"]==original and old["size"]=="PK-S"
    dead=api("/"+f["id"],dict(rev=old["rev"]),"DELETE")
    assert count(pattern_id=pat["id"])==0
    api("/"+f["id"]+"/restore",dict(rev=dead["rev"]))
    assert count(pattern_id=pat["id"])==1
    role="user"
    api("/assets/"+original,status=403)
    api("/imports",{},status=403)
    role="admin"
    assert identify(item["meta"],specs,lambda _:1/0)["state"]=="失败可重试"
    for payload in [b'<svg><script/></svg>',b'<svg onload="a"/>',b'<!DOCTYPE svg><svg/>',b'<svg><image href="https://invalid"/></svg>']:
        try:svg(payload,{})
        except ValueError:pass
        else:raise AssertionError()
    print("QA",home)
    report=dict(version=specs.version,frontier=page["items"],impact=evidence,svg=original,after=old["versions"][0]["assets"]["SVG"],job_seconds=j["elapsed"],items=[dict(name=i["name"],complete=i.get("complete"),error=i.get("error")) for i in j["items"]],bytes=sum(p.stat().st_size for p in s.BLOBS.iterdir()),seconds=time.monotonic()-started)
    (WORK/"evidence.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf8")
    (WORK/"qa.txt").write_text(str(home),encoding="utf8")
if __name__=="__main__":
    run()
