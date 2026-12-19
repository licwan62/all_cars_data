"""Build shop sales facts and the US pickup catalogue for A2."""
import csv
import json
import sys
from pathlib import Path
from datetime import date, datetime

from openpyxl import load_workbook

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
sys.path.insert(0, str(ROOT / "lib"))
from artifact_batch import RunBatch, sha256
from node_paths import node_output


def sheet_rows(path):
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = iter(book.active.values)
        columns = next(rows)
        for number, values in enumerate(rows, 2):
            if any(v is not None for v in values):
                yield number, dict(zip(columns, values))
    finally:
        book.close()


def build(catalog, data):
    catalogue = []
    for values in catalog["rows"]:
        row = dict(zip(catalog["columns"], values))
        if row["结构"] == "Pickup":
            catalogue.append(dict(model=row["MAKE"] + " " + row["MODEL"], cab=row["CAB"],
                                  bed=row["BED"], years=row["YEAR"], id=row["DIMENSION-ID"]))
    path = data / "皮卡SKU对应.xlsx"
    if path.exists():
        rows = [r for _, r in sheet_rows(path)]
    else:
        with (data / "皮卡SKU对应.csv").open(encoding="utf-8-sig") as stream:
            rows = list(csv.DictReader(stream))
    mappings = {}
    for row in rows:
        key = row["店铺"], row["MSKU"]
        if key in mappings:
            raise ValueError(f"重复 MSKU 对应 {key}")
        mappings[key] = row
    facts = {}
    for path in sorted((data / "销量").glob("*.xlsx")):
        if path.name.startswith("~$"):
            continue
        for number, r in sheet_rows(path):
            day = r["时间"]
            if isinstance(day, datetime):
                day = day.date()
            day = date.fromisoformat(str(day)).isoformat()
            key = day, r["国家"], r["店铺"], r["ASIN"], r["MSKU"]
            quantity = float(r["销量"])
            if not quantity.is_integer() or quantity < 0 or not all(key):
                raise ValueError(f"{path.name}:{number} 销量或身份无效")
            mapping = mappings.get((r["店铺"], r["MSKU"]))
            title = str(r["标题"] or "")
            reason = ""
            if mapping is None or r["国家"] != "美国":
                reason = "未匹配美国皮卡 SKU"
            elif any(brand in title.casefold() for brand in ["ford", "chevrolet", "toyota", "nissan", "dodge", "honda", "jeep"]) and mapping["车型"].split()[0].lower() not in title.casefold() and "chevy" not in title.casefold():
                reason = "销售标题与登记品牌冲突"
            item = dict(day=day, country=key[1], store=key[2], asin=key[3], sku=key[4], localSku=str(r.get("SKU") or ""), units=int(quantity),
                        model="待匹配" if reason else mapping["车型"], cab="" if reason else mapping["CAB"],
                        bed="" if reason else str(mapping["BED"]), years="" if reason else str(mapping["适配年份"]),
                        bedType=(mapping or {}).get("货箱类别", "") if not reason else "",
                        fitment=(mapping or {}).get("销售规格", "") if not reason else "",
                        reason=reason, source=path.name, row=number)
            old = facts.get(key)
            if old and any(old[k] != item[k] for k in item if k not in ("source","row")):
                raise ValueError(f"重叠导出数值冲突 {key}")
            facts.setdefault(key, item)
    if not facts:
        raise ValueError("缺少销量明细")
    listing = [dict(model=r["车型"],cab=r["CAB"],bed=str(r["BED"]),years=str(r["适配年份"]),sku=r["MSKU"],bedType=r.get("货箱类别",""),fitment=r.get("销售规格","")) for r in rows]
    return dict(schema="vehicle-pipeline/pickup-sales-v1",catalog=catalogue,listings=listing,sales=list(facts.values()))


def main():
    nodes = {n["id"]: n for n in json.loads((ROOT / "pipeline.json").read_bytes())["nodes"]}
    node = nodes["sku-sales-bi"]
    entry, = node["inputs"]
    source = node_output(ROOT,nodes[entry["node"]]) / entry["file"]
    target = node_output(ROOT,node)
    data = PROJECT / "data"
    with RunBatch.create(PROJECT / "artifacts","pickup-sales",data) as batch:
        original = sha256(source)
        manifest = json.loads((node_output(ROOT,nodes[entry["node"]]) / "manifest.json").read_bytes())
        if not any(d["file"] == entry["file"] and d["sha256"] == original for d in manifest["deliverables"]):
            raise ValueError("A0 输入未通过发布校验")
        batch.input(source)
        result = build(json.loads(source.read_bytes()),data)
        if sha256(source) != original:
            raise ValueError("计算期间 A0 已变化")
        batch.output(node["outputs"][0]).write_text(json.dumps(result, ensure_ascii=False,separators=(",",":")),encoding="utf8")
        batch.finish({"status":"passed","rows":len(result["sales"]),"units":sum(r["units"] for r in result["sales"])}, publish_to=target)


if __name__ == "__main__":
    main()

