"""F1 same-origin backend. Run one process with threaded requests and one durable job queue."""
import hashlib
import base64
import subprocess
import tempfile
import io
import json
import os
import re
import shutil
import sqlite3
import time
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from flask import Flask, abort, g, jsonify, request, send_file
from werkzeug.exceptions import HTTPException
from importer import cloth_base, ANGLES, M, groups, identify, parse, unzip
from specs import specs

BASE = "/api/v1/cover-fits"
SPEC = "/api/v1/vehicle-configs/specs"
HOME = Path(os.getenv("FIT_DATA","/var/lib/cover-fits")).resolve()
DB = HOME/"gallery.sqlite3"
BLOBS = HOME/"objects"
PART = HOME/"uploads"
for p in (BLOBS, PART):
    p.mkdir(parents=True,exist_ok=True)
app=Flask(__name__)
app.config["MAX_CONTENT_LENGTH"]=3*M
app.json.sort_keys=False
executor=ThreadPoolExecutor(1)
uid=lambda: uuid.uuid4().hex
dump=lambda obj:json.dumps(obj,ensure_ascii=False,separators=(",",":"))
sha=lambda data:hashlib.sha256(data).hexdigest()
now=lambda:time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())


def connect():
    return sqlite3.connect(DB,timeout=15)


with closing(connect()) as db:
    db.executescript("""
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS docs(kind text,id text primary key,body text);
    CREATE INDEX IF NOT EXISTS by_kind on docs(kind);
    CREATE TABLE IF NOT EXISTS assets(hash text primary key,ext text,bytes integer,pixels text);
    CREATE TABLE IF NOT EXISTS audit(seq integer primary key,stamp text,actor text,action text,before text,after text,reason text);
    CREATE TABLE IF NOT EXISTS requests(actor text,id text,digest text,result text,primary key(actor,id));
    PRAGMA user_version=1;
    """)


def get(db,kind,key):
    row=db.execute("SELECT body FROM docs WHERE kind=? AND id=?",(kind,key)).fetchone()
    if not row:
        abort(404,"未收录或已失效")
    return json.loads(row[0])


def all_docs(db,kind):
    return [json.loads(r[0]) for r in db.execute("SELECT body FROM docs WHERE kind=? ORDER BY rowid DESC",(kind,))]


def put(db,kind,doc):
    db.execute("INSERT OR REPLACE INTO docs VALUES (?,?,?)",(kind,doc["id"],dump(doc)))
    return doc


def check(test,status=400,msg="参数无效"):
    if not test:
        abort(status,msg)


def role(level):
    check(g.level>=level,403,"当前账号无权执行此操作")


@app.before_request
def auth():
    try:
        headers={"Authorization":request.headers.get("Authorization","")}
        with urlopen(Request("http://127.0.0.1:8779/account/me",headers=headers),timeout=4) as response:
            user=json.load(response)
    except HTTPError:
        abort(401,"请登录")
    except OSError:
        abort(503,"认证暂不可用")
    g.actor=user["name"]
    roles=HOME/"roles.json"
    mapping=json.loads(roles.read_bytes()) if roles.exists() else {}
    g.level=3 if user["role"]=="admin" else {"editor":1,"reviewer":2}.get(mapping.get(g.actor),0)
    if request.method not in ("GET","HEAD"):
        check(request.headers.get("X-Fit-Request")=="1" and
              request.headers.get("Sec-Fetch-Site","same-origin")=="same-origin" and
              request.headers.get("Origin","https://"+request.host) in ["https://"+request.host,"http://"+request.host],403,"请从同源页面提交")


@app.errorhandler(Exception)
def errors(exc):
    if isinstance(exc,HTTPException):
        return jsonify(error=exc.description),exc.code
    if isinstance(exc,(TypeError,KeyError,ValueError,AttributeError)):
        return jsonify(error="无效字段、车型或版本"),400
    app.logger.exception("gallery error")
    return jsonify(error="服务暂不可用，请重试"),503


@app.after_request
def finish(response):
    if not request.path.startswith("/api/"):
        return response
    response.headers.update({"X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store",
                             "Content-Security-Policy":"default-src 'none'; sandbox"})
    return response


def mutate(level,action,callback):
    role(level)
    data=request.get_json() if request.data else {}
    check(isinstance(data,dict))
    key=request.headers.get("Idempotency-Key","")
    check(0<len(key)<=128,400,"需要请求标识")
    digest=sha((request.method+request.path+dump(data)).encode())
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        cached=db.execute("SELECT digest,result FROM requests WHERE actor=? AND id=?",(g.actor,key)).fetchone()
        if cached:
            check(cached[0]==digest,409,"请求标识冲突")
            return json.loads(cached[1])
        g.before=[]
        result=callback(db,data)
        if hasattr(g,"version"):
            check(specs().version==g.version,409,"来源已更换，请重查")
        db.execute("INSERT INTO audit(stamp,actor,action,before,after,reason) VALUES(?,?,?,?,?,?)",
                   (now(),g.actor,action,dump(g.before),dump(result),str(data.get("reason",""))[:500]))
        db.execute("INSERT INTO requests VALUES(?,?,?,?)",(g.actor,key,digest,dump(result)))
        return result


def remember(doc):
    g.before.append(json.loads(dump(doc)))


def revision(doc,data):
    check(data.get("rev")==doc["rev"],409,"记录已更新，请重新打开并核对")
    remember(doc)


def bump(db,kind,doc):
    doc.update(rev=doc["rev"]+1,operator=g.actor,updated=now())
    return put(db,kind,doc)


def vehicle(vid,strict=False):
    if vid:
        try:
            return specs().get(vid)
        except KeyError:
            if strict:
                abort(409,"标准配置失效，请重新选择")
    return {}


def registered_patterns():
    return json.loads(Path(os.getenv("FIT_PATTERNS",Path(__file__).parent/"patterns.json")).read_bytes())


def drawing_index(db):
    # Static F0 records remain immutable. Edits, tombstones and new PDF
    # revisions live in the same audited database as the fit records.
    index={r["id"]:dict(r,rev=0,deleted=False,direct=[]) for r in registered_patterns()}
    for row in all_docs(db,"drawing"):
        index[row["code"]]=dict(row,id=row["code"])
    return index


def patterns():
    with closing(connect()) as db:
        return [dict(id=r["id"],edition=r["edition"],category=r["category"],label=r["label"])
                for r in drawing_index(db).values() if not r["deleted"]]


@app.get(BASE+"/drawings")
def drawings():
    with closing(connect()) as db:
        return dict(items=all_docs(db,"drawing"))


def pdf_preview(raw):
    check(raw.startswith(b"%PDF-") and len(raw)<=2*M,400,"仅支持 2 MiB 以内的单页 PDF")
    try:
        with tempfile.TemporaryDirectory() as folder:
            pdf=Path(folder)/"source.pdf"
            pdf.write_bytes(raw)
            info=subprocess.check_output(["pdfinfo",str(pdf)],timeout=8,stderr=subprocess.DEVNULL)
            check(re.search(rb"(?m)^Pages:\s+1\s*$",info),400,"请上传单页版型 PDF")
            return subprocess.check_output(["pdftoppm","-singlefile","-scale-to","1500","-png",str(pdf)],
                                           timeout=15,stderr=subprocess.DEVNULL)
    except (OSError,subprocess.SubprocessError):
        abort(400,"无法生成图纸预览，请检查 PDF")


@app.get(BASE+"/drawing-files/<key>/<kind>")
def drawing_file(key,kind):
    check(kind in ("pdf","png") and re.fullmatch("[0-9a-f]{64}",key))
    with closing(connect()) as db:
        check(db.execute("SELECT 1 FROM sqlite_master WHERE name='drawing_files'").fetchone(),404)
        row=db.execute("SELECT "+("original" if kind=="pdf" else "preview")+" FROM drawing_files WHERE hash=?",(key,)).fetchone()
        check(row,404)
    return send_file(io.BytesIO(row[0]),mimetype="application/pdf" if kind=="pdf" else "image/png",
                     as_attachment=kind=="pdf",download_name=key+"."+kind)


@app.post(BASE+"/drawings")
def change_drawing():
    role(1)
    data=request.get_json()
    check(isinstance(data,dict))
    raw=base64.b64decode(data.get("pdf",""),validate=True)
    preview=pdf_preview(raw) if raw else None
    def save(db,d):
        code=d["code"]
        check(re.fullmatch("[A-Z0-9][A-Z0-9_-]{1,63}",code),400,"版型编号仅支持大写字母、数字、横线与下划线")
        prior=drawing_index(db).get(code)
        action=d["action"]
        check(action in ("save","delete","restore","link","unlink"))
        check(d.get("rev")== (prior["rev"] if prior else -1) and d.get("edition","")== (prior["edition"] if prior else ""),
              409,"版型已更新，请刷新")
        check(prior or (action=="save" and raw),400,"新增版型需上传图纸")
        if prior:
            remember(prior)
            check(prior["deleted"]==(action=="restore"),409,"版型状态已变")
        row=dict(prior or dict(rev=0,deleted=False,direct=[],category="通用"))
        row.update(id="drawing:"+code,code=code)
        if action=="save":
            label=str(d["label"]).strip()
            check(0<len(label)<=100,400,"请填写图纸名称")
            row.update(label=label,edited=True)
            if not prior:
                check(d["project"] in ("general","hail","custom"))
                row.update(project=d["project"],category="定制" if d["project"]=="custom" else "通用")
            for field in ("length","height"):
                value=str(d[field]).strip()
                check(re.fullmatch(r"[0-9]{1,4}(?:[.][0-9]{1,3})?",value) and float(value)>0,400,"请填写正确的厘米尺寸")
                row[field]=value
            if raw:
                key=sha(raw)
                db.execute("CREATE TABLE IF NOT EXISTS drawing_files(hash TEXT PRIMARY KEY,original BLOB,preview BLOB)")
                db.execute("INSERT OR IGNORE INTO drawing_files VALUES (?,?,?)",(key,raw,preview))
                if prior and prior["edition"]!=key:
                    role(2)
                    row["direct"]=[]
                row.update(edition=key,uploaded=True)
        elif action in ("delete","restore"):
            role(2)
            if action=="delete":
                check(not row["direct"] and not any(not f["deleted"] and f["pattern_id"]==code for f in all_docs(db,"fit")),
                      409,"请先解除版型的套车与直接车型关联")
            row["deleted"]=action=="delete"
        else:
            role(2)
            vid=d["vehicle_id"]
            direct=[r for r in row["direct"] if r["vehicle_id"]!=vid]
            if action=="link":
                g.version=d["source_version"]
                check(g.version==specs().version,409,"车型库已更新")
                reason=d["reason"].strip()
                check(0<len(reason)<=300,400,"请填写关联依据")
                direct.append(dict(vehicle_id=vid,basis=reason,snapshot=vehicle(vid,True),actor=g.actor,since=now()))
            row["direct"]=direct
        return bump(db,"drawing",row)
    return mutate(1,"版型维护",save)


@app.get(BASE+"/mapping-configs")
def mapping_configs():
    query=dict(request.args)
    check(0<=int(query.get("offset",0)) and 1<=int(query.get("limit",30))<=500)
    mode=query.pop("mapping","")
    check(mode in ("","none","noFit","noDrawing","linked"))
    with closing(connect()) as db:
        db.execute("BEGIN")
        index={k:r for k,r in drawing_index(db).items() if not r["deleted"]}
        by_fit={}
        by_drawing={}
        for code,r in index.items():
            for link in r["direct"]:
                by_drawing.setdefault(link["vehicle_id"],set()).add(code)
        models={m["id"]:m for m in all_docs(db,"model")}
        for f in all_docs(db,"fit"):
            if f["deleted"]:continue
            for link in effective(f,models[f["model_id"]]):
                vid=link["vehicle_id"]
                by_fit.setdefault(vid,[]).append(f["id"])
                if index.get(f["pattern_id"],{}).get("edition")==f["edition"]:
                    by_drawing.setdefault(vid,set()).add(f["pattern_id"])
    linked=set(by_fit)|set(by_drawing)
    excluded={"noFit":set(by_fit),"noDrawing":set(by_drawing),"none":linked}.get(mode,set())
    page=specs().search(query,include=linked if mode=="linked" else None,exclude=excluded)
    for item in page["items"]:
        vid=item["vehicle_id"]
        item.update(fits=by_fit.get(vid,[]),drawings=sorted(by_drawing.get(vid,[])))
    return page


@app.get(SPEC+"/<key>")
def vehicles(key):
    catalog=specs()
    if key in ("resolve","facets"):
        return catalog.search(request.args)
    return vehicle(key) or abort(404,"未收录或已失效，请复核迁移")


@app.post(SPEC+"/sizes")
def sizes():
    q=request.get_json()
    check(len(q["ids"])<=500)
    catalog=specs()
    check(q.get("source_version",catalog.version)==catalog.version,409,"规则版本已变更")
    items=[]
    for key in q["ids"]:
        d=vehicle(key)
        store=q.get("store","")
        check(not d or q.get("market",d["market"])==d["market"])
        items.append(dict(vehicle_id=key,auto_size=d.get("auto_size"),rule_id=d.get("rule_id"),
                          store=d.get("stores",{}).get(store),status="有效" if d else "未收录"))
    return dict(items=items,source_version=catalog.version)


@app.get(BASE+"/health")
def health():
    return dict(source_version=specs().version,level=g.level,patterns=patterns(),angles=ANGLES)


def save_asset(data,ext,pixels):
    key=sha(data)
    file=BLOBS/key
    if not file.exists():
        temp=BLOBS/(key+".part")
        temp.write_bytes(data)
        temp.replace(file)
    with closing(connect()) as db,db:
        db.execute("INSERT OR IGNORE INTO assets VALUES(?,?,?,?)",(key,ext,len(data),dump(pixels)))
    return key


@app.get(BASE+"/assets/<key>")
def asset(key):
    check(re.fullmatch("[0-9a-f]{64}",key))
    with closing(connect()) as db:
        r=db.execute("SELECT ext FROM assets WHERE hash=?",(key,)).fetchone()
        check(r,404)
        ext=r[0]
        if ext=="svg" or request.args.get("download"):
            role(1)
        if g.level==0:
            check(any(not f["deleted"] and key in dump(f["versions"]) for f in all_docs(db,"fit")),403)
        return send_file(BLOBS/key,download_name=key+"."+ext,as_attachment=bool(ext=="svg" or request.args.get("download")))


@app.get(BASE+"/<fid>/download")
def download(fid):
    role(1)
    with closing(connect()) as db:
        f=get(db,"fit",fid)
        v=version(f,request.args.get("version"))
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,"w") as z:
            for angle,key in v["assets"].items():
                if angle!="ATLAS":
                    z.write(BLOBS/key,"SIX_VIEWS.svg" if angle=="SVG" else "SIX_VIEWS_"+angle+".png")
            z.writestr("metadata.json",dump(v["meta"]))
        buf.seek(0)
        return send_file(buf,as_attachment=True,download_name=fid+".zip")


def own(db,jid):
    job=get(db,"job",jid)
    check(job["owner"]==g.actor or g.level==3,403)
    return job


@app.post(BASE+"/imports")
def new_job():
    def create(db,d):
        files=d["files"]
        check(0<len(files)<=2000)
        total=0
        for item in files:
            check(0<=item["size"]<=350*M and len(item["name"])<=500 and re.fullmatch("[a-f0-9]{64}",item["sha"]))
            total+=item["size"]
        check(0<total<=350*M and shutil.disk_usage(HOME).free>total*4+1024*M,413,"超过批次上限或磁盘余量不足")
        return put(db,"job",dict(id=uid(),owner=g.actor,files=files,offset=0,total=total,state="上传中",items=[],created=now()))
    return mutate(1,"创建批次",create)


@app.put(BASE+"/imports/<jid>")
def chunk(jid):
    role(1)
    data=request.get_data()
    with closing(connect()) as db,db:
        db.execute("BEGIN IMMEDIATE")
        job=own(db,jid)
        check(job["state"]=="上传中" and job["offset"]==int(request.args["offset"]),409,"请刷新续传进度")
        check(0<len(data)<=job["total"]-job["offset"])
        path=PART/jid
        with path.open("r+b" if path.exists() else "wb") as out:
            out.seek(job["offset"])
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        job["offset"]+=len(data)
        if job["offset"]==job["total"]:
            job["state"]="排队中"
        put(db,"job",job)
    if job["state"]=="排队中":
        executor.submit(process,jid)
    return dict(offset=job["offset"],state=job["state"])


def uploaded(job):
    with (PART/job["id"]).open("rb") as stream:
        for item in job["files"]:
            if item["name"].lower().endswith(".zip"):
                if len(job["files"])!=1:
                    raise ValueError("ZIP 请单独上传")
                if hashlib.file_digest(stream,"sha256").hexdigest()!=item["sha"]:
                    raise ValueError("ZIP 校验失败")
                yield from unzip(PART/job["id"])
            else:
                if item["size"]>32*M:
                    raise ValueError("单文件超限")
                data=stream.read(item["size"])
                if sha(data)!=item["sha"]:
                    raise ValueError("文件校验失败")
                yield item["name"],data


def process(jid):
    with closing(connect()) as db:
        def progress(**changes):
            with db:
                db.execute("BEGIN IMMEDIATE")
                job=get(db,"job",jid)
                if job["state"] not in ("排队中","识别中"):
                    return None
                job.update(changes)
                return put(db,"job",job)
        job=progress(state="识别中")
        if not job:
            return
        results=[]
        try:
            start=time.monotonic()
            for args in groups(uploaded(job)):
                if time.monotonic()-start>300 or len(results)>=200:
                    raise ValueError("批次处理超限，请拆分")
                item=dict(id=uid(),name=args[0]+"/"+args[1])
                try:
                    item.update(parse(*args,save_asset,specs(),job["files"][0]["name"] if len(job["files"])==1 else ""))
                    item["duplicate"]=find_duplicate(db,item)
                except Exception as e:
                    item["error"]=str(e)[:150] if type(e)==ValueError else "格式损坏或含不安全内容"
                results.append(item)
                if not progress(items=results):
                    return
            if not results:
                raise ValueError("未找到可导入资料")
            progress(state="待确认",elapsed=round(time.monotonic()-start,2))
        except Exception as e:
            progress(state="失败",error=str(e)[:150] if type(e)==ValueError else "压缩包或图集损坏")


@app.get(BASE+"/jobs")
def jobs():
    role(1)
    with closing(connect()) as db:
        return dict(items=[j for j in all_docs(db,"job") if j["owner"]==g.actor and j["state"]!="已取消"][:30])


@app.post(BASE+"/jobs/<jid>")
def control(jid):
    def change(db,d):
        job=own(db,jid)
        check(not any(i.get("fit_id") for i in job["items"]) and job["state"]!="已取消",409)
        job["state"]={"cancel":"已取消","pause":"已暂停","resume":"排队中" if job["offset"]==job["total"] else "上传中"}[d["action"]]
        job.pop("error",None)
        return put(db,"job",job)
    job=mutate(1,"上传控制",change)
    if job["state"]=="排队中":
        executor.submit(process,jid)
    return job

def version(f,key=None):
    return next((v for v in f["versions"] if v["id"]==(key or f["current"])),None) or abort(404,"版本不存在")


def effective(f,m):
    return f["override"] if f["override"] is not None else m["links"]


def summary(f,m,detail=False):
    v=version(f)
    links=effective(f,m)
    d=vehicle(links[0]["vehicle_id"]) if links else {}
    result={k:v for k,v in f.items() if k not in ("versions","override")}
    result.update(cloth=v["meta"].get("cloth_object") or f["cloth"],links=links,exception=f["override"] is not None,model_rev=m["rev"],vehicle=d,
                  model_name=m["name"],aliases=m["aliases"],thumbs=v["thumbs"],version_count=len(f["versions"]),
                  pending=not d or not v["complete"] or f.get("review",False),market=d.get("market",f["market"]))
    if detail:
        result.update(versions=f["versions"],model=m)
    return result


def find_duplicate(db,item):
    meta=item["meta"]
    return next((f["id"] for f in all_docs(db,"fit") if not f["deleted"] and
                 cloth_base(f["cloth"])==cloth_base(meta["cloth_object"]) and f["size"]==item["size"] and f["series"]==item["series"] and
                 version(f)["meta"]["vehicle_object"]==meta["vehicle_object"] and
                 version(f)["assets"]==item["assets"]),"")


def pattern(data):
    key=data.get("pattern_id","")
    if not key:
        return dict(pattern_id="",edition="",category=data.get("category","实验"))
    p=next((r for r in patterns() if r["id"]==key),None)
    check(p and p["edition"]==data.get("edition"),409,"版型或图纸版本失效")
    return dict(pattern_id=key,edition=p["edition"],category=p["category"])


def validate_links(data):
    g.version=data["source_version"]
    check(data.get("source_version")==specs().version,409,"规格来源已更新，请重查候选")
    links=[]
    for link in data["links"]:
        vid=link["vehicle_id"]
        v=vehicle(vid,True)
        check(link["type"] in ("精确模拟","同代参考","相似参考") and str(link["basis"]).strip())
        check(vid not in [r["vehicle_id"] for r in links])
        links.append(dict(vehicle_id=vid,type=link["type"],basis=link["basis"],snapshot=v,actor=g.actor,since=now()))
    return links


def make_model(db,item,data):
    meta=item["meta"]
    fingerprint=meta.get("geometry_sha256")
    key=data.get("model_id") or meta.get("model_asset_id")
    candidates=[]
    if key:
        candidates=[m for m in all_docs(db,"model") if key in (m["id"],m["external"]) and not data.get("split")]
    elif fingerprint and re.fullmatch("[0-9a-f]{64}",fingerprint) and meta.get("fingerprint_version") and meta.get("vehicle_dimensions_mm"):
        candidates=[m for m in all_docs(db,"model") if m["fingerprint"]==fingerprint]
    if len(candidates)==1 and not data.get("split"):
        model=candidates[0]
        if (model["dimensions"]==meta.get("vehicle_dimensions_mm") and model["fingerprint"]==fingerprint and
            model["algorithm"]==meta.get("fingerprint_version") and model["cloth_only"]==bool(meta.get("cloth_only")) and
            model["unit"]==meta.get("unit","mm") and
            re.sub(r"\.\d{3,}$","",model["name"])==re.sub(r"\.\d{3,}$","",meta["vehicle_object"])):
            if meta["vehicle_object"] not in model["aliases"]:
                model["aliases"].append(meta["vehicle_object"])
            return bump(db,"model",model)
    if candidates:
        item["warnings"].append("指纹、名称或尺寸冲突，独立待核")
        item["recognition"]["state"]="冲突"
    return put(db,"model",dict(id=uid(),name=meta["vehicle_object"],aliases=[meta["vehicle_object"]],
                dimensions=meta.get("vehicle_dimensions_mm"),fingerprint=fingerprint,algorithm=meta.get("fingerprint_version"),
                unit=meta.get("unit","mm"),external=meta.get("model_asset_id"),cloth_only=bool(meta.get("cloth_only")),
                links=[],rev=1,history=[],created=now()))


@app.post(BASE)
def create_fit():
    def create(db,data):
        job=own(db,data["job"])
        check(job["state"] in ("待确认","完成"),409)
        item=next((i for i in job["items"] if i["id"]==data["item"]),None)
        check(item and not item.get("error"))
        if item.get("fit_id"):
            return dict(id=item["fit_id"],reused=True)
        meta=item["meta"]
        assignment=pattern(data)
        size=data.get("size",item["size"])
        series=data.get("series",item["series"])
        dup=find_duplicate(db,dict(item,size=size,series=series))
        if dup and get(db,"fit",dup)["pattern_id"]!=assignment["pattern_id"]:
            dup=""
        target=data.get("fit_id") or dup
        mode=data.get("mode","skip")
        if target and mode=="skip":
            item.update(fit_id=target,reused=True)
            put(db,"job",job)
            return dict(id=target,reused=True)
        if target:
            f=get(db,"fit",target)
            revision(f,data)
            m=get(db,"model",f["model_id"])
            check(not f["deleted"] and f["size"]==size and f["series"]==series and cloth_base(f["cloth"])==cloth_base(meta["cloth_object"])
                  and meta["vehicle_object"] in m["aliases"] and assignment["pattern_id"]==f["pattern_id"]
                  and m["dimensions"]==meta.get("vehicle_dimensions_mm") and m["fingerprint"]==meta.get("geometry_sha256"),
                  409,"版本与组合不符，需另建记录")
        else:
            m=make_model(db,item,data)
            f=dict(id=uid(),model_id=m["id"],cloth=meta["cloth_object"],size=size,series=series,
                   system=data.get("system","待核"),market=data.get("market","US"),versions=[],override=None,
                   rating="待评估",road_status="未验证",road_evidence="",note=data.get("note",""),
                   deleted=False,rev=0,history=[],**assignment)
        if data.get("links"):
            role(2)
            check(not target and not m["cloth_only"])
            verified=validate_links(data)
            if not m["links"] and m["rev"]==1:
                m["links"]=verified
                bump(db,"model",m)
            else:
                f["override"]=verified
        links=effective(f,m)
        v=dict(id=uid(),created=now(),change=data.get("change",""),snapshot=[vehicle(r["vehicle_id"]) for r in links],
               **{k:item[k] for k in ("meta","assets","thumbs","complete","warnings","recognition","size","series")})
        f["versions"].append(v)
        if not target or mode=="current":
            check(not target or v["complete"],409,"缺图不能替换当前版本")
            f["current"]=v["id"]
        f["review"]=bool(target and mode!="current") or item["recognition"]["state"]=="冲突"
        bump(db,"fit",f)
        item["fit_id"]=f["id"]
        if all(i.get("fit_id") or i.get("error") for i in job["items"]):
            job["state"]="完成"
        put(db,"job",job)
        return summary(f,m)
    return mutate(1,"导入模拟版本",create)


@app.get(BASE+"/<fid>")
def detail(fid):
    with closing(connect()) as db:
        f=get(db,"fit",fid)
        if f["deleted"]:
            role(1)
        return summary(f,get(db,"model",f["model_id"]),True)


@app.route(BASE+"/<fid>",methods=["PATCH","DELETE"])
@app.post(BASE+"/<fid>/restore")
def edit(fid):
    def save(db,data):
        f=get(db,"fit",fid)
        revision(f,data)
        if request.method=="DELETE":
            role(2)
            f["deleted"]=True
        elif request.path.endswith("/restore"):
            role(2)
            f["deleted"]=False
        else:
            if "current" in data:
                check(version(f,data["current"])["complete"],409,"缺图不能替换展示版")
                f.update(current=data["current"],review=False)
            if "pattern_id" in data:
                f.update(pattern(data))
            if "review" in data:
                role(2)
            for key in ("note","rating","road_status","road_evidence","system","series","size","review"):
                if key in data:
                    f[key]=data[key]
            check(f["rating"] in "待评估 合适 偏紧 偏松 过短 过长 局部问题 模拟异常".split())
            check(f["road_status"]=="未验证" or f["road_evidence"])
        bump(db,"fit",f)
        return summary(f,get(db,"model",f["model_id"]))
    return mutate(1,"编辑/回收/恢复",save)


@app.post(BASE+"/models/<mid>/impact")
@app.post(BASE+"/models/<mid>/links")
def correct(mid,transaction=None):
    role(2)
    def apply(db,data):
        model=get(db,"model",mid)
        check(not model["cloth_only"],409,"仅布料不能关联")
        fits=[f for f in all_docs(db,"fit") if f["model_id"]==mid]
        f=next((r for r in fits if r["id"]==data["fit_id"]),None)
        check(f and not f["deleted"],409)
        check(data["scope"] in ("fit","model"))
        single=data["scope"]=="fit"
        target=f if single else model
        field="override" if single else "links"
        revision(target,data)
        check(data["reason"].strip(),400,"请填写依据")
        links=validate_links(data)
        undo=data.get("undo")
        if undo:
            check(target["history"],409,"无可撤销记录")
            previous=target["history"][-1]
            oldlinks=previous["links"]
            links=None if oldlinks is None else validate_links(dict(data,links=oldlinks))
        rows=[]
        exceptions=[]
        for r in fits:
            if single and r["id"]!=f["id"]:
                continue
            if not single and r["override"] is not None:
                exceptions.append(r["id"])
                if not data.get("replace"):
                    continue
            before=effective(r,model)
            after=model["links"] if links is None else links
            rows.append(dict(id=r["id"],rev=r["rev"],series=r["series"],pattern=r["pattern_id"],size=r["size"],
                             deleted=r["deleted"],old=[vehicle(x["vehicle_id"]) for x in before],
                             new=[vehicle(x["vehicle_id"]) for x in after]))
        token=sha(dump([mid,model["rev"],rows,exceptions,data["scope"],data["reason"],data["links"],bool(undo)]).encode())
        result=dict(rows=rows,exceptions=exceptions,token=token,count=len(rows),rev=target["rev"])
        if request.path.endswith("/impact"):
            return result
        check(token==data.get("token"),409,"影响范围已变化，请重新预览")
        check(rows or not single,409)
        target["history"].append(dict(links=target[field],actor=g.actor,time=now(),reason=data["reason"],
                                      overrides={r["id"]:r["override"] for r in fits if not single and data.get("replace") and r["override"] is not None}))
        target[field]=links
        if not single:
            for r in fits:
                if r["id"] in [x["id"] for x in rows]:
                    remember(r)
                    r["override"]=previous["overrides"].get(r["id"]) if undo else None
                    bump(db,"fit",r)
        bump(db,"fit" if single else "model",target)
        return dict(result,rev=target["rev"],links=links)
    if transaction:
        return apply(*transaction)
    if request.path.endswith("/impact"):
        g.before=[]
        with closing(connect()) as db:
            db.execute("BEGIN")
            return apply(db,request.get_json())
    return mutate(2,"规格校正",apply)


@app.post(BASE+"/corrections")
def batch_correct():
    def change(db,data):
        changes=data["changes"]
        check(1<=len(changes)<=100)
        check(len(changes)==1 or all(c["body"]["scope"]=="fit" for c in changes))
        return dict(items=[correct(c["mid"],(db,c["body"])) for c in changes])
    return mutate(2,"批量规格校正",change)


@app.post(BASE+"/models/<mid>/recognitions")
def recognize(mid):
    def save(db,d):
        m=get(db,"model",mid)
        revision(m,d)
        f=get(db,"fit",d["fit_id"])
        check(f["model_id"]==mid)
        m.setdefault("recognitions",[]).append(identify(version(f)["meta"],specs()))
        return bump(db,"model",m)
    return mutate(1,"重新识别",save)


@app.get(BASE+"/audit")
def audit():
    role(2)
    with closing(connect()) as db:
        return dict(items=[dict(seq=n,time=t,actor=a,action=k,reason=r) for n,t,a,k,r in db.execute(
            "SELECT seq,stamp,actor,action,reason FROM audit WHERE instr(before,?) OR instr(after,?) ORDER BY seq DESC LIMIT 100",
            (request.args["id"],)*2)])


@app.get(BASE)
@app.get(BASE+"/models")
@app.get(BASE+"/statistics")
@app.post(BASE+"/resolve")
def listing():
    q=request.get_json() if request.method=="POST" else dict(request.args)
    offset,limit=int(q.pop("offset",0)),int(q.pop("limit",36))
    check(0<=offset and 1<=limit<=500)
    trash=q.get("view")=="trash"
    if trash:
        role(1)
    ids=set(q.get("vehicle_ids",[]))
    if q.get("vehicle_id"):
        ids.add(q["vehicle_id"])
    items=[]
    directory={}
    vehicles=set()
    filters={k:set() for k in ("market","series","category","make","year","rating","size")}
    with closing(connect()) as db:
        db.execute("BEGIN")
        models={m["id"]:m for m in all_docs(db,"model")}
        for f in all_docs(db,"fit"):
            if trash!=f["deleted"]:
                continue
            d=summary(f,models[f["model_id"]])
            v=d["vehicle"]
            d.update(make=v.get("make",""),year=str(v.get("year","")),model=v.get("model",""))
            if q.get("view")=="pending" and not d["pending"]:
                continue
            active=[l for l in d["links"] if (not ids or l["vehicle_id"] in ids) and
                    (not q.get("type") or l["type"]==q["type"]) and vehicle(l["vehicle_id"])]
            if (ids or q.get("type")) and not active:
                continue
            if ids:
                d["vehicle"]=vehicle(active[0]["vehicle_id"])
                d["relation"]=active[0]["type"]
            if q.get("store"):
                store=q["store"]
                shelves=specs().shelves.get(store,[])
                pairs=[r for r in shelves if r["匹配尺码"]==d["size"] and (not q.get("shipping") or q["shipping"]==r["发货尺码"])]
                if not pairs:
                    continue
                d["shelf"]=pairs
            if q.get("q") and not all(t in dump([d["cloth"],d["model_name"],d["aliases"],d["vehicle"],d["size"],d["series"],d["pattern_id"],d["note"]]).casefold() for t in q["q"].casefold().split()):
                continue
            for k in filters:
                if d[k]:
                    filters[k].add(d[k])
            if any(q.get(k) and q[k]!=d[k] for k in list(filters)+["pattern_id","edition","model_id"]):
                continue
            label={"vehicle":" ".join([d["make"],d["model"]]).strip() or d["model_name"],"pattern":d["pattern_id"]}.get(q.get("group"),d["size"]) or "待核"
            directory[label]=directory.get(label,0)+1
            if q.get("label") and label!=q["label"]:
                continue
            vehicles.update(l["vehicle_id"] for l in active if l["type"]=="精确模拟")
            items.append(d)
    stats=dict(fits=len(items),vehicles=len(vehicles),versions=len({d["current"] for d in items}),
               pending=sum(d["pending"] for d in items),rated=sum(d["rating"]!="待评估" for d in items))
    if q.get("view")=="models" or request.path.endswith("/models"):
        grouped={}
        for d in items:
            r=grouped.setdefault(d["model_id"],dict(d,count=0))
            r["count"]+=1
        items=list(grouped.values())
    return dict(items=items[offset:offset+limit],total=len(items),stats=stats,directory=directory,
                filters={k:sorted(v) for k,v in filters.items()},source_version=specs().version)


with closing(connect()) as db:
    for job in all_docs(db,"job"):
        if job["state"] in ("排队中","识别中"):
            executor.submit(process,job["id"])
