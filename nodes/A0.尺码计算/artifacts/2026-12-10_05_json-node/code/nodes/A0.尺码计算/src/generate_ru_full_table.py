#!/usr/bin/env python3
"""Generate the RU full-size table from the maintained RU dimensional rules."""

from __future__ import annotations

import csv
import json
import os
import re
import shutil
import sys
from datetime import date
from pathlib import Path

import pandas as pd

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SCRIPT_DIR.parent
WORKSPACE_ROOT = PROJECT_DIR.parents[1]
if str(WORKSPACE_ROOT / "lib") not in sys.path:
    sys.path.insert(0, str(WORKSPACE_ROOT / "lib"))

from artifact_batch import RunBatch
import data_layout
import output_layout as layout
import pandas_analysis as analysis
from rule_identity import rule_ids


SOURCE_DIR = WORKSPACE_ROOT / "nodes" / "02.分类结构审核" / "output"
RU_DIMENSIONS_PATH = SOURCE_DIR / "车型结构_RU.csv"
# RU 代理销量由上游 02.销量评估 按 DIMENSION-ID 汇总发布
RU_SALES_PATH = WORKSPACE_ROOT / "nodes" / "02.销量评估" / "output" / "RU代理销量.csv"
RULES_PATH = data_layout.current("RU").rules
PARAMETERS_PATH = data_layout.current("RU").parameters
OUTPUT_DIR = PROJECT_DIR / "output"
ARTIFACTS_DIR = PROJECT_DIR / "artifacts"

RULE_COLUMNS = ["亚马逊尺码", "OZON尺码", "发货尺码", "分类", "长_mm", "宽_mm", "高_mm"]
LENGTH_MARGIN_COLUMN = "余量长上限_mm"
DEFAULT_LENGTH_MARGIN_MM = 635.0
PARAMETER_NAMES = {"余量长容差"}


def _numeric(value: object) -> float:
    parsed = pd.to_numeric(str(value).strip(), errors="coerce")
    if pd.isna(parsed):
        raise analysis.DataContractError(f"规则数值无效：{value!r}")
    return float(parsed)


def read_parameters(path: Path) -> dict[str, float]:
    parameters = analysis._read_csv(path)
    analysis._require_columns(parameters, ["参数", "值"], "RU 尺码参数")
    values = {
        str(row["参数"]).strip(): _numeric(row["值"])
        for _, row in parameters.iterrows()
        if str(row["参数"]).strip()
    }
    missing = sorted(PARAMETER_NAMES - set(values))
    if missing:
        raise analysis.DataContractError(f"RU 尺码参数缺少：{', '.join(missing)}")
    return values


def read_rules(path: Path, default_length_margin: float = DEFAULT_LENGTH_MARGIN_MM) -> pd.DataFrame:
    rules = analysis._read_csv(path)
    analysis._require_columns(rules, RULE_COLUMNS, "RU 尺码规则")
    result = rules[[*RULE_COLUMNS, *([LENGTH_MARGIN_COLUMN] if LENGTH_MARGIN_COLUMN in rules.columns else [])]].copy()
    # 规则ID 按规则文件原始列计算，与报告「规则表」末列一致
    result[analysis.RULE_ID_COLUMN] = rule_ids(rules)
    # Older snapshots did not carry a per-size allowance.  Keep them usable
    # with the historical current setting while new rule files make it explicit.
    if LENGTH_MARGIN_COLUMN not in result.columns:
        result[LENGTH_MARGIN_COLUMN] = default_length_margin
    for column in ["亚马逊尺码", "分类"]:
        result[column] = result[column].astype("string").str.strip()
    if result["亚马逊尺码"].eq("").any() or result["分类"].eq("").any():
        raise analysis.DataContractError("RU 尺码规则的亚马逊尺码和分类不能为空")
    for column in ["长_mm", "宽_mm", "高_mm", LENGTH_MARGIN_COLUMN]:
        result[column] = pd.to_numeric(result[column], errors="coerce")
    if result[["长_mm", "宽_mm", "高_mm", LENGTH_MARGIN_COLUMN]].isna().any().any():
        raise analysis.DataContractError("RU 尺码规则存在非数值的长、宽、高或余量长上限")
    if result[LENGTH_MARGIN_COLUMN].lt(0).any():
        raise analysis.DataContractError("RU 尺码规则的余量长上限不能为负数")
    if result.duplicated(["分类", "亚马逊尺码"]).any():
        raise analysis.DataContractError("RU 尺码规则中同分类的亚马逊尺码必须唯一")
    return result.sort_values(["分类", "长_mm", "宽_mm", "高_mm", "亚马逊尺码"], kind="stable")


def match_ru_sizes(
    vehicles: pd.DataFrame, rules: pd.DataFrame, parameters: dict[str, float],
    *, restricted=None, blocked_sizes=(),
) -> pd.DataFrame:
    """Match each vehicle to the smallest same-category rule that covers all dimensions.

    Rule 长/宽/高 are real fit upper limits; 余量长上限_mm is a per-size upper bound.
    """
    required = ["分类", "L-MM", "W-MM", "H-MM"]
    analysis._require_columns(vehicles, required, "RU 全量基础表")
    by_category = {category: group for category, group in rules.groupby("分类", sort=False)}
    eligible = rules.loc[~rules["亚马逊尺码"].isin(blocked_sizes) & ~rules["发货尺码"].isin(blocked_sizes)]
    restricted_pools = dict(tuple(eligible.groupby("分类", sort=False)))
    matched: list[dict[str, object]] = []
    for index, vehicle in vehicles.iterrows():
        category = str(vehicle["分类"]).strip()
        length, width, height = (pd.to_numeric(vehicle[column], errors="coerce") for column in ["L-MM", "W-MM", "H-MM"])
        if pd.isna(length) or pd.isna(width) or pd.isna(height):
            matched.append({"自动尺码": "数据不全", "OZON尺码": "", "发货尺码": "", "自动长度余量": "", "候选": "", "原因": "数据不全", "相差数值": "", analysis.RULE_ID_COLUMN: ""})
            continue
        excluded = restricted is not None and restricted.at[index]
        pool = (restricted_pools if excluded else by_category).get(category)
        if pool is None:
            reason = "车形排除 4 系列" if excluded and category in by_category else "无同分类规则"
            matched.append({"自动尺码": "无可用尺码", "OZON尺码": "", "发货尺码": "", "自动长度余量": "", "候选": "", "原因": reason, "相差数值": "", analysis.RULE_ID_COLUMN: ""})
            continue
        fits = pool.loc[
            (pool["长_mm"] >= length)
            & (pool["宽_mm"] >= width)
            & (pool["高_mm"] >= height)
            & (pool["长_mm"] - length <= pool[LENGTH_MARGIN_COLUMN])
        ]
        if not fits.empty:
            # Length is not a sufficient proxy for package size.  For example,
            # a low 4520×2100×1780 cover is smaller than a tall
            # 4250×2100×2000 cover and should serve a low car when both fit.
            fits = fits.assign(_envelope_volume=fits["长_mm"] * fits["宽_mm"] * fits["高_mm"])
            rule = fits.sort_values(
                ["_envelope_volume", "长_mm", "宽_mm", "高_mm", "亚马逊尺码"], kind="stable"
            ).iloc[0]
            matched.append({"自动尺码": rule["亚马逊尺码"], "OZON尺码": rule["OZON尺码"], "发货尺码": rule["发货尺码"], "自动长度余量": round(float(rule["长_mm"] - length), 1), "候选": "", "原因": "", "相差数值": "", analysis.RULE_ID_COLUMN: rule.get(analysis.RULE_ID_COLUMN, "")})
            continue
        # Diagnostics select the closest dimensional upper-limit violation.
        differences = pd.concat([
            length - pool["长_mm"],
            width - pool["宽_mm"],
            height - pool["高_mm"],
            pool["长_mm"] - length - pool[LENGTH_MARGIN_COLUMN],
        ], axis=1)
        differences.columns = ["超长", "超宽", "超高", "超余量"]
        max_difference = differences.clip(lower=0).max(axis=1)
        nearest = max_difference.sort_values(kind="stable").index[0]
        rule = pool.loc[nearest]
        reason = differences.loc[nearest].idxmax()
        matched.append({"自动尺码": "无可用尺码", "OZON尺码": "", "发货尺码": "", "自动长度余量": "", "候选": rule["亚马逊尺码"], "原因": reason, "相差数值": round(float(max_difference.loc[nearest]), 1), analysis.RULE_ID_COLUMN: ""})
    return pd.DataFrame(matched, index=vehicles.index)


def read_ru_proxy_sales(path: Path | None = None) -> tuple[pd.DataFrame, dict[str, object]]:
    """读取上游 02.销量评估 发布的 RU 代理销量（按 DIMENSION-ID 汇总的 Auto.ru 在售样本）。"""
    path = path or RU_SALES_PATH
    sales = analysis._read_csv(path)
    analysis._require_columns(sales, ["DIMENSION-ID", "销量合计"], "RU代理销量")
    if sales["DIMENSION-ID"].duplicated().any():
        raise analysis.DataContractError("RU代理销量 的 DIMENSION-ID 不唯一")
    # 上游按 DIMENSION-ID 汇总的 销量合计 即本表的 尺寸组销量
    sales[analysis.SIZE_GROUP_SALES] = pd.to_numeric(sales["销量合计"], errors="coerce").fillna(0)
    audit = {
        "source": str(path),
        "dimension_rows": int(len(sales)),
        "sales_total": int(sales[analysis.SIZE_GROUP_SALES].sum()),
        "dimension_rows_with_positive_proxy_sales": int(sales[analysis.SIZE_GROUP_SALES].gt(0).sum()),
    }
    return sales[["DIMENSION-ID", analysis.SIZE_GROUP_SALES]], audit


def build_ru_full_base(dimensions: pd.DataFrame, sales: pd.DataFrame) -> pd.DataFrame:
    """Build the full-table-compatible columns available from the dimension library."""
    required = ["DIMENSION-ID", "MAKE", "MODEL", "版本", "结构", "CAB", "BED", "代际", "YEAR", "分类", "L-IN", "W-IN", "H-IN"]
    analysis._require_columns(dimensions, required, "尺寸库")
    result = pd.DataFrame(index=dimensions.index)
    for column in ["MAKE", "MODEL", "版本", "结构", "CAB", "BED", "代际", "YEAR", "分类", "DIMENSION-ID"]:
        result[column] = dimensions[column]
    result["TRIM"] = ""
    for column in ("L-MM", "W-MM", "H-MM"):
        values = pd.to_numeric(dimensions[column], errors="raise")
        if values.isna().any() or values.le(0).any() or values.mod(1).ne(0).any():
            raise analysis.DataContractError(f"RU 原始毫米无效: {column}")
        result[column] = values.astype("Int64")
    result = result.merge(sales, on="DIMENSION-ID", how="left", validate="one_to_one")
    sales_column = analysis.SIZE_GROUP_SALES
    result[sales_column] = pd.to_numeric(result[sales_column], errors="coerce").fillna(0)
    if result[sales_column].mod(1).ne(0).any():
        raise analysis.DataContractError("RU sale_detail 汇总结果不是整数")
    result[sales_column] = result[sales_column].round().astype("Int64")
    result = analysis.add_model_sales(result)
    # Shape-derived fields are not available in the RU regional pipeline yet.
    for column in ["车形", "参考侧高", "插片指数"]:
        result[column] = ""
    return result[[column for column in analysis.DEFAULT_OUTPUT_COLUMNS if column not in {"自动尺码", "自动长度余量", "候选", "原因", "相差数值", analysis.RULE_ID_COLUMN}]]


def next_artifact_dir() -> Path:
    prefix = f"{date.today().isoformat()}_"
    numbers = [int(match.group(1)) for path in ARTIFACTS_DIR.glob(f"{prefix}[0-9][0-9]_*") if (match := re.match(rf"^{re.escape(prefix)}(\d{{2}})_", path.name))]
    return ARTIFACTS_DIR / f"{prefix}{max(numbers, default=0) + 1:02d}_ru-full-size-matching"


def atomic_copy(source: Path, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(destination.suffix + ".tmp")
    shutil.copy2(source, temporary)
    os.replace(temporary, destination)


def published_sales_snapshot(dimensions: pd.DataFrame) -> pd.DataFrame:
    """Preserve the published proxy-sales allocation for a rules-only RU rerun."""
    path = OUTPUT_DIR / layout.full_table("RU")
    if not path.is_file():
        raise analysis.DataContractError(f"Missing published RU sales snapshot: {path}")
    snapshot = analysis._read_csv(path)
    # 旧版全量表只有 销量合计（即尺寸组销量）
    snapshot = snapshot.rename(columns={"销量合计": analysis.SIZE_GROUP_SALES})
    analysis._require_columns(snapshot, ["DIMENSION-ID", analysis.SIZE_GROUP_SALES], "published RU full table")
    if snapshot["DIMENSION-ID"].duplicated().any():
        raise analysis.DataContractError("Published RU full table has duplicate DIMENSION-ID values")
    expected = set(dimensions["DIMENSION-ID"])
    actual = set(snapshot["DIMENSION-ID"])
    if expected != actual:
        raise analysis.DataContractError(
            f"Published RU full table and dimensions disagree: dimensions-only {len(expected - actual)}, snapshot-only {len(actual - expected)}"
        )
    return snapshot[["DIMENSION-ID", analysis.SIZE_GROUP_SALES]].copy()


def main() -> int:
    batch = RunBatch.create(ARTIFACTS_DIR, "ru-full-table", PROJECT_DIR / "data")
    artifact_dir = batch.directory
    artifact_output = artifact_dir / "output"
    artifact_inputs = artifact_dir / "input"
    try:
        parameters = read_parameters(PARAMETERS_PATH)
        rules = read_rules(RULES_PATH, parameters["余量长容差"])
        dimensions = analysis._read_csv(RU_DIMENSIONS_PATH)
        sales, sales_audit = read_ru_proxy_sales()
        dimension_ids = set(dimensions["DIMENSION-ID"])
        sales_ids = set(sales["DIMENSION-ID"])
        sales_snapshot_fallback = False
        if dimension_ids != sales_ids:
            sales = published_sales_snapshot(dimensions)
            sales_ids = set(sales["DIMENSION-ID"])
            sales_snapshot_fallback = True
        base = build_ru_full_base(dimensions, sales)
        from shape_exclusions import SOURCE, policy, restricted_rows
        batch.input(SOURCE)
        exclusion = policy()
        restricted = restricted_rows(base, "RU", exclusion["shapes"])
        matched = match_ru_sizes(base, rules, parameters, restricted=restricted, blocked_sizes=exclusion["sizes"])
        result = base.copy()
        result = pd.concat([result, matched], axis=1)
        split = analysis.DEFAULT_OUTPUT_COLUMNS.index("自动尺码") + 1
        ordered = [*analysis.DEFAULT_OUTPUT_COLUMNS[:split], "OZON尺码", "发货尺码", *analysis.DEFAULT_OUTPUT_COLUMNS[split:]]
        # 只有 US 有 TRIM 匹配环节，RU 全量表不带 TRIM 列
        result = result[[column for column in ordered if column != "TRIM"]]
        variants = dimensions.set_index("DIMENSION-ID")["多配置原始毫米"]
        result["多配置原始毫米"] = result["DIMENSION-ID"].map(variants)
        result["分配置自动尺码"] = ""
        for index in result.index[result["多配置原始毫米"].ne("")]:
            choices = json.loads(result.at[index, "多配置原始毫米"])
            vehicles = pd.DataFrame(
                [[base.at[index,"分类"], *item[:3]] for item in choices],
                columns=["分类","L-MM","W-MM","H-MM"],
            )
            fits = match_ru_sizes(vehicles, rules, parameters,
                restricted=pd.Series(restricted.at[index], index=vehicles.index), blocked_sizes=exclusion["sizes"])
            codes = fits["自动尺码"].tolist()
            result.at[index, "分配置自动尺码"] = json.dumps(codes, ensure_ascii=False)
            if len(set(codes)) > 1:
                for field in matched.columns:
                    result.at[index, field] = ""
                result.at[index, "自动尺码"] = "数据不全"
                result.at[index, "原因"] = "需按配置选码，见分配置自动尺码"
        expected_rows = len(dimensions)
        summary = analysis.validate_result(result, expected_rows)
        if result["DIMENSION-ID"].duplicated().any():
            raise analysis.DataContractError("RU 全量表 DIMENSION-ID 不唯一")

        batch.input(RU_DIMENSIONS_PATH)
        batch.input(RU_SALES_PATH)
        if sales_snapshot_fallback:
            batch.input(OUTPUT_DIR / layout.full_table("RU"))
        full_path = batch.output(layout.full_table("RU"))
        analysis.write_result(result, full_path)
        report = {
            **summary,
            "source": str(SOURCE_DIR),
            "dimensions": str(RU_DIMENSIONS_PATH),
            "sales_source": str(RU_SALES_PATH),
            "rules": str(RULES_PATH),
            "parameters": str(PARAMETERS_PATH),
            "size_distribution": result["自动尺码"].value_counts().to_dict(),
            "sales_audit": sales_audit,
            "sales_snapshot_fallback": sales_snapshot_fallback,
        }
        report_path = artifact_dir / "尺码匹配报告_RU.json"
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (artifact_dir / "status.json").write_text(json.dumps({"status": "passed", "output": str(full_path), "report": str(report_path)}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        batch.finish(summary, publish_to=OUTPUT_DIR)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    except Exception as error:
        batch.fail(error)
        artifact_dir.mkdir(parents=True, exist_ok=True)
        (artifact_dir / "status.json").write_text(json.dumps({"status": "failed", "error": str(error)}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"生成失败：{error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
