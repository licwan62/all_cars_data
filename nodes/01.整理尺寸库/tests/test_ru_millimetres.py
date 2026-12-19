import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "code"))
from build_pipeline import attach_ru_millimetres, apply_ru_evidence


def test_multiple_sources_preserve_whole_configuration_tuples(tmp_path):
    path = tmp_path / "dimensions.csv"
    path.write_text("match_key,length_mm,width_mm,height_mm,modification\n"
                    "one,5258,1974,1361,short\ntwo,5431,1966,1336,long\n", encoding="utf8")
    row = {"DIMENSION-ID": "group RU"}
    mapping = [{"来源ID": "RU|" + key, "DIMENSION-ID": "group RU"} for key in ["one", "two"]]
    attach_ru_millimetres([row], mapping, path)
    assert [row[c] for c in ("L-MM", "W-MM", "H-MM")] == ["5431", "1966", "1336"]
    assert json.loads(row["多配置原始毫米"]) == [
        [5258,1974,1361,[["RU|one","short"]]], [5431,1966,1336,[["RU|two","long"]]],
    ]


def test_verified_width_keeps_identity_and_updates_compatible_inches():
    row = {"DIMENSION-ID":"test RU", "W-MM":"2850", "多配置原始毫米":""}
    rule = {"尺寸ID":"test RU","原值":{"W-MM":"2850"},"修复值":{"W-MM":"1850"}}
    apply_ru_evidence([row], [rule])
    assert row["DIMENSION-ID"] == "test RU" and row["W-IN"] == "72.8"
    with pytest.raises(ValueError):
        apply_ru_evidence([row], [rule])


def test_configuration_override_splits_a_shared_tuple_and_checks_source(tmp_path):
    path = tmp_path / "dimensions.csv"
    header = "match_key,length_mm,width_mm,height_mm,modification\n"
    front = "axio,4400,1695,1460,2WD\n"
    four_wheel = "axio,4400,1695,1460,4WD\n"
    path.write_text(header + front + four_wheel, encoding="utf8")
    row = {"DIMENSION-ID": "Axio RU"}
    mapping = [{"来源ID": "RU|axio", "DIMENSION-ID": "Axio RU"}]
    rules = [{"尺寸ID": "Axio RU", "配置尺寸": [{
        "原配置": ["4WD"], "原毫米": [4400, 1695, 1460], "核实毫米": [4400, 1695, 1485],
        "其他核实毫米": [[4410, 1695, 1485]],
    }]}]

    attach_ru_millimetres([row], mapping, path, rules)
    assert row["H-MM"] == "1485"
    assert json.loads(row["多配置原始毫米"]) == [
        [4400, 1695, 1460, [["RU|axio", "2WD"]]],
        [4400, 1695, 1485, [["RU|axio", "4WD"]]],
        [4410, 1695, 1485, [["RU|axio", "4WD"]]],
    ]
    path.write_text(header + front + four_wheel.replace("1460", "1470"), encoding="utf8")
    with pytest.raises(ValueError, match="与上游毫米不一致"):
        attach_ru_millimetres([row], mapping, path, rules)
    path.write_text(header + front, encoding="utf8")
    with pytest.raises(ValueError, match="缺少上游记录"):
        attach_ru_millimetres([row], mapping, path, rules)


def test_ru_focus_and_corolla_evidence_matches_source_trims():
    rules_path = Path(__file__).resolve().parents[1] / "data/ru/已核尺寸与年份.json"
    rules = {r["尺寸ID"]: r for r in json.loads(rules_path.read_bytes())}
    focus = rules["Ford Focus Sedan 2007-2011 RU"]
    assert focus["原值"]["代际"] == "II Рестайлинг"
    assert focus["修复值"] == {"L-MM": "4481", "W-MM": "1839"}
    corolla = rules["Toyota Corolla Sedan 2000-2004 RU"]
    by_dimensions = {}
    for change in corolla["配置尺寸"]:
        for mm in [change["核实毫米"], *change.get("其他核实毫米", [])]:
            by_dimensions.setdefault(tuple(mm), set()).update(change["原配置"])
    assert by_dimensions == {
        (4385, 1710, 1470): {
            "1.4 AMT (97 hp)", "1.4 MT (97 hp)", "1.6 MT (110 hp)", "1.6 AT (110 hp)", "2.0d MT (90 hp)",
        },
        (4365, 1695, 1470): {
            "1.3 MT (88 hp)", "1.3 AT (88 hp)", "1.5 MT (110 hp)", "1.5 AT (110 hp)",
            "1.8 AT (136 hp)", "2.2d MT (79 hp)", "2.2d AT (79 hp)",
        },
        (4365, 1695, 1480): {"1.5 AT (105 hp) 4WD", "1.5 AT (110 hp) 4WD", "1.8 AT (136 hp) 4WD"},
        (4390, 1695, 1470): {"1.8 AT (132 hp)"},
        (4410, 1695, 1470): {"1.8 AT (132 hp)"},
        (4390, 1695, 1480): {"1.8 AT (125 hp) 4WD", "1.8 AT (136 hp) 4WD"},
        (4410, 1695, 1480): {
            "1.5 AT (105 hp) 4WD", "1.5 AT (110 hp) 4WD", "1.8 AT (125 hp) 4WD", "1.8 AT (136 hp) 4WD",
        },
        (4530, 1700, 1480): {"1.8 AT (130 hp)", "1.8 MT (130 hp)", "1.8 MT (132 hp)"},
    }
    assert "YEAR" not in corolla["修复值"]

    later_corolla = rules["Toyota Corolla Sedan 2003-2007 RU"]
    later_dimensions = {
        trim: {tuple(change["核实毫米"]), *map(tuple, change.get("其他核实毫米", []))}
        for change in later_corolla["配置尺寸"] for trim in change["原配置"]
    }
    assert later_dimensions["1.4 AMT (97 hp)"] == later_dimensions["1.4 MT (97 hp)"] == {(4410, 1710, 1470)}
    assert later_dimensions["1.8 AT (132 hp)"] == {(4390, 1695, 1470), (4410, 1695, 1470)}
    assert later_dimensions["1.8 MT (132 hp)"] == {(4530, 1700, 1480)}
    assert later_dimensions["1.8 AT (126 hp)"] == later_dimensions["1.8 MT (126 hp)"] == {
        (4530, 1700, 1480), (4530, 1700, 1485)
    }
    assert "YEAR" not in later_corolla["修复值"]


def test_doblo_same_trim_configuration_uses_source_curb_weight(tmp_path):
    rules_path = Path(__file__).resolve().parents[1] / "data/ru/已核尺寸与年份.json"
    ident = "Fiat Doblo MPV 2015-2022 RU"
    rule = next(r for r in json.loads(rules_path.read_bytes()) if r["尺寸ID"] == ident)
    rule["配置尺寸"] = [r for r in rule["配置尺寸"] if "原整备质量kg" in r]
    row = {"DIMENSION-ID": ident}
    mapping = [{"来源ID": f"RU|{key}", "DIMENSION-ID": ident} for key in ("petrol", "cng", "other")]
    path = tmp_path / "dimensions.csv"
    header = "match_key,length_mm,width_mm,height_mm,modification,weight_kg\n"
    def source_row(key, mass):
        return f"{key},4406,1832,1895,1.4 MT (120 hp),{mass}\n"

    petrol = source_row("petrol", 1415)
    cng = source_row("cng", 1540)
    unmatched = source_row("other", 1500)
    path.write_text(header + cng + unmatched + petrol, encoding="utf8")
    attach_ru_millimetres([row], mapping, path, [rule])
    assert [(h, [ref[0] for ref in refs]) for _, _, h, refs in json.loads(row["多配置原始毫米"])] == [
        (1845, ["RU|petrol"]), (1849, ["RU|cng"]),
        (1895, ["RU|other", "RU|petrol"]), (1899, ["RU|cng"]),
    ]

    path.write_text(header + petrol + unmatched, encoding="utf8")
    with pytest.raises(ValueError, match="缺少上游记录"):
        attach_ru_millimetres([row], mapping, path, [rule])

    generic = rule["配置尺寸"][0].copy()
    del generic["原整备质量kg"]
    rule["配置尺寸"].append(generic)
    with pytest.raises(ValueError, match="通用修复与按质量修复冲突"):
        attach_ru_millimetres([row], mapping, path, [rule])
