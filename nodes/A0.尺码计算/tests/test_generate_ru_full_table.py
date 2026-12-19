from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pandas as pd


PROJECT = Path(__file__).resolve().parents[1]
if str(PROJECT) not in sys.path:
    sys.path.insert(0, str(PROJECT))
SPEC = importlib.util.spec_from_file_location("generate_ru_full_table", PROJECT / "src" / "generate_ru_full_table.py")
assert SPEC and SPEC.loader
module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(module)


def test_ru_proxy_sales_come_from_sales_estimation_output():
    sales, audit = module.read_ru_proxy_sales()

    assert module.RU_SALES_PATH.parent.name == "output"
    assert len(sales) == 13617
    assert sales["DIMENSION-ID"].is_unique
    assert audit["sales_total"] == 297009
    assert audit["dimension_rows_with_positive_proxy_sales"] == 4050


def test_ru_full_base_uses_only_ru_dimensions_and_sales():
    dimensions = module.analysis._read_csv(module.RU_DIMENSIONS_PATH)
    sales, _ = module.read_ru_proxy_sales()

    result = module.build_ru_full_base(dimensions, sales)

    assert len(result) == 13617
    assert result["DIMENSION-ID"].str.endswith(" RU").all()
    assert result["尺寸组销量"].sum() == 297009
    model_totals = result.groupby(["MAKE", "MODEL", "结构"])["尺寸组销量"].transform("sum")
    assert result["车型销量"].eq(model_totals).all()


def test_ru_uses_source_mm_at_length_boundary():
    row = dict.fromkeys(["MAKE", "MODEL", "版本", "结构", "CAB", "BED", "代际", "YEAR", "分类"], "")
    row.update({"DIMENSION-ID": "boundary RU", "MAKE":"BMW", "MODEL":"3 серии", "结构":"Sedan",
                "L-MM":"4520", "W-MM":"1817", "H-MM":"1421",
                "L-IN":"178.0", "W-IN":"71.5", "H-IN":"55.9"})
    sales = pd.DataFrame([{"DIMENSION-ID":"boundary RU", "尺寸组销量":307}])
    result = module.build_ru_full_base(pd.DataFrame([row]), sales)
    assert result.loc[0, ["L-MM", "W-MM", "H-MM"]].tolist() == [4520, 1817, 1421]


def test_ru_matching_uses_per_size_length_margin():
    rules = pd.DataFrame(
        [
            {"亚马逊尺码": "紧身", "OZON尺码": "", "发货尺码": "", "分类": "两厢车", "长_mm": 3000, "宽_mm": 1800, "高_mm": 1800, "余量长上限_mm": 100},
            {"亚马逊尺码": "宽松", "OZON尺码": "", "发货尺码": "", "分类": "两厢车", "长_mm": 3300, "宽_mm": 1800, "高_mm": 1800, "余量长上限_mm": 635},
        ]
    )
    vehicles = pd.DataFrame([{"分类": "两厢车", "L-MM": 2800, "W-MM": 1600, "H-MM": 1600}])

    matched = module.match_ru_sizes(vehicles, rules, {"余量长容差": 635})

    assert matched.loc[0, "自动尺码"] == "宽松"


def test_ru_matching_prefers_smaller_cover_volume_over_shorter_length():
    rules = pd.DataFrame(
        [
            {"亚马逊尺码": "2L-200", "OZON尺码": "", "发货尺码": "", "分类": "两厢车", "长_mm": 4250, "宽_mm": 2100, "高_mm": 2000, "余量长上限_mm": 635},
            {"亚马逊尺码": "2L", "OZON尺码": "", "发货尺码": "", "分类": "两厢车", "长_mm": 4520, "宽_mm": 2100, "高_mm": 1780, "余量长上限_mm": 635},
        ]
    )
    vehicles = pd.DataFrame([{"分类": "两厢车", "L-MM": 4249, "W-MM": 1699, "H-MM": 1501}])

    matched = module.match_ru_sizes(vehicles, rules, {"余量长容差": 635})

    assert matched.loc[0, "自动尺码"] == "2L"


def test_ru_rule_ozon_mapping_matches_the_approved_size_labels():
    rules = module.read_rules(module.RULES_PATH)
    expected = {
        "2M": ("2XL", "L"), "2XL": ("5L", "XL"),
        "6L": ("3XXL-520-0", "XL"), "A": ("PK-S", ""),
        "3XXL": ("3XXL-550", "XLL"), "S": ("YM", "YM"),
        "XL": ("YXXL-525", "YXL"),
    }
    for ozon, (amazon, ship) in expected.items():
        row = rules.loc[rules["OZON尺码"].eq(ozon) & rules["亚马逊尺码"].eq(amazon)].iloc[0]
        assert row["发货尺码"] == ship

    # 1023：RU 独有 YS 尺码保留其 OZON 与发货尺码。
    for amazon, (ozon, ship) in {"YS-380": ("XS", "S"), "YS": ("S", "YM")}.items():
        row = rules.loc[rules["亚马逊尺码"].eq(amazon)].iloc[0]
        assert (row["OZON尺码"], row["发货尺码"]) == (ozon, ship)

    for ozon, amazon in {"5S": "5S", "5M": "5M"}.items():
        row = rules.loc[rules["OZON尺码"].eq(ozon)].iloc[0]
        assert (row["亚马逊尺码"], row["发货尺码"]) == (amazon, "")

    blank_ozon = rules.loc[rules["OZON尺码"].eq("")]
    assert set(blank_ozon["亚马逊尺码"]) == {"2S", "5XXL"}
    assert blank_ozon["发货尺码"].eq("").all()
