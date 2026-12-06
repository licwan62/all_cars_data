import pandas as pd
import pytest

from generate_ru_full_table import match_ru_sizes
from pandas_analysis import SizeMatcher
from rule_identity import rule_ids
from shape_exclusions import policy, rematch


@pytest.mark.parametrize("size", ["4S", "4M", "4L", "4XL", "4XXL"])
@pytest.mark.parametrize("suffix", ["", "-0"])
def test_only_named_shapes_skip_entire_family_and_reselect(size, suffix):
    size += suffix
    parameters = pd.DataFrame([{"参数": "余量长容差", "值": 500}])
    rules = pd.DataFrame([
        {"尺码": name, "分类": "三厢车", "长上限": limit, "插片指数上限": 999}
        for name, limit in [(size, 4900), ("3XL", 5000)]
    ])
    vehicles = pd.DataFrame([
        {"DIMENSION-ID": str(i), "MAKE": "A", "MODEL": "B", "YEAR": "1940", "结构": "Sedan",
         "分类": "三厢车", "版本": "", "CAB": "", "L-MM": 4890, "插片指数": 50, "SHAPE": shape}
        for i, shape in enumerate(["古董车", "圆润翼子板车", "大型经典车"])
    ])
    base = SizeMatcher(parameters, rules).apply(vehicles)
    actual = rematch(base, "US", parameters, rules)
    assert actual["自动尺码"].tolist() == ["3XL", "3XL", size]
    assert actual["规则ID"].tolist() == list(rule_ids(rules).iloc[[1, 1, 0]])
    # Only shelf ships the otherwise eligible 3XL as a prohibited physical size.
    store = rematch(base, "US", parameters, rules, [(size, size), ("3XL", "4XL-0")])
    assert store["自动尺码"].tolist() == ["无可用尺码", "无可用尺码", size]
    assert store.iloc[:2]["规则ID"].eq("").all()
    assert store.iloc[:2]["原因"].str.contains("车形排除").all()


def test_ru_excludes_physical_size_and_preserves_alternative_shipment():
    rules = pd.DataFrame([
        {"亚马逊尺码": size, "OZON尺码": ozon, "发货尺码": ship, "分类": "三厢车",
         "长_mm": length, "宽_mm": 2000, "高_mm": 1800, "余量长上限_mm": 500}
        for size, ozon, ship, length in [("4XL-0", "4XL", "", 5500), ("3XXL", "7L", "XL", 5600)]
    ])
    vehicles = pd.DataFrame([{"分类":"三厢车", "L-MM":5450, "W-MM":1800, "H-MM":1500}] * 2)
    result = match_ru_sizes(vehicles, rules, {}, restricted=pd.Series([True,False]), blocked_sizes=policy()["sizes"])
    assert result["自动尺码"].tolist() == ["3XXL", "4XL-0"]
    assert result.iloc[0]["发货尺码"] == "XL"
