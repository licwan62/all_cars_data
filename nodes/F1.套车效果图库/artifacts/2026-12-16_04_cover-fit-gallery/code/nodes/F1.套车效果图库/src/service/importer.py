"""303 package reader. Only decoded raster previews are served inline."""
import base64
import hashlib
import io
import json
import re
import stat
import time
import tempfile
from pathlib import Path
import zipfile
from pathlib import PurePosixPath

from defusedxml.ElementTree import fromstring
from PIL import Image, ImageOps

ANGLES = "LEFT FRONT RIGHT REAR LEFT_FRONT_HIGH RIGHT_REAR_LOW".split()
EXTRA = ["VEHICLE_SIDE","VEHICLE_FRONT_3Q"]
M = 1024**2
META = "project scene cloth_object vehicle_object frame size_hint series_hint model_asset_id vehicle_id pattern_id vehicle_dimensions_mm wheelbase_mm bed_length_mm exported_at fingerprint fingerprint_version geometry_sha256 unit cloth_only settings".split()


def groups(files):
    with tempfile.TemporaryDirectory(prefix="f1-read-") as tmp:
        yield from spool(files,Path(tmp))


def spool(files,tmp):
    buckets, logs = {}, {}
    for index,(name, data) in enumerate(files):
        path = PurePosixPath(name)
        if path.is_absolute() or ".." in path.parts or "\\" in name or ":" in name or len(path.parts)>16:
            raise ValueError("包内路径不安全")
        if path.name=="progress.json" and len(data)<4*M:
            try:
                log=json.loads(data.decode("utf-8-sig"))
                if log.get("finished"):
                    for row in log["items"]:
                        if row["state"]=="success":
                            logs[row["folder"],row["cloth"]]=row
            except (KeyError,TypeError,ValueError,AttributeError):
                pass
        if any(re.search(r"^(\.|~|__MACOSX)|backup|\.bak|临时|备份|failed|\.tmp",part,re.I) for part in path.parts):
            continue
        if path.suffix.lower()==".zip":
            raise ValueError("不支持嵌套压缩包")
        if path.suffix.lower() not in (".png",".svg") and path.name!="metadata.json":
            continue
        folder = buckets.setdefault(str(path.parent),{})
        if path.name in folder:
            raise ValueError("包内同名文件重复")
        tmpfile=tmp/str(index)
        tmpfile.write_bytes(data)
        folder[path.name]=tmpfile
    for folder, files in buckets.items():
        atlases=[name for name in files if name.lower().endswith(".svg")]
        if len(atlases)>1:
            atlases=[n for n in atlases if "SIX_VIEWS" in n.upper()] or atlases
        for name in atlases or [""]:
            selected={k:v for k,v in files.items() if len(atlases)<=1 or k==name or k.startswith(name[:-4]+"_")}
            if sum(p.stat().st_size for p in selected.values())>64*M:
                raise ValueError("单件资料超限")
            yield folder,name,{k:p.read_bytes() for k,p in selected.items()},logs


def unzip(path):
    with zipfile.ZipFile(path) as z:
        infos=z.infolist()
        if len(infos)>2000 or sum(i.file_size for i in infos)>350*M:
            raise ValueError("压缩包超限")
        for info in infos:
            if stat.S_ISLNK(info.external_attr>>16) or info.file_size>32*M or info.file_size>max(M,info.compress_size*150):
                raise ValueError("超限或链接文件")
            if not info.is_dir():
                yield info.filename,z.read(info)


def raster(data):
    if len(data)>16*M or not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("需要 PNG")
    im=Image.open(io.BytesIO(data),formats=["PNG"])
    if im.width*im.height>14000000 or im.n_frames!=1:
        raise ValueError("PNG 像素或帧数超限")
    im.load()
    if "A" in im.getbands() or "transparency" in im.info:
        rgba=im.convert("RGBA")
        canvas=Image.new("RGB",im.size,"white")
        canvas.paste(rgba,mask=rgba.getchannel("A"))
        return canvas
    return im.convert("RGB")


def svg(data,files):
    if len(data)>32*M or b"<?xml-stylesheet" in data:
        raise ValueError("SVG 超限或含样式表")
    root=fromstring(data,forbid_dtd=True)
    local=lambda name:name.split("}")[-1]
    if local(root.tag)!="svg":
        raise ValueError("无效 SVG")
    labels,embedded=[],{}
    for index,e in enumerate(root.iter()):
        tag=local(e.tag)
        if index>15000 or tag not in "svg title desc g image text path rect line circle polyline polygon tspan".split():
            raise ValueError("不支持的 SVG 元素")
        if tag=="text" and e.text:
            labels.append(e.text)
        for k,v in e.attrib.items():
            key=local(k)
            if key=="href" and tag=="image":
                continue
            if key not in "fill font-weight viewBox stroke-width height x y d preserveAspectRatio font-size stroke width id stroke-dasharray font-family transform text-anchor rx ry r cx cy x1 x2 y1 y2 points opacity stroke-linecap stroke-linejoin fill-opacity".split() or re.search(r"url|javascript|https?:|//|@|\\",v,re.I):
                raise ValueError("不支持的 SVG 属性")
        if tag=="g" and e.get("id") in ANGLES+EXTRA:
            angle=e.get("id")
            images=e.findall(".//{*}image")
            if len(images)!=1 or angle in embedded:
                raise ValueError("视角重复或缺图 "+angle)
            href=images[0].get("{http://www.w3.org/1999/xlink}href",images[0].get("href",""))
            if href.startswith("data:image/png;base64,"):
                embedded[angle]=base64.b64decode(href.split(",",1)[1],validate=True)
            elif href in files and href.lower().endswith(".png"):
                embedded[angle]=files[href]
            else:
                raise ValueError("外部或未知图片引用")
    if len(root.findall(".//{*}image"))!=len(embedded):
        raise ValueError("无法确认图片视角")
    return labels,embedded


def identify(meta, catalog, adapter=None):
    start=time.monotonic()
    name=re.sub(r"\.\d{3,}$","",meta.get("vehicle_object","")).strip()
    result=dict(service="local/v1",source_version=catalog.version,query=name,candidates=[],calls=0,cost=0,
                state="待确认",evidence={k:v for k,v in meta.items() if k in META},warnings=[])
    if meta.get("cloth_only") or not name or re.search("collision|proxy|碰撞|仅布料",name,re.I):
        result["state"]="未识别"
        return result
    if adapter:
        result["calls"]=1
        try:
            result["suggestions"]=adapter(meta)
        except Exception:
            result["state"]="失败可重试"
    words=name.replace("_"," ").split()
    for n in range(len(words),0,-1):
        hint=" ".join(words[:n])
        if not re.search(r"[^\d\s.-]",hint):
            break
        page=catalog.search(dict(q=hint,market=meta.get("market","US"),limit=20))
        if page["total"]:
            result.update(query=hint,total=page["total"])
            break
    else:
        page=None
    for v in (page or {}).get("items",[]):
        fields={}
        dims=meta.get("vehicle_dimensions_mm")
        for index,key in enumerate(["length_mm","width_mm","height_mm","wheelbase_mm","bed_length_mm"]):
            raw=dims[index] if isinstance(dims,list) and index<min(3,len(dims)) else meta.get(key)
            if raw and v.get(key) and meta.get("unit","mm")=="mm":
                fields[key]=round(float(raw)-v[key],2)
        result["candidates"].append(dict(vehicle_id=v["vehicle_id"],delta_mm=fields,cab=v["cab_oem"],bed=v["bed_label"]))
    result["elapsed_ms"]=round((time.monotonic()-start)*1000)
    return result


def cloth_base(name):
    return re.sub(r"\.[0-9]{3,}\Z","",name)


def hail_size(*names):
    for name in names:
        match=re.match(r"([A-Z0-9]+(?:-[A-Z0-9]+)*)_HAIL(?=[_-]|$)",PurePosixPath(name).name,re.I)
        if match:
            return match[1].upper()
    return ""


def parse(folder,name,files,logs,save,catalog,archive=""):
    meta={}
    if "metadata.json" in files:
        info=json.loads(files["metadata.json"].decode("utf-8-sig"))
        meta={k:v for k,v in info.items() if k in META and v is not None}
        if "project" in meta:
            meta["project"]=meta["project"].replace("\\","/").split("/")[-1]
    labels,images=svg(files[name],files) if name else ([],{})
    warnings=[]
    for key,raw in files.items():
        if not key.lower().endswith(".png"):
            continue
        angle=next((a for a in EXTRA+ANGLES if re.search(r"(^|_)"+a+r"\.png$",key,re.I)),None)
        if angle:
            if angle in images and images[angle]!=raw:
                raise ValueError("外置与内嵌视角冲突 "+angle)
            images[angle]=raw
    if not images:
        raise ValueError("没有可验证的视角")
    cloth=labels[0] if labels else PurePosixPath(folder).name
    log=logs.get((PurePosixPath(folder).name,cloth),{})
    vehicle=log.get("vehicle") or (labels[1] if len(labels)>=3 and "帧" in labels[2] else "")
    frame=re.search(r"第\s*(\d+)\s*帧",str(labels[:4]))
    for k,v in dict(cloth_object=cloth,vehicle_object=vehicle,scene=log.get("scene",""),
                    frame=log.get("frame",int(frame[1]) if frame else "")).items():
        if meta.get(k) and v and str(meta[k])!=str(v):
            warnings.append(k+" 来源不一致")
        meta.setdefault(k,v)
    if "仅布料" in str(labels[:3]) or "仅布料" in str(meta["vehicle_object"]):
        meta["cloth_only"]=True
    match=re.match(r"PK-?(XXL|XL|L|M|S)(-\d+)?(?=_|$)",meta["cloth_object"],re.I)
    size=meta.get("size_hint") or meta.get("scene") or ("PK-"+match[1].upper()+(match[2] or "") if match else "")
    if not size:
        size=hail_size(cloth,name,folder,archive)
    missing=[a for a in ANGLES if a not in images]
    if missing:
        warnings.append("缺少 "+", ".join(missing))
    if "VEHICLE_SIDE" not in images:
        warnings.append("无裸车侧视，透显图有遮挡")
    assets={}
    if name:
        assets["SVG"]=save(files[name],"svg",None)
    thumbs={}
    board=Image.new("RGB",(2400,2400),"white")
    for angle,data in images.items():
        im=raster(data)
        assets[angle]=save(data,"png",im.size)
        if angle in ANGLES:
            i=ANGLES.index(angle)
            tile=ImageOps.contain(im,(1190,790))
            board.paste(tile,(i%2*1200+(1200-tile.width)//2,i//2*800+(800-tile.height)//2))
        im.thumbnail((460,280))
        buf=io.BytesIO()
        im.save(buf,"JPEG",quality=82)
        thumbs[angle]=save(buf.getvalue(),"jpg",im.size)
    buf=io.BytesIO()
    board.save(buf,"JPEG",quality=90)
    assets["ATLAS"]=save(buf.getvalue(),"jpg",board.size)
    recognition=identify(meta,catalog)
    recognition["visual_evidence"]={a:assets[a] for a in ("VEHICLE_SIDE","VEHICLE_FRONT_3Q","LEFT","LEFT_FRONT_HIGH") if a in assets}
    recognition["visibility"]="裸车" if "VEHICLE_SIDE" in assets else "透显遮挡"
    recognition["auto_link"]=False
    if any("不一致" in w for w in warnings):
        recognition["state"]="冲突"
    return dict(meta=meta,assets=assets,thumbs=thumbs,complete=not missing,warnings=warnings,
                size=size,series=meta.get("series_hint") or ("HAIL" if "HAIL" in cloth.upper() or hail_size(name,folder,archive) else ""),
                recognition=recognition)
