"""Apply year-specific US pickup lengths while preserving source-row lineage."""

from collections import defaultdict
from decimal import Decimal
from itertools import groupby

from id_scheme import append_country_code, dimension_id
from us_model_splits import MIGRATION_FIELDS
from us_pickup_replacements import years


def apply_length_audit(rows, audit):
    originals = {r["DIMENSION-ID"]: r for r in rows}
    coverage = defaultdict(set)
    groups = defaultdict(list)
    migrations = []
    for cell in audit:
        identity = cell["来源ID"]
        row = originals[identity]
        year = int(cell["YEAR"])
        if (year not in years(row["YEAR"]) or year in coverage[identity]
                or cell["旧L-IN"] != row["L-IN"] or not cell["依据"]):
            raise ValueError(f"车长核对与来源不符：{identity} / {year}")
        coverage[identity].add(year)
        if cell["处置"] == "未供售":
            migrations.append(dict(zip(MIGRATION_FIELDS, [
                identity, "", row["MODEL"], str(year), "该车型年取消此配置", cell["依据"],
            ])))
            continue
        if cell["处置"] != "采用":
            raise ValueError(f"未知车长裁决：{cell}")
        variants = [(row["版本"], cell["L-IN"])]
        if cell["F350独立长度"]:
            variants = [("F-250", cell["L-IN"]), ("F-350", cell["F350独立长度"])]
        for version, length in variants:
            if not Decimal(length).is_finite() or Decimal(length) <= 0:
                raise ValueError(f"无效车长：{cell}")
            key = (row["MAKE"], row["MODEL"], row["代际"], row["CAB"], row["BED"],
                   row["W-IN"], row["H-IN"], version, length)
            groups[key].append((year, row, cell))

    reviewed = {r["DIMENSION-ID"] for r in rows
                if r["MAKE"] == "Ford" and r["MODEL"] == "F-250/F-350 Super Duty"}
    if set(coverage) != reviewed or any(coverage[i] != years(originals[i]["YEAR"]) for i in reviewed):
        raise ValueError("Super Duty 逐年车长核对覆盖不完整")
    result = [r for r in rows if r["DIMENSION-ID"] not in reviewed]
    for key, atoms in groups.items():
        for _, block in groupby(enumerate(sorted(atoms, key=lambda a: a[0])),
                                key=lambda item: item[1][0] - item[0]):
            segment = [item for _, item in block]
            first, last = segment[0][0], segment[-1][0]
            span = str(first) if first == last else f"{first}-{last}"
            source = segment[0][1]
            version, length = key[-2:]
            updated = dict(source, YEAR=span, 版本=version)
            updated["L-IN"] = length
            identity = append_country_code(dimension_id(updated), "US")
            if identity == source["DIMENSION-ID"] and length == source["L-IN"]:
                result.append(source)
                continue
            updated["DIMENSION-ID"] = identity
            model = version + " Super Duty" if version in ("F-250", "F-350") else source["MODEL"]
            bed = "6.75" if source["BED"] == "6.8" else source["BED"]
            updated["参考车型"] = f'{span} Ford {model} {source["CAB"]} {bed} ft SRW'
            updated["备注"] = "美规原厂 Pickup 整车长；宽高沿用原尺寸组。逐年来源与驱动差异见 super_duty_lengths.csv。"
            if version == "F-250":
                updated["备注"] += " 驱动长度不同时 L-IN 取较长值。"
            result.append(updated)
            for old_id, group in groupby(segment, key=lambda item: item[1]["DIMENSION-ID"]):
                items = list(group)
                start, end = items[0][0], items[-1][0]
                applicable = str(start) if start == end else f"{start}-{end}"
                if old_id != identity:
                    migrations.append(dict(zip(MIGRATION_FIELDS, [
                        old_id, identity, model, applicable, "按美规原厂车长与供售年份拆分",
                        "|".join(dict.fromkeys(c["依据"] for _, _, c in items)),
                    ])))
    if len({r["DIMENSION-ID"] for r in result}) != len(result):
        raise ValueError("车长拆分后身份重复")
    return result, migrations
