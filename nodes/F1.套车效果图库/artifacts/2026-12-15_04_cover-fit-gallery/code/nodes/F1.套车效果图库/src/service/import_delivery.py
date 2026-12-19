"""Host-only management entry. Run under the service account with a checksum from the sender.
No HTTP login, token or public route. Application transactions and roles are shared with HTTP.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import time
import zipfile
from contextlib import closing

import server as s


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()


def command(path,method,func,key,**kwargs):
    with s.app.test_request_context(s.BASE+path,method=method,headers={"Idempotency-Key":key},**kwargs):
        s.g.actor="workbench:cover-fits/import_delivery"
        s.g.level=1
        return func()


def import_delivery(directory,expected):
    if os.name=="posix":
        import pwd
        if pwd.getpwuid(os.geteuid()).pw_name!="cover-fits":
            raise PermissionError("Run as cover-fits")
    directory=Path(directory).resolve()
    manifest=directory/"manifest.json"
    if digest(manifest)!=expected:
        raise ValueError("清单不符")
    info=json.loads(manifest.read_bytes())
    plans=[]
    for filename,record in info["archives"].items():
        path=directory/filename
        if path.resolve().parent!=directory or path.is_symlink() or not filename.endswith(".zip"):
            raise ValueError("路径无效")
        key=digest(path)
        if key!=record["sha256"] or path.stat().st_size!=record["bytes"]:
            raise ValueError("归档哈希不符")
        entries=[i for i in info["items"] if i["archive"]==filename]
        with zipfile.ZipFile(path) as archive:
            names=archive.namelist()
            if len(entries)!=sum(n.endswith("metadata.json") for n in names):
                raise ValueError("清单件数不符")
            for i in entries:
                meta=json.loads(archive.read(i["folder"]+"/metadata.json"))
                if any(i[k]!=meta[k] for k in ["project","scene","cloth_object","vehicle_object","frame","series_hint"]):
                    raise ValueError("原始依据不符")
        plans.append((path,key,entries))
    for path,key,entries in plans:
        request=dict(files=[dict(name=path.name,size=path.stat().st_size,sha=key)],reason="交接清单 SHA256 "+expected)
        job=command("/imports","POST",s.new_job,"delivery-"+key,json=request)
        jid=job["id"]
        def read():
            with closing(s.connect()) as db:
                return s.get(db,"job",jid)
        job=read()
        if job["state"]=="上传中":
            with path.open("rb") as f:
                f.seek(job["offset"])
                while block:=f.read(2*s.M):
                    command("/imports/"+jid+"?offset="+str(f.tell()-len(block)),"PUT",lambda:s.chunk(jid),key,data=block)
        for _ in range(620):
            job=read()
            if job["state"] not in ("排队中","识别中"):
                break
            time.sleep(.5)
        if job["state"] not in ("待确认","完成") or len(job["items"])!=len(entries):
            raise ValueError((path.name,job["state"],job.get("error")))
        for item in job["items"]:
            if not item.get("complete") or "SVG" not in item["assets"] or item["meta"].get("cloth_only"):
                raise ValueError((item["name"],item.get("error")))
        for item in job["items"]:
            if item.get("fit_id"):
                continue
            request=dict(job=jid,item=item["id"],series=item["meta"]["series_hint"],size=item["meta"]["scene"],
                         system="Blender 场景原码 · 体系待核",category="待核",market="US",mode="skip",reason="交接清单 SHA256 "+expected)
            command("","POST",s.create_fit,"delivery-"+item["id"],json=request)
        with closing(s.connect()) as db:
            items=read()["items"]
            records=[s.get(db,"fit",i["fit_id"]) for i in items]
            result=dict(archive=path.name,sha256=key,job=jid,count=len(records),reused=sum(bool(i.get("reused")) for i in items),
                        fit_ids=[r["id"] for r in records],svg=[s.version(r)["assets"]["SVG"] for r in records])
            print(json.dumps(result),flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("directory")
    parser.add_argument("sha256")
    args=parser.parse_args()
    import_delivery(args.directory,args.sha256)
