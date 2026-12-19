"""Compile the A2 evidence snapshot into a private-source-free web index."""
import csv
import json
import re
from collections import Counter


def year_list(scope):
    result = set()
    for part in scope.split("/"):
        if not re.fullmatch(r"(?:18|19|20)\d\d(?:-(?:18|19|20)\d\d)?", part):
            raise ValueError(f"Invalid photo coverage {part}")
        result.update(range(int(part[:4]), int(part[-4:]) + 1))
    return result


def compile_years(source):
    photos, pickups = {}, {}
    grouped = Counter()
    for row in csv.DictReader(source.open(encoding="utf-8-sig")):
        sha, year = row["SHA256"], int(row["图片年份"])
        if not re.fullmatch("[a-f0-9]{64}", sha) or not 1800 <= year <= 2099:
            raise ValueError(sha)
        scope = row["适用年段"]
        if year not in year_list(scope) and "同图年段不交" not in row["待核"]:
            raise ValueError(f"Year mismatch {sha}")
        label = row["依据"]
        if "同图年段不交" in row["待核"] or "线索年份不同" in row["待核"]:
            label = "待核"
        value = [year, label]
        if photos.setdefault(sha, value) != value:
            raise ValueError(f"Ambiguous photo year {sha}")
        grouped[sha] += 1
        if row["类别"] == "皮卡":
            key = ":".join(row["配置"].split(":")[:3])
            name = row["皮卡工作表标题"].split("(")[0].strip()
            name = name.replace("Chevy Silverado 25/3500HD 2020-2026 Crew SB","Chevrolet Silverado 2500HD/3500HD")
            if pickups.setdefault(key, [scope, name]) != [scope, name]:
                raise ValueError(f"Pickup scope conflict {key}")
    if not photos:
        raise ValueError("No photo labels")
    return {"photos": photos, "pickups": pickups}, sum(grouped.values())


def install_years(script, source):
    data, count = compile_years(source)
    marker = "/*PHOTO_YEAR_INDEX*/null"
    text = script.read_text("utf8")
    if text.count(marker) != 1:
        raise ValueError("Missing photo year index marker")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    script.write_text(text.replace(marker, payload), encoding="utf8", newline="\n")
    return {"links": count, "images": len(data["photos"]), "pickup_configs": len(data["pickups"])}
