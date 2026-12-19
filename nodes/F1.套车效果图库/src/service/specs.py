"""Same immutable A2 release and product-center Catalog as the photo service."""
import csv
import hashlib
import json
import os
import re
import sys
import threading
from collections import Counter
from pathlib import Path

CENTER = Path(os.getenv("PRODUCT_CENTER", "/opt/product-center/current"))
sys.path.insert(0, str(CENTER))
from vehicles import Catalog

DATA = Path(os.getenv("CAR_DATA", "/srv/www/car/data/generated"))
FIELDS = "market make model year generation body_type doors version trim cab_oem bed_label bed_type".split()
LOCK = threading.Lock()
_current = None


def norm(value):
    return re.sub(r"[\W_]+", "", str(value).casefold())


def table(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return {r["DIMENSION-ID"]: {k:r[k] for k in ("自动尺码","规则ID","匹配尺码","OZON尺码","发货尺码","门数") if k in r}
                for r in csv.DictReader(stream)}


class Specs:
    def __init__(self, path, stamp):
        self.stamp = stamp
        self.origin = json.loads((path/"size-match-data.json").read_bytes())["origin"]
        self.catalog = Catalog(path, CENTER/"vehicle-migrations.json")
        entries, self.aliases, self.moves = self.catalog.snapshot()
        full = {m: table(path/f"size-match-data-{m}-full.csv") for m in ["US","EU","RU","TM"]}
        self.shelves = json.loads((path/"store-groups.json").read_bytes())["stores"]
        digest = hashlib.sha256()
        for file in sorted(path.glob("size-match-data-*-full.csv")) + [path/"store-groups.json", CENTER/"vehicles.py", CENTER/"vehicle-migrations.json"]:
            if file.exists():
                digest.update(file.read_bytes())
        self.version = self.origin["a0_version"] + "-" + digest.hexdigest()[:16]
        self.rows = []
        self.index = {}
        for key, entry in entries.items():
            market, start, end, values = entry
            d = self.catalog.detail(key, entry, start)
            row = full[market][d["dimension_id"]]
            tm = full["TM"].get(d["dimension_id"], {}) if market == "US" else {}
            doors = re.search(r"\b([23456])\s*(?:dr|doors?)\b", d["model"]+" "+d["version"], re.I)
            d.update(auto_size=row["自动尺码"], rule_id=row["规则ID"], doors=row.get("门数") or (doors[1] if doors else ""),
                     source_version=self.version, ozon=row.get("OZON尺码",""), shipping=row.get("发货尺码",""),
                     stores={"TM":{"matched":tm["匹配尺码"],"shipping":tm["自动尺码"],"rule_id":tm["规则ID"]}} if tm else {})
            self.index[key] = d
            text = norm(" ".join(str(d[k]) for k in FIELDS if k != "year"))
            self.rows.append((d, entry, key, text))
        self.rows.sort(key=lambda r: (r[0]["market"],r[0]["make"],r[0]["model"],r[0]["dimension_id"],r[2]))

    def get(self, vid):
        item = self.catalog.get(vid)
        source = self.moves.get(vid,vid)
        return dict(self.index[source.split("-")[0]], vehicle_id=vid, year=item["year"], migrated=vid in self.moves)

    def search(self, params, *, include=None, exclude=()):
        q = dict(params)
        start, limit = int(q.pop("offset",0)), int(q.pop("limit",30))
        target = q.pop("field", "")
        if start < 0 or not 1 <= limit <= 500 or (target and target not in FIELDS):
            raise ValueError("分页或字段无效")
        hint = re.sub(r"\.\d{3,}$","",q.pop("q","").strip())
        years = re.findall(r"(?<!\d)(?:19|20)\d\d(?!\d)",hint)
        terms = [norm(s) for s in hint.split() if s not in years and norm(s)]
        year = int(q.pop("year",0))
        lo, hi = (year,year) if year else (int(years[0]),int(years[-1])) if years else (1000,9999)
        if set(q) - set(FIELDS+["dimension_id","cab_normalized"]):
            raise ValueError("未知条件")
        filters = [(k,str(v).casefold()) for k,v in q.items() if v]
        facets = {k:Counter() for k in ([target] if target else FIELDS)}
        items, total = [], 0
        for d,entry,key,text in self.rows:
            left,right = max(lo,entry[1]),min(hi,entry[2])
            if left>right or any(term not in text for term in terms):
                continue
            if any(str(d[k]).casefold()!=v for k,v in filters):
                continue
            years=range(left,right+1)
            if include is not None or exclude:
                def eligible(y):
                    source=key+"-"+str(y)
                    vid=self.aliases.get(source,source)
                    return (include is None or vid in include) and vid not in exclude
                years=[y for y in years if eligible(y)]
                if not years:continue
            count = len(years)
            for field,values in facets.items():
                if field=="year":
                    values.update(years)
                elif d[field]:
                    values[d[field]] += count
            for y in years[max(0,start-total):max(0,start+limit-total)]:
                item = self.catalog.detail(key,entry,y)
                items.append(dict(d,year=y,vehicle_id=self.aliases.get(item["vehicle_id"], item["vehicle_id"])))
            total += count
        return dict(items=items,total=total,offset=start,limit=limit,source_version=self.version,origin=self.origin,
                    facets={key:dict(sorted(values.items())) for key,values in facets.items() if values})


def specs():
    global _current
    with LOCK:
        path = DATA.resolve()
        migrations = CENTER/"vehicle-migrations.json"
        stamp = (tuple((path/("size-match-data-"+m+"-full.csv")).stat().st_size for m in ("US","TM","RU","EU")),
                 path, migrations.stat().st_mtime_ns if migrations.exists() else None)
        if not _current or _current.stamp!=stamp:
            _current = Specs(path,stamp)
        return _current
