"""车形禁配按市场与尺寸 ID 生效，在剩余规则和当前货架中重选。"""
from pathlib import Path

import pandas as pd
import yaml

import pandas_analysis as analysis
from cover_shape_names import CHINESE_NAMES
from id_scheme import append_country_code
from shape_adjustment import MATCH_COLUMNS, SOURCE

CONFIG = Path(__file__).resolve().parents[1] / "data/车形尺码排除.yaml"


def policy():
    return yaml.safe_load(CONFIG.read_text(encoding="utf8"))


def restricted_rows(frame, region, excluded_shapes):
    if "SHAPE" in frame:
        shapes = frame["SHAPE"]
    else:
        source = analysis._read_csv(SOURCE)
        regional = source.loc[source["COUNTRY"].eq(region)].set_index("DIMENSION-ID", verify_integrity=True)
        keys = frame["DIMENSION-ID"].map(lambda key: append_country_code(key, region))
        shapes = keys.map(regional["SHAPE"])
    if shapes.isna().any() or shapes.eq("").any():
        raise ValueError(f"{region} 车形禁配缺少正式 SHAPE")
    return shapes.replace(CHINESE_NAMES).isin(excluded_shapes)


def rematch(frame, region, parameters, rules, mappings=None):
    config = policy()
    blocked = set(config["sizes"])
    size_key = "内部尺码" if "内部尺码" in rules else "尺码"
    available = set(rules[size_key].dropna()) - blocked
    if mappings is not None:
        blocked.update(match for match, ship in mappings if ship in config["sizes"])
        available &= {match for match, _ in mappings} - blocked
    affected = restricted_rows(frame, region, config["shapes"]) & (
        frame["自动尺码"].isin(blocked) | frame["候选"].isin(blocked))
    if not affected.any():
        return frame
    vehicles = frame.loc[affected].drop(columns=MATCH_COLUMNS).copy()
    matcher = analysis.SizeMatcher(parameters, rules, allowed_sizes=available)
    for spec in matcher.limits:
        vehicles[spec.source_column] = pd.to_numeric(vehicles[spec.source_column], errors="coerce")
    matches = matcher.apply(vehicles)
    unavailable = matches["自动尺码"].eq("无可用尺码")
    matches.loc[unavailable, "原因"] = matches.loc[unavailable, "原因"].map(
        lambda reason: "车形排除 4 系列" + (f"；{reason}" if pd.notna(reason) and reason else ""))
    result = frame.copy()
    for col in MATCH_COLUMNS:
        values = matches[col]
        if col in ("自动长度余量", "相差数值"):
            values = analysis._compact_number_column(values)
            result[col] = result[col].astype(object)
        if isinstance(result[col].dtype, pd.StringDtype):
            values = values.astype("string")
        result.loc[affected, col] = values
    return result
