"""Produce deterministic, offline-only F1 interfaces from the last verified ECS backup."""
import json
import sys
from pathlib import Path
from collections import Counter

NODE=Path(__file__).resolve().parents[1]
ROOT=NODE.parents[1]
sys.path.insert(0,str(ROOT/"lib"))
from artifact_batch import RunBatch
from json_interface import SCHEMA,dumps,load_table
from node_paths import node_output


def standard(assoc):
    if not assoc:
        return ("",)*9
    row=assoc[0]["snapshot"]
    def cm(key):
        n=row.get(key)
        return "" if n is None else format(float(n)/10,".10g")
    return (" ".join([row["make"],row["model"]]),row.get("version",""),row.get("body_type",""),
            row["cab_oem"],row["bed_label"],cm("length_mm"),cm("width_mm"),cm("height_mm"),assoc[0]["type"])


def tables(snap,markets,patterns,delivery=None):
    delivery=delivery or {}
    output={}
    def sheet(name,cols):
        rows=[]
        output[name+".json"]={"schema":SCHEMA,"columns":cols.split(),"rows":rows}
        def insert(*args):
            if len(args)!=len(output[name+".json"]["columns"]):
                raise ValueError("列数不符")
            rows.append(["" if a is None else str(a) for a in args])
        return insert
    cases=sheet("套车效果索引","案例ID 模型ID 原始车体 布料 系列 模拟尺码 尺码体系 版型ID 当前版本 评价 实车状态 实车证据 备注 修订号 已删除 标准车型 版本 车身 CAB BED 车长_cm 车宽_cm 车高_cm 关联类型")
    sizes=sheet("尺码关联","案例ID 模拟尺码 尺码体系 市场 车型ID 确认时推荐 当前本地推荐 规则ID")
    patterns_out=sheet("版型关联","案例ID 版型ID 图纸SHA256 类别")
    versions=sheet("版本记录","案例ID 版本ID 当前版 帧号 场景 导出时间 记录时间 原始尺码 资产SHA256 衍生图SHA256 识别证据 模拟快照 交接依据")
    pending=sheet("待核记录","案例ID 原因 原始依据")
    links={m:sheet(m+"/车型关联","案例ID 模型ID 车型ID DIMENSION-ID 年款 关联类型 来源版本 确认人 确认时间 依据") for m in markets}
    sheet("同步水位","快照时间 审计水位 库SHA256 案例数 资产数")(snap["at"],snap["watermark"],snap["database_sha256"],len(snap["fit"]),len(snap["assets"]))
    models={m["id"]:m for m in snap["model"]}
    pack=lambda v:json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(",",":"))
    counts=Counter()
    for f in snap["fit"]:
        fid=f["id"]
        m=models[f["model_id"]]
        active=[v for v in f["versions"] if v["id"]==f["current"]]
        if len(active)!=1:
            raise ValueError("当前版本不唯一")
        assoc=m["links"] if f["override"] is None else f["override"]
        cases(fid,m["id"],m["name"],active[0]["meta"].get("cloth_object") or f["cloth"],f["series"],f["size"],f["system"],f["pattern_id"],f["current"],f["rating"],f["road_status"],f["road_evidence"],f["note"],f["rev"],int(f["deleted"]),*standard(assoc))
        for v in f["versions"]:
            keys=list(v["assets"].values())+list(v["thumbs"].values())
            counts.update(keys)
            meta=v["meta"]
            versions(fid,v["id"],int(v==active[0]),meta.get("frame"),meta.get("scene"),meta.get("exported_at"),v["created"],v["size"],pack(v["assets"]),pack(v["thumbs"]),pack(v["recognition"]),pack(v["snapshot"]),pack(delivery.get(v["assets"].get("SVG"),{})))
        if f["deleted"]:
            continue
        if f["pattern_id"] and (f["pattern_id"],f["edition"]) in patterns:
            patterns_out(fid,f["pattern_id"],f["edition"],f["category"])
        else:
            pending(fid,"版型或版次待核",f["pattern_id"])
        if not active[0]["complete"]:
            pending(fid,"缺图或版本待核",pack(active[0]["warnings"]))
        if f["review"]:
            pending(fid,"案例待核",f["note"] or pack(active[0]["warnings"]))
        if not assoc:
            pending(fid,"未确认车型",m["name"])
            sizes(fid,f["size"],f["system"],f["market"],"","","","")
        for a in assoc:
            s=a["snapshot"]
            market,dim,year=s["market"],s["dimension_id"],s["year"]
            row=markets.get(market,{}).get(dim)
            span=list(map(int,row["YEAR"].split("-"))) if row else []
            if not span or not span[0]<=year<=span[-1] or any(row.get(k,"")!=s.get(field,"") for k,field in
                [("CAB","cab_oem"),("BED","bed_label"),("版本","version"),("MAKE","make"),("MODEL","model")]):
                pending(fid,"来源失效或规格冲突",pack(s))
                continue
            links[market](fid,m["id"],s["vehicle_id"],dim,year,a["type"],s["source_version"],a["actor"],a["since"],a["basis"])
            sizes(fid,f["size"],f["system"],market,s["vehicle_id"],s["auto_size"],row["自动尺码"],row["规则ID"])
    if any(snap["assets"][k]["refs"]!=count for k,count in counts.items()):
        raise ValueError("资产引用不符")
    return output


def main():
    nodes={n["id"]:n for n in json.loads((ROOT/"pipeline.json").read_bytes())["nodes"]}
    node=nodes["cover-fit-gallery"]
    with RunBatch.create(NODE/"artifacts","cover-fit-gallery",data_dir=NODE/"data") as batch:
        markets={}
        for entry in node["inputs"]:
            path=node_output(ROOT,nodes[entry["node"]])/entry["file"]
            batch.input(path,entry["node"]+"/"+entry["file"])
            if entry["node"]=="custom-analysis":
                patterns={(p["id"],p["edition"]) for p in json.loads(path.read_bytes())["items"]}
            else:
                t=load_table(path)
                markets[entry["file"][:2]]={r[0]:dict(zip(t["columns"],r)) for r in t["rows"]}
        snap=json.loads((NODE/"data/snapshot.json").read_bytes())
        data=tables(snap,markets,patterns,json.loads((NODE/"data/交接依据.json").read_bytes())["by_svg"])
        if set(data)!=set(node["outputs"]):
            raise ValueError("登记接口不一致")
        for name,table in data.items():
            batch.output(name).write_text(dumps(table),encoding="utf8",newline="\n")
        batch.finish(dict(status="passed",watermark=snap["watermark"],change="按 ECS 审计关联快照输出标准车型与厘米三维，按当前展示版本读取裁片名，保留原车体、历史版本及模拟尺码，区分参考、实车与待核依据"),publish_to=node_output(ROOT,node))


if __name__=="__main__":
    main()
