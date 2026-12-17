"""Chevrolet US factory pickup models and their relationship to legacy size groups."""
import csv
import hashlib
import json
import re
from collections import defaultdict
from decimal import Decimal

from us_ck_inheritance import inherit_dimensions
from model_members import year_set
from id_scheme import append_country_code, dimension_id
from us_model_splits import fingerprint


INDEX_FIELDS = ["MAKE", "MODEL", "驱动", "代际", "阶段", "原厂目录已见车型年", "仅工程目录车型年", "有独立尺寸的车型年", "已收录配置数", "继承尺寸车型年", "正式覆盖车型年", "未覆盖车型年"]
MODEL_FIELDS = [
    "MAKE", "MODEL", "YEAR", "代际", "阶段", "驱动", "CAB", "BED", "箱型", "后轮", "版本",
    "原厂型号或系列原文", "L-IN", "W-IN", "H-IN", "尺寸口径", "核实范围", "来源", "资料页", "证据网址", "补充依据", "尺寸取得", "尺寸依据年", "尺寸依据ID", "配置依据", "正式DIMENSION-ID",
]
LINK_FIELDS = [
    "原DIMENSION-ID", "YEAR", "MODEL", "代际", "阶段", "原CAB", "原BED", "原后轮条件", "原驱动条件",
    "原版本", "核对结果", "原厂配置引用", "说明",
]


def model_index(facts):
    groups = defaultdict(list)
    for fact in facts:
        groups[fact["MODEL"]].append(fact)
    result = []
    for model, rows in sorted(groups.items()):
        documented = {r["YEAR"] for r in rows if not r["核实范围"].startswith("工程目录")}
        years = {r["YEAR"] for r in rows}
        covered = {r["YEAR"] for r in rows if r["正式DIMENSION-ID"]}
        direct = {r["YEAR"] for r in rows if r["尺寸取得"] == "当年资料"}
        inherited = {r["YEAR"] for r in rows if r["正式DIMENSION-ID"] and r["尺寸取得"] != "当年资料"}
        result.append(dict(zip(INDEX_FIELDS, [
            "Chevrolet", model, rows[0]["驱动"], ", ".join(sorted({r["代际"] for r in rows})),
            ", ".join(sorted({r["阶段"] for r in rows})), ", ".join(sorted(documented)),
            ", ".join(sorted(years - documented)), ", ".join(sorted(direct)),
            str(len(rows)), ", ".join(sorted(inherited)), ", ".join(sorted(covered)),
            ", ".join(sorted(years - covered)),
        ])))
    return result


def model_scope(model, year):
    if not re.fullmatch(r"[CKRV](?:10|20|30|1500|2500|3500)", model):
        raise ValueError(f"非 Chevrolet 原厂皮卡系列：{model}")
    if model[0] in "RV" and 1987 <= year <= 1991:
        return "gen3", "RV"
    if model[0] in "CK":
        if len(model) == 3 and 1960 <= year <= 1986:
            return ("gen1" if year <= 1966 else "gen2" if year <= 1972 else "gen3"), "CK"
        if len(model) == 5 and 1988 <= year <= 2000:
            return "gen4", "CK_CLASSIC" if year >= 1999 else "CK"
    raise ValueError(f"原厂型号与代际不一致：{year} {model}")


def dimension_record(fact):
    version = " ".join(x for x in (fact["版本"], fact["箱型"], fact["后轮"]) if x)
    row = {k: fact[k] for k in ("MAKE", "MODEL", "代际", "YEAR", "CAB", "BED", "L-IN", "W-IN", "H-IN")}
    row.update({
        "结构": "Pickup", "分类": "皮卡", "版本": version,
        "参考车型": f'{fact["YEAR"]} Chevrolet {fact["MODEL"]} {fact["CAB"]} {fact["BED"]} ft ({fact["原厂型号或系列原文"]})',
        "备注": "；".join(filter(None, [fact["尺寸口径"], f'{fact["来源"]} p.{fact["资料页"]}', fact["证据网址"], fact["补充依据"]])),
        "迭代状态": "独立车型尺寸，车宽口径待核" if fact["核实范围"] == "原厂配置及规格库补宽" else "可入库-原厂配置尺寸",
    })
    if fact.get("尺寸取得") not in (None, "当年资料"):
        row["迭代状态"] = fact["尺寸取得"] + "尺寸"
        row["备注"] = "；".join(filter(None, (fact["尺寸取得"], fact["尺寸依据ID"], fact.get("配置依据"), row["备注"])))
    row["DIMENSION-ID"] = append_country_code(dimension_id(row), "US")
    return row


def apply_ck_dimensions(rows, facts):
    result = [row for row in rows if (row["MAKE"], row["MODEL"]) != ("Chevrolet", "C/K")]
    identities = {r["DIMENSION-ID"] for r in result}
    for fact in facts:
        if not fact["正式DIMENSION-ID"]:
            continue
        row = dimension_record(fact)
        if row["DIMENSION-ID"] in identities:
            raise ValueError(f'C/K 独立尺寸身份冲突：{row["DIMENSION-ID"]}')
        identities.add(row["DIMENSION-ID"])
        result.append(row)
    return result


def build_ck_tables(rows, directory):
    rules = json.loads((directory / "sources.json").read_text(encoding="utf-8"))
    handbook = directory / "Chevrolet_CK_Model_Identification_Handbook.md"
    if hashlib.sha256(handbook.read_bytes().replace(b"\r\n", b"\n")).hexdigest() != rules["handbook_sha256_lf"]:
        raise ValueError("C/K 手册已变更，请复核型号规则")
    parents = [row for row in rows if (row["MAKE"], row["MODEL"]) == ("Chevrolet", "C/K")]
    if {r["DIMENSION-ID"]: fingerprint(r) for r in parents} != rules["parent_fingerprints"]:
        raise ValueError("C/K 组合尺寸行已变更，请复核拆分范围")
    facts, indexed, keys = [], defaultdict(list), set()
    with (directory / "factory_models.csv").open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            year, model = int(row["YEAR"]), row["MODEL"]
            gen, phase = model_scope(model, year)
            source = rules["sources"][row["来源"]]
            pages = [int(n) for n in row["资料页"].split(",")]
            if source["year"] != year or not all(1 <= n <= source["pages"] for n in pages):
                raise ValueError(f"车型年或目录页不符：{row}")
            key = (year, model, *(row[k] for k in ("CAB", "BED", "箱型", "后轮", "版本")))
            if key in keys or not row["原厂型号或系列原文"]:
                raise ValueError(f"重复配置或缺原厂名称：{key}")
            keys.add(key)
            dimensions = [row[k] for k in ("L-IN", "W-IN", "H-IN")]
            if any(dimensions) and (not row["尺寸口径"] or not all(
                v and Decimal(v).is_finite() and Decimal(v) > 0 for v in dimensions
            )):
                raise ValueError(f"独立尺寸缺值或缺少口径：{key}")
            if row["CAB"] not in {"", "Regular", "Extended", "Crew", "Bonus"} or row["BED"] not in {"", "6.5", "8", "8.5", "9"}:
                raise ValueError(f"不支持的驾驶室或货箱：{key}")
            if row["后轮"] not in {"", "SRW", "DRW"} or (row["BED"] and not row["CAB"]):
                raise ValueError(f"配置条件不完整：{key}")
            supplement = rules["sources"].get(source.get("supplement"))
            fact = {
                **row, "MAKE": "Chevrolet", "代际": gen, "阶段": phase, "驱动": "2WD" if model[0] in "CR" else "4WD",
                "核实范围": "工程目录配置，供售待核" if source.get("engineering_only")
                else "原厂配置及尺寸" if all(dimensions) else "原厂驾驶室及箱长" if row["BED"]
                else "原厂驾驶室" if row["CAB"] else "原厂皮卡型号",
                "证据网址": source["url"] if source.get("page_image") else source["url"] + "#page=" + str(pages[0]),
                "补充依据": f'{supplement["title"]} p.{source["supplement_pages"]} {supplement["url"]}#page=64' if supplement else "",
            }
            field_source = rules.get("field_sources", {}).get("/".join(row[k] for k in ("YEAR", "MODEL", "CAB", "BED")))
            if field_source:
                if Decimal(field_source["source_value"].split()[0]) != Decimal(row[field_source["field"]]):
                    raise ValueError("C/K 补充规格值与登记来源不一致")
                fact.update({"核实范围": "原厂配置及规格库补宽", "补充依据": field_source["name"] + " " + field_source["url"]})
            fact["正式DIMENSION-ID"] = ""
            if all(dimensions) and not source.get("engineering_only") and fact["CAB"] and fact["BED"]:
                fact["正式DIMENSION-ID"] = dimension_record(fact)["DIMENSION-ID"]
            facts.append(fact)
            indexed[year, gen, phase].append(fact)

    policy = json.loads((directory / "inheritance.json").read_bytes())
    facts = inherit_dimensions(facts, parents, policy, dimension_record)
    # Crosswalk checks below must use the original catalog configuration only.
    links = []
    for parent in sorted(parents, key=lambda r: r["DIMENSION-ID"]):
        audit = rules["parent_constraints"].get(parent["DIMENSION-ID"], {})
        wheel, drive = audit.get("rear_wheels", ""), audit.get("drive", "")
        for year in sorted(year_set(parent["YEAR"])):
            phase = "RV" if parent["版本"].startswith("R/V") else "CK_CLASSIC" if parent["代际"] == "gen4" and year >= 1999 else "CK"
            base = dict(zip(LINK_FIELDS[:10], [
                parent["DIMENSION-ID"], str(year), "", parent["代际"], phase, parent["CAB"], parent["BED"],
                wheel, drive, parent["版本"],
            ]))
            matches = defaultdict(list)
            for fact in indexed[year, parent["代际"], phase]:
                cab_matches = fact["CAB"] == parent["CAB"] or (audit.get("include_bonus") and fact["CAB"] == "Bonus")
                if not cab_matches or fact["BED"] != parent["BED"]:
                    continue
                if drive and fact["驱动"] != drive or wheel and fact["后轮"] and fact["后轮"] != wheel:
                    continue
                if parent["版本"] == "Longhorn" and fact["版本"] != "Longhorn":
                    continue
                if audit.get("series") and fact["MODEL"][1:] != audit["series"]:
                    continue
                matches[fact["MODEL"]].append(fact)
            if not matches:
                links.append({**base, "核对结果": "待核", "原厂配置引用": "",
                              "说明": "缺该车型年同代、同驾驶室、同箱长及适用条件的原厂记录。"})
            for model, group in sorted(matches.items()):
                exact = [r for r in group if not wheel or r["后轮"] == wheel]
                refs = sorted({f'{r["来源"]} p.{r["资料页"]} {r["原厂型号或系列原文"]} {r["CAB"]}' for r in exact or group})
                engineering = all(r["核实范围"].startswith("工程目录") for r in exact or group)
                status = "待核供售及后轮" if engineering and not exact else "待核供售" if engineering else "已核配置" if exact else "待核后轮"
                links.append({**base, "MODEL": model, "核对结果": status,
                              "原厂配置引用": " | ".join(refs),
                              "说明": "GM 工程目录有该配置，美国 Chevrolet 供售待核。" if engineering else
                              "按已列原厂配置关联，独立尺寸见型号表。" if exact else "驾驶室及箱长已核，缺该型号相同后轮的依据。"})
    return sorted(facts, key=lambda r: tuple(r[k] for k in ("MODEL", "YEAR", "CAB", "BED", "箱型", "后轮", "版本"))), links
