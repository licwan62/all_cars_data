"""Index the staged A2 data for read-only model and pattern suggestions."""
import json
import re
from pathlib import Path


def token(code):
    return re.sub(r'[\s_\-–—]+', '', str(code)).upper()


def size_candidate(code, sizes):
    same = [s for s in sizes if token(code) == token(s)]
    if len(same) == 1:
        return same[0], "同码"
    # Only suggest a nearby length within the very same size family.
    length = re.fullmatch(r'(.+)-(\d{3})', code)
    if length:
        close = [s for s in sizes if (m := re.fullmatch(r'(.+)-(\d{3})', s))
                 and token(m[1]) == token(length[1]) and abs(int(m[2]) - int(length[2])) <= 5]
        if len(close) == 1:
            return close[0], "相近"
    return "", ""


def install_catalog(site: Path):
    generated = site / "data/generated"
    source = json.loads((generated / "size-match-data.json").read_bytes())
    us = next(s for s in source["sources"] if s["name"] == "US")
    rules = json.loads((generated / "size-rules.json").read_bytes())["regions"]["US"]["rows"]
    sizes = sorted({r["尺码"] for r in rules if r.get("尺码")})
    makes, names, vehicles = {}, {}, {}
    for group in us["make_groups"]:
        make = group["make"]
        makes.setdefault(make, []).append(group["records_path"])
        records = json.loads((generated / group["records_path"]).read_bytes())["records"]
        for r in records:
            vehicles.setdefault((r["make"], r["model"]), []).append(r)
            names.setdefault((token(make), token(r["model"])), set()).add(r["model"])
    page = site / "custom-analysis.html"
    data = re.search(r'<script id="pattern-board-data"[^>]*>(.*?)</script>', page.read_text("utf8"), re.S) if page.is_file() else None
    patterns = []
    for r in json.loads(data[1]) if data else []:
        meta = r["fitment"]
        item = {"id": r["id"], "title": r["vehicle"], "years": meta["year_ranges"]}
        if r.get("thumbnail", "").startswith("assets/custom-patterns/"):
            item["preview"] = r["thumbnail"]
        item["dimensions"] = [meta.get("side_panel_length"), meta.get("side_panel_height")]
        if meta["year_status"] == "通用版型":
            code = meta["version"]
            item["code"] = code
            item["size"], item["basis"] = size_candidate(code, sizes)
        else:
            make, model = r["make"], r["model"]
            if meta.get("doors") == "2" and (token(make), token(model+" 2dr")) in names:
                model += " 2dr"
            matched = names.get((token(make), token(model)), set())
            if len(matched) == 1:
                item.update(make=make, model=next(iter(matched)), basis="同车系")
                # Only dimension rows matching this pattern's model, door count and known
                # years contribute reference sizes. These are not verified fitments.
                allowed = set(sizes)
                refs = set()
                for row in vehicles.get((make, item["model"]), []):
                    if row["size"] not in allowed:
                        continue
                    if item["years"] and not any(int(span["start"]) <= y <= int(span["end"])
                                                 for span in item["years"] for y in row["years"]):
                        continue
                    doors = re.search(r"([24])dr", row["model"]+" "+row["values"].get("版本", ""), re.I)
                    if meta.get("doors") and doors and str(meta["doors"]) != doors[1]:
                        continue
                    refs.add(row["size"])
                item["references"] = sorted(refs)
        patterns.append(item)
    obj = {"makes": makes, "sizes": sizes, "patterns": patterns}
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    (site / "assets/app/fit-catalog.js").write_text("window.FitCatalog="+text+";\n", "utf8", newline="\n")
