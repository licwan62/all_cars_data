from __future__ import annotations

import argparse

from common import dimension_id, expand_year, load_config, read_csv, require_fields, write_csv


REQUIRED_FIELDS = ["DIMENSION-ID", "MAKE", "MODEL", "版本", "CAB", "BED", "结构", "代际", "YEAR"]


REGIONAL_SUFFIXES = (" EU", " RU")


def run(config_path: str = "data/config.json") -> dict[str, int]:
    config = load_config(config_path)
    fields, all_rows = read_csv(config["input_csv"])
    require_fields(fields, REQUIRED_FIELDS, config["input_csv"])

    # 尺寸库现在合并了 US/EU/RU 三个区域；本节点只负责 US 销量估算，
    # EU/RU 行的 DIMENSION-ID 带国家后缀，直接跳过（EU/RU 销量各自在
    # 对应区域节点里处理）。
    source_rows = [
        row for row in all_rows
        if not row["DIMENSION-ID"].endswith(REGIONAL_SUFFIXES)
    ]

    expanded_rows: list[dict[str, str]] = []
    for line_number, row in enumerate(source_rows, start=2):
        if not row["DIMENSION-ID"]:
            raise ValueError(f"line {line_number}: DIMENSION-ID is required")
        expected_id = dimension_id(row)
        if row["DIMENSION-ID"].endswith(" US"):
            expected_id += " US"
        approved_labels = config.get('approved_source_id_labels', {})
        if row["DIMENSION-ID"] != expected_id and approved_labels.get(row['DIMENSION-ID']) != expected_id:
            raise ValueError(f"line {line_number}: DIMENSION-ID does not match its component fields")
        if not row["MAKE"] or not row["MODEL"]:
            raise ValueError(f"line {line_number}: MAKE and MODEL are required")
        original_year = row["YEAR"]
        basis = config.get('model_identity_sales_basis', {}).get(row['DIMENSION-ID'])
        if basis:
            if (row['MODEL'], row['版本']) != (basis['new_MODEL'], basis['new_版本']):
                raise ValueError('车型改名的销量承接规则与上游不符')
            row = {**row, 'SALES_BASIS_MODEL': basis['MODEL'], 'SALES_BASIS_VERSION': basis['版本']}
        for year in expand_year(original_year):
            expanded = dict(row)
            expanded["YEAR"] = str(year)
            expanded["SOURCE_YEAR_RANGE"] = original_year
            expanded_rows.append(expanded)

    output_fields = fields + [
        field for field in ("SOURCE_YEAR_RANGE", "DATA_QUALITY_NOTES") if field not in fields
    ]
    if config.get('model_identity_sales_basis'):
        output_fields += ['SALES_BASIS_MODEL', 'SALES_BASIS_VERSION']
    write_csv(config["expanded_csv"], output_fields, expanded_rows)
    return {"source_rows": len(source_rows), "expanded_rows": len(expanded_rows)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Expand YEAR ranges into one row per calendar year.")
    parser.add_argument("--config", default="data/config.json")
    args = parser.parse_args()
    stats = run(args.config)
    print(f"expanded {stats['source_rows']} source rows to {stats['expanded_rows']} rows")


if __name__ == "__main__":
    main()
