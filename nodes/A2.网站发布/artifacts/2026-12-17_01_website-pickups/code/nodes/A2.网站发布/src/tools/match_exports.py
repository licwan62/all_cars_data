"""Generate whole-table downloads from the same shards the viewer reads."""
import csv
import json
import re
from pathlib import Path


# Web table order across all vehicle kinds. Keep exact counts and millimetres.
EXPORT_COLUMNS = ("MAKE", "MODEL", "版本", "TYPE", "SHAPE", "YEAR", "CAB", "BED",
                  "销量合计", "市场潜力", "L-MM", "W-MM", "H-MM", "SIZE")


# Product Center and F1 read this fixed path independently of csv_exports.
SERVICE_COLUMNS = ("DIMENSION-ID", "MAKE", "MODEL", "YEAR", "TYPE", "CAB", "BED",
                   "BED-TYPE", "代际", "TRIM", "L-MM", "W-MM", "H-MM", "版本", "SHAPE",
                   "自动尺码", "规则ID", "匹配尺码", "OZON尺码", "发货尺码", "门数")


def write_csv(path, fields, records):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(records)


def build_exports(folder: Path):
    path = folder / "size-match-data.json"
    manifest = json.loads(path.read_bytes())
    for source in manifest["sources"]:
        name = source["name"]
        if not re.fullmatch(r"[\w-]+", name):
            raise ValueError(f"Invalid source name: {name}")
        rows = {"full": [], "compressed": []}
        for group in source["make_groups"]:
            shard = json.loads((folder / group["records_path"]).read_bytes())
            rows["full"].extend(r["values"] for r in shard["records"])
            rows["compressed"].extend(r["values"] for r in shard["compressed"])
        source["csv_exports"] = {}
        for mode, records in rows.items():
            full = mode == "full"
            expected = source["record_count" if full else "compressed_count"]
            if len(records) != expected:
                raise ValueError(f"{name}/{mode}: expected {expected}, got {len(records)}")
            fields = [key for key in EXPORT_COLUMNS
                      if any(row.get(key) is not None and str(row[key]).strip() for row in records)]
            filename = f"size-match-data-{name}-{mode}.csv"
            if full:
                required = {"DIMENSION-ID", "MAKE", "MODEL", "YEAR", "TYPE", "自动尺码", "规则ID"}
                if name == "TM":
                    required.add("匹配尺码")
                if not records or any(not r.get("DIMENSION-ID") or not required.issubset(r) for r in records):
                    raise ValueError(f"{name}: incomplete vehicle service data")
                columns = dict.fromkeys(SERVICE_COLUMNS)
                for row in records:
                    columns.update(row)
                write_csv(folder / filename, list(columns), records)
                filename = f"size-match-data-{name}-full-download.csv"
            write_csv(folder / filename, fields, records)
            source["csv_exports"][mode] = filename
    path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
