"""Use original dimensions only as anchors. Never propagate derived values twice."""

DIM = ("L-IN", "W-IN", "H-IN")
CONFIG = ("CAB", "BED", "箱型", "后轮", "版本")


def expand_catalog(rows, policy):
    """Resolve explicitly approved, incomplete catalog rows without bridging absent years."""
    for row in rows:
        if row["正式DIMENSION-ID"] or row["核实范围"].startswith("工程目录"):
            yield row
            continue
        rule = next((r for r in policy["配置承接"] if row["YEAR"] == r["年份"]
                     and row["MODEL"] in r["型号"] and not row["BED"]), None)
        if rule:
            matches = [r for r in rows if r["MODEL"] == row["MODEL"] and r["YEAR"] == rule["依据年"]
                       and r["代际"] == row["代际"] and r["阶段"] == row["阶段"]
                       and all(not row[k] or r[k] == row[k] for k in CONFIG)
                       and r["CAB"] and r["BED"] and not r["核实范围"].startswith("工程目录")]
            if not matches:
                raise ValueError(f"缺少同代配置依据：{row['MODEL']} {row['YEAR']}")
            for source in matches:
                yield {**row, **{k: source[k] for k in CONFIG},
                       "配置依据": f"{rule['说明']}；{source['来源']} p.{source['资料页']}"}
        else:
            yield row


def compatible(source, row):
    if any(source[k] != row[k] for k in ("MODEL", "代际", "阶段", "CAB", "BED", "版本")):
        return False
    if row["箱型"] and row["箱型"] != source["箱型"]:
        return False
    if row["后轮"] and row["后轮"] != source["后轮"]:
        return False
    # A dual-rear-wheel body is wider. Never use it for an unspecified truck.
    if source["后轮"] == "DRW" and row["后轮"] != "DRW":
        return False
    return True


def inherit_dimensions(rows, parents, policy, make_dimension):
    anchors = [r for r in rows if r["正式DIMENSION-ID"]]
    old = {r["DIMENSION-ID"]: r for r in parents}
    result = []
    for row in expand_catalog(rows, policy):
        row = dict(row)
        if row["正式DIMENSION-ID"]:
            row.update(尺寸取得="当年资料", 尺寸依据年=row["YEAR"], 尺寸依据ID=row["正式DIMENSION-ID"])
        elif not row["核实范围"].startswith("工程目录") and row["CAB"] and row["BED"]:
            matches = [r for r in anchors if compatible(r, row)]
            if matches:
                closest = min(abs(int(r["YEAR"]) - int(row["YEAR"])) for r in matches)
                nearest = [r for r in matches if abs(int(r["YEAR"]) - int(row["YEAR"])) == closest]
                if len({tuple(r[k] for k in DIM) for r in nearest}) != 1:
                    raise ValueError(f"同代等距尺寸冲突：{row['MODEL']} {row['YEAR']}")
                source = min(nearest, key=lambda r: r["YEAR"])
                row.update(尺寸取得="同代继承", 尺寸依据年=source["YEAR"], 尺寸依据ID=source["正式DIMENSION-ID"],
                           尺寸口径=source["尺寸口径"], 补充依据=source["证据网址"] + " " + source["补充依据"])
                row.update({k: source[k] for k in DIM})
            else:
                for rule in policy["专项依据"]:
                    if not (row["MODEL"] in rule["型号"] and rule["首年"] <= int(row["YEAR"]) <= rule["末年"]
                            and row["CAB"] == rule["驾驶室"] and row["BED"] == rule["货箱"]
                            and row["后轮"] in rule["后轮"] and row["版本"] in rule.get("版本", [""])):
                        continue
                    key = rule["来源ID"]
                    if key not in old and not any(a["正式DIMENSION-ID"] == key for a in anchors):
                        continue
                    source = old.get(key) or next(a for a in anchors if a["正式DIMENSION-ID"] == key)
                    if (source["代际"] != row["代际"] or source["BED"] != row["BED"]
                            or source["CAB"] != rule.get("来源驾驶室", row["CAB"])
                            or source["MODEL"] not in ("C/K", row["MODEL"])):
                        raise ValueError(f"承接车型或配置不符：{key}")
                    row.update(尺寸取得="同代组合参考" if key in old else "同规格继承",
                               尺寸依据年=source["YEAR"], 尺寸依据ID=key, 尺寸口径=rule["说明"],
                               补充依据=source.get("备注") or source.get("补充依据", ""))
                    row.update({k: source[k] for k in DIM})
                    break
            if row.get("尺寸取得"):
                row["正式DIMENSION-ID"] = make_dimension(row)["DIMENSION-ID"]
        if not row["正式DIMENSION-ID"]:
            row["尺寸取得"] = "待核"
        result.append(row)
    return result
