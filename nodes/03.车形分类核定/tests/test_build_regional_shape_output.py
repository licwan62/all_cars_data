from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("build_regional_shape_output", PROJECT / "code" / "build_regional_shape_output.py")
assert SPEC and SPEC.loader
module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(module)
RULES = json.loads((PROJECT / "data" / "区域车形代理规则.json").read_text(encoding="utf-8"))


def lib_row(record_id, structure, category, make="A", model="B", year="2010-2012", dims=("1", "2", "3"), generation=""):
    return {"DIMENSION-ID": record_id, "MAKE": make, "MODEL": model, "版本": "", "结构": structure, "代际": generation,
            "YEAR": year, "分类": category, "L-IN": dims[0], "W-IN": dims[1], "H-IN": dims[2]}


def shape_row(record_id, shape, status):
    return {"DIMENSION-ID": record_id, "COUNTRY": record_id.rsplit(" ", 1)[-1], "车形": shape, "处理状态": status}


def test_incompatible_inherited_shape_falls_back_to_proxy():
    source = [lib_row("A B Wagon 2010-2012 EU", "Wagon", "两厢车")]
    prior = [shape_row("A B Wagon 2010-2012 EU", "SD1", "区域缓存-同车型单一车形")]
    out = module.build(source, prior, [], RULES)["output"][0]
    assert (out["车形"], out["处理状态"]) == ("H0", module.PROXY_STATUS)


def test_van_only_keeps_van_shapes():
    source = [lib_row("A B Van 2010-2012 EU", "Van", "两厢车")]
    prior = [shape_row("A B Van 2010-2012 EU", "SU1", "区域缓存-同车型单一车形")]
    assert module.build(source, prior, [], RULES)["output"][0]["车形"] == "V0"


def test_compatible_shape_is_migrated_across_id_rename():
    old = lib_row("A B Eagle I 1980 SUV 2010-2012 EU", "SUV", "越野车", generation="I")
    new = lib_row("A B 1980 SUV 2010-2012 EU", "SUV", "越野车", generation="I")
    prior = [shape_row(old["DIMENSION-ID"], "SU2", "区域缓存-同车型单一车形")]
    out = module.build([new], prior, [old], RULES)["output"][0]
    assert (out["车形"], out["处理状态"]) == ("SU2", "区域缓存-同车型单一车形")


def test_us_rename_uses_explicit_migration_and_missing_us_fails():
    source = [lib_row("A B Wagon 2001 US", "Wagon", "两厢车")]
    prior = [shape_row("A B B Wagon 2001 US", "H2", "US核定")]
    out = module.build(source, prior, [], RULES, {"A B B Wagon 2001 US": "A B Wagon 2001 US"})["output"][0]
    assert out["车形"] == "H2"
    with pytest.raises(ValueError):
        module.build(source, prior, [], RULES)


def test_generic_shape_override_uses_boxy_priority_over_low_sport():
    source = [lib_row("Dodge Challenger Coupe 1970-1972 US", "Coupe", "跑车", make="Dodge", model="Challenger", generation="gen1")]
    prior = [shape_row(source[0]["DIMENSION-ID"], "dodge-challenger", "US核定")]
    overrides = {("dodge", "challenger", "gen1", "coupe"): "SD2"}
    out = module.build(source, prior, [], RULES, generic_overrides=overrides)["output"][0]
    assert (out["车形"], out["处理状态"]) == ("SD2", "US核定")


@pytest.mark.parametrize("structure,category,expected", [
    ("Liftback", "三厢车", "SD1"), ("Liftback", "两厢车", "H0"), ("Fastback", "跑车", "SD0"),
    ("Sattelschlepper", "", "V0"), ("SUV 5dr", "越野车", "SU1"),
])
def test_proxy_shapes(structure, category, expected):
    assert module.proxy_shape(lib_row("x", structure, category), RULES) == expected


def reference_rows(shapes, **overrides):
    rows = [{"车身号": shape, "前宽系数": "0.7", "后宽系数": "0.7", "弧长系数": "0.8", "周长系数": "0.9"} for shape in shapes]
    for row in rows:
        row.update(overrides.get(row["车身号"], {}))
    return rows


def test_reference_table_must_cover_allowed_shapes_with_numeric_coefficients():
    assert all(module.validate_reference(reference_rows(sorted(module.ALLOWED))).values())
    missing = module.validate_reference(reference_rows(sorted(module.ALLOWED - {"V1"})))
    assert not missing["reference_covers_allowed_shapes"]
    blank = module.validate_reference(reference_rows(sorted(module.ALLOWED), JP={"周长系数": ""}))
    assert not blank["reference_coefficients_numeric"]
    duplicate = module.validate_reference(reference_rows([*sorted(module.ALLOWED), "H0"]))
    assert not duplicate["reference_shapes_unique"]


def test_current_reference_data_passes_validation():
    assert all(module.validate_reference(module.read_rows(module.REFERENCE)).values())


def test_2027_gle_shape_overrides_cover_both_body_styles():
    overrides = module.read_generic_shape_overrides(module.GENERIC_SHAPE_OVERRIDES, RULES)
    assert overrides[("mercedes-benz", "gle-class", "gen2", "coupe")] == "SU1"
    assert overrides[("mercedes-benz", "gle-class", "gen2", "suv")] == "SU1"


def test_us_new_record_uses_shape_decision_and_conflict_fails():
    source = [lib_row("A B Coupe 2010-2012 US", "Coupe", "跑车"), lib_row("A B Coupe 2013 US", "Coupe", "跑车", year="2013")]
    prior = [shape_row("A B Coupe 2010-2012 US", "SD2", "US核定")]
    out = module.build(source, prior, [], RULES, us_decisions={"A B Coupe 2013 US": "SD2"})["output"]
    assert [(row["车形"], row["处理状态"]) for row in out] == [("SD2", "US核定"), ("SD2", "US核定")]
    with pytest.raises(ValueError, match="冲突"):
        module.build(source, prior, [], RULES, us_decisions={"A B Coupe 2010-2012 US": "SD0"})


def test_current_us_shape_decisions_are_valid():
    assert module.read_us_shape_decisions(module.US_SHAPE_DECISIONS)


@pytest.mark.parametrize("record_id,shape", [
    ("Land Rover Discovery SUV 2025 US", "SU1"),
    ("Land Rover Discovery SUV 2026 US", "SU1"),
    ("Mitsubishi Montero SUV 1998 US", "SU2"),
    ("Audi A6 allroad quattro Wagon 2026 US", "H2"),
    ("Buick Riviera Coupe 1995 US", "SD2"),
    ("Cadillac Eldorado Coupe 1994 US", "SD2"),
    ("Cadillac XTS Sedan 2013 US", "SD1"),
    ("Ford Thunderbird Coupe 1995 US", "SD0"),
    ("Mazda RX-8 Coupe 2004 US", "SD0"),
    ("Porsche Cayman Coupe 2008 US", "SD0"),
])
def test_researched_us_shapes_apply_only_to_the_stated_identity(record_id, shape):
    decisions = module.read_us_shape_decisions(module.US_SHAPE_DECISIONS)
    structure = next(value for value in ("SUV", "Wagon", "Coupe", "Sedan") if f" {value} " in record_id)
    category = {"SUV": "越野车", "Wagon": "两厢车", "Coupe": "跑车", "Sedan": "三厢车"}[structure]
    row = lib_row(record_id, structure, category)
    assert module.build([row], [], [], RULES, us_decisions=decisions)["output"][0]["车形"] == shape
    unreviewed = dict(row, **{"DIMENSION-ID": record_id.replace(" US", " variant US")})
    with pytest.raises(ValueError, match="缺少已核定车形"):
        module.build([unreviewed], [], [], RULES, us_decisions=decisions)


@pytest.mark.parametrize("make,model,generation,year,expected", [
    *(("Chevrolet", model, "gen1", "1960-1966", "P0")
      for model in ("C/K", "C10", "C20", "C30", "K10", "K20")),
    ("Chevrolet", "C10", "gen1", "1959", "P1"),
    ("Chevrolet", "C10", "gen1", "1967", "P1"),
    ("Chevrolet", "C10", "gen2", "1967", "P0"),
    ("Chevrolet", "C10", "gen3", "1977", "P0"),
    ("Ford", "F-100", "gen4", "1972", "P0"),
    ("Ford", "F-250/F-350 Super Duty", "gen4", "2017-2022", "P1"),
    ("Chevrolet", "Silverado 2500HD/3500HD", "", "2020-2026", "P1"),
    ("GMC", "Sierra 2500HD/3500HD", "", "2020-2026", "P1"),
])
def test_pickup_front_profile(make, model, generation, year, expected):
    vehicle = lib_row("test US", "Pickup", "皮卡", make=make, model=model, generation=generation, year=year)
    assert module.build([vehicle], [], [], RULES)["output"][0]["车形"] == expected
