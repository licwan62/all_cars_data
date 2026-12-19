from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

import pandas as pd


PROJECT_DIR = Path(__file__).resolve().parents[1]
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))

import pandas_analysis as analysis  # noqa: E402


class SizeMatcherTests(unittest.TestCase):
    def setUp(self) -> None:
        self.parameters = pd.DataFrame([{"参数": "余量长容差", "值": "500"}])

    def test_eu_pickup_proxy_keeps_original_front_coefficient(self):
        refs = analysis._read_csv(PROJECT_DIR.parent / "03.车形分类核定/data/参考尺寸计算.csv")
        eu = analysis.regional_references(refs, analysis._read_csv(analysis.data_layout.current("EU").parameters))
        fields = ["前宽系数", "匹配加长-MM"]
        self.assertEqual(eu.set_index("车身号").loc["P0", fields].astype(float).tolist(), [0.693, 0])
        self.assertEqual(refs.set_index("车身号").loc["P0", fields].astype(float).tolist(), [1, 200])

    def test_square_front_changes_length_limit_and_preserves_physical_margin(self):
        vehicles = pd.DataFrame([
            {"DIMENSION-ID": shape, "W-MM": 2007, "H-MM": 1800, "L-MM": 5277}
            for shape in ["P0", "P1"]
        ]).assign(MAKE="Example", MODEL="Pickup", YEAR="1972", 结构="Pickup", 分类="皮卡", CAB="Regular", 版本="")
        bodies = vehicles[["DIMENSION-ID"]].assign(车形=["P0", "P1"])
        reference = analysis._read_csv(PROJECT_DIR.parent / "03.车形分类核定/data/参考尺寸计算.csv")
        result = analysis.add_body_dimensions(vehicles, bodies, reference)
        self.assertEqual(result["匹配车长-MM"].tolist(), [5477, 5277])
        self.assertEqual(result["插片指数"].tolist(), [254, 18])
        rules = analysis._read_csv(analysis.data_layout.current("US").rules)
        fitted = analysis.SizeMatcher(self.parameters, rules).apply(result)
        self.assertEqual(fitted["自动尺码"].tolist(), ["PK-M", "PK-S"])
        self.assertEqual(fitted["自动长度余量"].tolist(), [353, 23])

        # 1972 F-100 Regular 8′ 实套 PK-S 失败。长度容差使用产品当前参数。
        vehicles.loc[0, ["W-MM", "L-MM"]] = [2027, 5138]
        current = analysis.data_layout.current("US")
        f100 = analysis.add_body_dimensions(vehicles.iloc[[0]], bodies, reference)
        observed = analysis.SizeMatcher(analysis._read_csv(current.parameters), rules).apply(f100).iloc[0]
        self.assertEqual((observed["匹配车长-MM"], observed["插片指数"]), (5338, 264))
        self.assertEqual((observed["自动尺码"], observed["自动长度余量"]), ("PK-M", 492))

    def test_drw_pool_and_sedan_length_fallback(self) -> None:
        rules = pd.DataFrame(
            [
                {
                    "内部尺码": "SEDAN",
                    "档位序号": "1",
                    "分类": "三厢车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "5000",
                    "插片指数上限": "120",
                    "使用": "y",
                },
                {
                    "内部尺码": "SPORT",
                    "档位序号": "2",
                    "分类": "跑车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "6000",
                    "插片指数上限": "120",
                    "使用": "y",
                },
                {
                    "内部尺码": "PK-W",
                    "档位序号": "3",
                    "分类": "皮卡",
                    "CAB": "",
                    "版本": "DRW",
                    "长上限": "6000",
                    "插片指数上限": "999",
                    "使用": "y",
                },
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        sedan = matcher.match("三厢车", "", "", [5500, 100])
        self.assertEqual(sedan.auto_size, "SPORT")
        self.assertEqual(sedan.length_margin, 500)

        drw = matcher.match("皮卡", "Crew", "Classic DRW", [5700, 200])
        self.assertEqual(drw.auto_size, "PK-W")
        self.assertEqual(drw.length_margin, 300)

    def test_incomplete_and_nearest_reasons(self) -> None:
        rules = pd.DataFrame(
            [
                {
                    "内部尺码": "ONLY",
                    "档位序号": "1",
                    "分类": "两厢车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "4000",
                    "插片指数上限": "120",
                    "使用": "y",
                }
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        incomplete = matcher.match("两厢车", "", "", [None, 100])
        self.assertEqual(incomplete.auto_size, "数据不全")

        too_long = matcher.match("两厢车", "", "", [4100, 150])
        self.assertEqual(too_long.auto_size, "无可用尺码")
        self.assertEqual(too_long.candidate, "ONLY")
        self.assertEqual(too_long.reason, "超长")
        self.assertEqual(too_long.difference, 100)

        too_loose = matcher.match("两厢车", "", "", [3000, 100])
        self.assertEqual(too_loose.reason, "超余量")
        self.assertEqual(too_loose.difference, 1000)

    def test_skips_an_overly_loose_earlier_candidate(self) -> None:
        rules = pd.DataFrame(
            [
                {
                    "内部尺码": "CLASSIC-LARGE",
                    "档位序号": "17",
                    "分类": "跑车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "6000",
                    "插片指数上限": "999",
                    "使用": "y",
                },
                {
                    "内部尺码": "3XXL-W",
                    "档位序号": "111",
                    "分类": "跑车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "5500",
                    "插片指数上限": "999",
                    "使用": "y",
                },
            ]
        )
        result = analysis.SizeMatcher(self.parameters, rules).match("跑车", "", "", [5215, 223])

        self.assertEqual(result.auto_size, "3XXL-W")
        self.assertEqual(result.length_margin, 285)

    def test_insert_limit_gates_queue_and_length_decides_priority(self) -> None:
        rules = pd.DataFrame(
            [
                {
                    "内部尺码": "LONG-LOW-INSERT",
                    "档位序号": "99",
                    "分类": "两厢车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "5000",
                    "插片指数上限": "100",
                    "使用": "y",
                },
                {
                    "内部尺码": "SHORT-HIGH-INSERT",
                    "档位序号": "1",
                    "分类": "两厢车",
                    "CAB": "",
                    "版本": "",
                    "长上限": "4800",
                    "插片指数上限": "200",
                    "使用": "y",
                },
            ]
        )

        matcher = analysis.SizeMatcher(self.parameters, rules)
        # 两个尺码都进入匹配队列：插片指数不排优先级，长上限 4800 更贴合。
        result = matcher.match("两厢车", "", "", [4700, 90])
        self.assertEqual(result.auto_size, "SHORT-HIGH-INSERT")
        self.assertEqual(result.length_margin, 100)
        # 插片指数 150 超过 100：LONG-LOW-INSERT 不进入队列。
        self.assertEqual(matcher.match("两厢车", "", "", [4900, 150]).auto_size, "无可用尺码")

    def test_model_whitelist_rule_does_not_enter_generic_pool(self) -> None:
        rules = pd.DataFrame(
            [
                {
                    "内部尺码": "GENERIC", "档位序号": "1", "分类": "三厢车",
                    "CAB": "", "版本": "", "长上限": "5300", "插片指数上限": "999", "使用": "y",
                    "车型白名单": "",
                },
                {
                    "内部尺码": "BEL-AIR-5357", "档位序号": "205", "分类": "三厢车",
                    "CAB": "", "版本": "", "长上限": "5080", "插片指数上限": "999", "使用": "y",
                    "车型白名单": "仅 Chevrolet Bel Air 1953-1957 Sedan",
                },
            ]
        )
        vehicles = pd.DataFrame(
            [
                {"MAKE": "Chevrolet", "MODEL": "Bel Air", "YEAR": "1957", "结构": "Sedan", "分类": "三厢车", "CAB": "", "版本": "", "L-MM": 5080, "插片指数": 200},
                {"MAKE": "Chevrolet", "MODEL": "Impala", "YEAR": "1957", "结构": "Sedan", "分类": "三厢车", "CAB": "", "版本": "", "L-MM": 5080, "插片指数": 200},
                {"MAKE": "Chevrolet", "MODEL": "Bel Air", "YEAR": "1957", "结构": "Sedan", "分类": "三厢车", "CAB": "", "版本": "", "L-MM": 5200, "插片指数": 200},
            ]
        )
        result = analysis.SizeMatcher(self.parameters, rules).apply(vehicles)
        self.assertEqual(result["自动尺码"].tolist(), ["BEL-AIR-5357", "GENERIC", "无可用尺码"])
        self.assertEqual(result.loc[2, "候选"], "BEL-AIR-5357")

    def test_simplified_rules_default_to_enabled_and_sort_by_length(self) -> None:
        rules = pd.DataFrame(
            [
                {"尺码": "LARGE", "模式": "通用", "分类": "两厢车", "版本": "", "长上限": 5000, "插片指数上限": 999, "车型白名单": ""},
                {"尺码": "SMALL", "模式": "通用", "分类": "两厢车", "版本": "", "长上限": 4600, "插片指数上限": 999, "车型白名单": ""},
                {"尺码": "CUSTOM", "模式": "定制", "分类": "", "版本": "", "长上限": 4800, "插片指数上限": 999, "车型白名单": "Test Model 2020-2022"},
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)
        self.assertEqual(matcher.match("两厢车", "", "", [4500, 0]).auto_size, "SMALL")

        vehicles = pd.DataFrame(
            [{"MAKE": "Test", "MODEL": "Model", "YEAR": "2021", "结构": "Sedan", "分类": "三厢车", "CAB": "", "版本": "", "L-MM": 4700, "插片指数": 0}]
        )
        self.assertEqual(matcher.apply(vehicles).loc[0, "自动尺码"], "CUSTOM")

    def test_pipe_delimited_categories_are_expanded(self) -> None:
        rules = pd.DataFrame(
            [
                {
                    "尺码": "CLASSIC",
                    "模式": "通用",
                    "分类": "跑车|三厢车",
                    "版本": "",
                    "长上限": 5500,
                    "插片指数上限": 999,
                    "车型白名单": "",
                }
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        self.assertEqual(matcher.match("跑车", "", "", [5200, 200]).auto_size, "CLASSIC")
        self.assertEqual(matcher.match("三厢车", "", "", [5200, 200]).auto_size, "CLASSIC")

    def test_category_preselection_expands_only_within_declared_size_pool(self) -> None:
        rules = pd.DataFrame(
            [
                {"尺码": "2XL", "分类": "两厢车", "尺码池": "H", "版本": "", "长上限": 4800, "插片指数上限": 999},
                {"尺码": "5L", "分类": "VAN", "尺码池": "H", "版本": "", "长上限": 5100, "插片指数上限": 999},
                {"尺码": "YXL", "分类": "越野车", "尺码池": "Y", "版本": "", "长上限": 5200, "插片指数上限": 999},
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        # 分类候选能满足时，即使同池存在更接近的尺码，也应先用分类候选。
        self.assertEqual(matcher.match("两厢车", "", "", [4700, 100]).auto_size, "2XL")
        # 分类候选不满足时，才扩大到相同 H 尺码池；不得进入 Y 池。
        self.assertEqual(matcher.match("两厢车", "", "", [5000, 100]).auto_size, "5L")
        self.assertEqual(matcher.match("两厢车", "", "", [5150, 100]).auto_size, "无可用尺码")

    def test_insert_index_gates_preselection_before_shared_pool_expansion(self) -> None:
        rules = pd.DataFrame(
            [
                {"尺码": "LOW-INSERT", "分类": "三厢车", "尺码池": "S", "版本": "", "长上限": 5000, "插片指数上限": 120},
                {"尺码": "HIGH-INSERT", "分类": "三厢车", "尺码池": "S", "版本": "", "长上限": 4800, "插片指数上限": 999},
                {"尺码": "POOL-LARGE", "分类": "跑车", "尺码池": "S", "版本": "", "长上限": 5500, "插片指数上限": 120},
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        # 两个三厢车尺码都在队列中，按长上限取 HIGH-INSERT。
        self.assertEqual(matcher.match("三厢车", "", "", [4700, 100]).auto_size, "HIGH-INSERT")
        # 插片指数 130 只剩 HIGH-INSERT，4900 超长；同池 POOL-LARGE 也被插片指数挡住。
        self.assertEqual(matcher.match("三厢车", "", "", [4900, 130]).auto_size, "无可用尺码")
        self.assertEqual(matcher.match("三厢车", "", "", [5200, 100]).auto_size, "POOL-LARGE")

    def test_0924_schema_without_version_column_uses_size_pools(self) -> None:
        # 0924 结构：尺码,分类,尺码池,长上限,插片指数上限,车型白名单,备注（无 模式/版本）。
        rules = pd.DataFrame(
            [
                {"尺码": "3L", "分类": "三厢车", "尺码池": "S", "长上限": 4740, "插片指数上限": 120, "车型白名单": "", "备注": ""},
                {"尺码": "3M", "分类": "三厢车", "尺码池": "S", "长上限": 4560, "插片指数上限": 999, "车型白名单": "", "备注": ""},
                {"尺码": "3XL-0", "分类": "跑车", "尺码池": "S", "长上限": 5050, "插片指数上限": 120, "车型白名单": "", "备注": ""},
                {"尺码": "4S-0", "分类": "跑车", "尺码池": "S", "长上限": 4850, "插片指数上限": 999, "车型白名单": "", "备注": ""},
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        # 插片指数 100：3L、3M 都在队列，按长上限取 3M。
        self.assertEqual(matcher.match("三厢车", "", "", [4300, 100]).auto_size, "3M")
        self.assertEqual(matcher.match("三厢车", "", "", [4700, 100]).auto_size, "3L")
        # 插片指数 130 挡掉 3L，3M 超长：扩大到 S 池，队列同样受插片指数限制，得 4S-0。
        self.assertEqual(matcher.match("三厢车", "", "", [4700, 130]).auto_size, "4S-0")
        # 超出三厢车长度：S 池内按长上限，4S-0(4850) 先于 3XL-0(5050)。
        self.assertEqual(matcher.match("三厢车", "", "", [4800, 100]).auto_size, "4S-0")

    def test_current_us_rules_file_loads_and_expands_within_pool(self) -> None:
        rules = analysis._read_csv(PROJECT_DIR / "data" / "US" / "规则" / "0924.2-老爷车插片下限.csv")
        parameters = analysis._read_csv(PROJECT_DIR / "data" / "US" / "参数" / "尺码匹配参数.csv")
        matcher = analysis.SizeMatcher(parameters, rules)

        cases = [
            ("两厢车", 4000, 100, "2L"),
            ("两厢车", 5000, 100, "5L"),  # 超出两厢车 → H 池 VAN 尺码
            ("VAN", 4200, 100, "2XL"),  # VAN 过短 → H 池两厢车尺码
            ("三厢车", 4300, 100, "3M"),  # 插片指数只定队列，按长上限取 3M 而非 3L
            ("三厢车", 4700, 100, "3L"),
            ("三厢车", 5000, 100, "3XL"),  # 4M-0 插片指数下限 120，不进入队列
            ("三厢车", 4700, 130, "4S-0"),
            ("跑车", 4700, 130, "4S-0"),
            # 现代跑车（如 Camaro 2010，插片指数 -85）：4S-0 被下限挡住，取 3XL-0。
            ("跑车", 4836, -85, "3XL-0"),
            ("跑车", 4836, 120, "3XL-0"),  # 等于 120 不算“高于”
            ("跑车", 4836, 121, "4S-0"),
        ]
        for category, length, insert, expected in cases:
            with self.subTest(category=category, length=length, insert=insert):
                self.assertEqual(
                    matcher.match(category, "", "", [length, insert]).auto_size, expected
                )
        # 越野车只在 Y 池，不会借用其他池的尺码。
        self.assertEqual(matcher.match("越野车", "", "", [6000, 100]).auto_size, "无可用尺码")
        # 非老爷车超出 3XXL-550 时不得借用 4L-0 以上，也不把它们列为候选。
        too_long = matcher.match("三厢车", "", "", [5600, 100])
        self.assertEqual(too_long.auto_size, "无可用尺码")
        self.assertIn(too_long.candidate, {"3XXL-550", "3XXL-550-0"})

    def test_insert_lower_limit_is_exclusive_and_optional(self) -> None:
        rules = pd.DataFrame(
            [
                {"尺码": "MODERN", "分类": "跑车", "长上限": 5050, "插片指数上限": 120, "插片指数下限": ""},
                {"尺码": "CLASSIC", "分类": "跑车", "长上限": 4850, "插片指数上限": 999, "插片指数下限": 120},
            ]
        )
        matcher = analysis.SizeMatcher(self.parameters, rules)

        self.assertEqual(matcher.match("跑车", "", "", [4800, 100]).auto_size, "MODERN")
        self.assertEqual(matcher.match("跑车", "", "", [4800, 120]).auto_size, "MODERN")
        self.assertEqual(matcher.match("跑车", "", "", [4800, 121]).auto_size, "CLASSIC")
        # 低于下限时 CLASSIC 也不作为诊断候选。
        blocked = matcher.match("跑车", "", "", [5100, 100])
        self.assertEqual((blocked.auto_size, blocked.candidate), ("无可用尺码", "MODERN"))

    def test_allowed_sizes_limit_the_candidate_pool(self) -> None:
        rules = pd.DataFrame(
            [
                {"尺码": "SMALL", "分类": "两厢车", "版本": "", "长上限": 4500, "插片指数上限": 999},
                {"尺码": "LARGE", "分类": "两厢车", "版本": "", "长上限": 5000, "插片指数上限": 999},
            ]
        )
        matcher = analysis.SizeMatcher(
            self.parameters,
            rules,
            allowed_sizes={"LARGE"},
        )

        self.assertEqual(matcher.match("两厢车", "", "", [4400, 0]).auto_size, "无可用尺码")
        self.assertEqual(matcher.match("两厢车", "", "", [4700, 0]).auto_size, "LARGE")

    def test_trim_format_removes_brand_hyphen_and_spaces(self) -> None:
        value = analysis._format_trim_candidates(
            ["Jaguar|XF", "Jaguar|XFR", "Jaguar|XFR-S"]
        )
        self.assertEqual(value, "XF,XFR,XFRS")


class BodyDimensionFormulaTests(unittest.TestCase):
    def test_equivalent_length_units_rounding_and_missing_coefficients(self) -> None:
        vehicles = pd.DataFrame([
            {"车形": "SU0", "L-MM": 4500, "W-MM": 1800},
            {"车形": "TEST", "L-MM": 4001, "W-MM": 1500},
            {"车形": "TEST", "L-MM": 4003, "W-MM": 1500},
            {"车形": "V1", "L-MM": 6000, "W-MM": 2500},
        ])
        refs = pd.DataFrame([
            {"车身号": "SU0", "周长系数": "91%"},
            {"车身号": "TEST", "周长系数": "0.5"},
            {"车身号": "V1", "周长系数": ""},
        ])
        result = analysis.add_equivalent_length(vehicles, refs)["等效长"]
        self.assertEqual(result.iloc[:3].tolist(), [4233, 1250, 1252])
        self.assertTrue(pd.isna(result.iloc[3]))

    def test_new_arc_formula_and_insert_ignore_neck_width(self) -> None:
        vehicles = pd.DataFrame(
            [{"DIMENSION-ID": "Acura ADX SUV 2025-2026", "分类": "越野车", "W-MM": 1842, "H-MM": 1621}]
        )
        bodies = pd.DataFrame(
            [{"DIMENSION-ID": "Acura ADX SUV 2025-2026", "车形": "SU1"}]
        )
        references = pd.DataFrame(
            [
                {
                    "车身号": "SU1",
                    "前宽系数": "0.7318",
                    "后宽系数": "0.7457",
                    # 特意设得很大：新规则不得把车颈等效宽并入插片指数。
                    "颈宽系数": "0.99",
                    "弧长系数": "0.81",
                }
            ]
        )

        row = analysis.add_body_dimensions(vehicles, bodies, references).iloc[0]

        self.assertEqual(row["前宽-MM"], 1348)
        self.assertEqual(row["后宽-MM"], 1374)
        self.assertEqual(row["参考侧高"], 1309)
        self.assertEqual(row["插片指数"], -70)

    def test_pickup_insert_index_ignores_rear_width(self) -> None:
        vehicles = pd.DataFrame(
            [{"DIMENSION-ID": "DRW", "分类": "皮卡", "W-MM": 2400, "H-MM": 2000}]
        )
        bodies = pd.DataFrame([{"DIMENSION-ID": "DRW", "车形": "DUAL"}])
        references = pd.DataFrame([{
            "车身号": "DUAL", "前宽系数": "0.8", "后宽系数": "1.0", "弧长系数": "0.8"
        }])
        row = analysis.add_body_dimensions(vehicles, bodies, references).iloc[0]
        self.assertEqual(row["前宽-MM"], 1920)
        self.assertEqual(row["后宽-MM"], 2400)
        self.assertEqual(row["插片指数"], 210)


class SalesColumnTests(unittest.TestCase):
    def test_model_sales_sums_size_group_sales_by_make_model_and_structure(self) -> None:
        frame = pd.DataFrame(
            {
                "MAKE": ["Ford", "Ford", "Ford", "Ford", "Kia"],
                "MODEL": ["Focus", "Focus", "Focus", "Ranger", "Focus"],
                "结构": ["Sedan", "Sedan", "Hatchback", "Pickup", "Sedan"],
                "尺寸组销量": [10, 5, 4, 7, 3],
            }
        )
        result = analysis.add_model_sales(frame)
        self.assertEqual(result["尺寸组销量"].tolist(), [10, 5, 4, 7, 3])
        self.assertEqual(result["车型销量"].tolist(), [15, 15, 4, 7, 3])


class FullPipelineRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._source_tmp = tempfile.TemporaryDirectory()
        cls.source_dir = Path(cls._source_tmp.name)
        dimensions = analysis._read_csv(
            PROJECT_DIR.parent / "02.分类结构审核" / "output" / "车型结构_US.csv"
        )
        dimensions["DIMENSION-ID"] = dimensions["DIMENSION-ID"].map(
            analysis.base_dimension_id
        )
        dimensions.to_csv(cls.source_dir / "尺寸库.csv", index=False, encoding="utf-8-sig")
        cls.expected_rows = len(dimensions)  # 跟随上游 02 结构表当前行数，不写死
        # 上游车形与原子销量带 " US" 后缀；本回归以基础 ID 计算，需同步去后缀。
        bodies = analysis._read_csv(analysis.SHAPE_OUTPUT)
        bodies = bodies.loc[bodies["COUNTRY"].eq("US"), ["DIMENSION-ID", "车形"]].copy()
        bodies["DIMENSION-ID"] = bodies["DIMENSION-ID"].map(analysis.base_dimension_id)
        bodies.to_csv(cls.source_dir / "车身分类.csv", index=False, encoding="utf-8-sig")
        sales = analysis._read_csv(analysis.SALES_OUTPUT)
        sales["atom_record_id"] = sales["atom_record_id"].str.replace(" US|", "|", regex=False)
        sales.to_csv(cls.source_dir / "原子销量.csv", index=False, encoding="utf-8-sig")
        cls.config_dir = PROJECT_DIR / "data" / "US" / "参数"
        cls.submodel_path = analysis.resolve_submodel_path(cls.source_dir, None, False)
        cls.result = analysis.calculate(
            cls.source_dir,
            cls.submodel_path,
            config_dir=cls.config_dir,
            rules_path=PROJECT_DIR / "data" / "US" / "规则" / "0917.1-新命名.csv",
        )  # TRIM 由 generate_store_outputs 的 TRIM 匹配回填，calculate 本身不产出 TRIM

    def test_full_result_contract(self) -> None:
        summary = analysis.validate_result(self.result, self.expected_rows)
        self.assertEqual(summary["unique_dimension_ids"], self.expected_rows)
        # 140 existing unavailable mappings + 3 newly registered F-Pace model-years
        # without model-year-specific size mappings; the vehicle identities still flow through.
        # +12 smart fortwo Coupe 2008-2019 (US supplement) are shorter than the smallest
        # 跑车 size 3S-0; no matching size is legal by design.
        # +129 from the EURU DIMS2-001..008 approximate supplement (1498 new US model-years,
        # 2026-11-02): pre-war/classic/micro/supercar rows outside the size tables; data-only change.
        # The former C/K parent contributed one unmatched configuration under 0917.1.
        # Gen 1 short beds measure 4742 mm, outside the permitted PK-S slack.
        unavailable_sizes = 284 - 1 + 7 + 5
        short = self.result.loc[self.result["MAKE"].eq("Chevrolet")
                                & self.result["MODEL"].isin(["C10", "K10"])
                                & self.result["自动尺码"].eq("无可用尺码")]
        self.assertEqual(short["MODEL"].value_counts().to_dict(), {"C10": 7, "K10": 5})
        self.assertEqual(set(short["L-MM"].astype(int)), {4742})
        self.assertEqual(summary["unavailable_sizes"], unavailable_sizes)
        self.assertEqual(summary["matched_sizes"], self.expected_rows - unavailable_sizes)
        self.assertEqual(summary["incomplete_rows"], 0)
        # 750288484 -> 750945573: 02.销量评估 原子销量.csv gained 362 rows (0 removed) for the
        # 2026-11-02 US year-gap supplement model-years.
        # 750945573 -> 750974086: sales proxies for the EURU DIMS2 supplement model-years (data-only).
        # 2,404,369 Ranger sales are calendar-year family totals held for review
        # after retiring the unsupported SuperCab 7 ft configuration.
        # F-250/F-350 1999–2001 车系缓存保留，三个年份在独立成员分配核实前暂缓计入尺寸组。
        # The retired C/K group total cannot be attributed to individual factory configurations.
        self.assertEqual(summary["sales_total"], 748569717 - (869001 + 876716 + 911597) - 18620000)

        dimension_id = "Chevrolet Bel Air Coupe 1960"
        row = self.result.set_index("DIMENSION-ID").loc[dimension_id]
        self.assertEqual(row["TRIM"], "")
        self.assertEqual(row["尺寸组销量"], 134815)
        self.assertNotIn("销量合计", self.result.columns)
        bel_air = self.result.loc[
            self.result["MAKE"].eq("Chevrolet")
            & self.result["MODEL"].eq("Bel Air")
            & self.result["结构"].eq(row["结构"]),
            "尺寸组销量",
        ].sum()
        self.assertEqual(row["车型销量"], bel_air)
        self.assertNotIn("前宽-MM", self.result.columns)
        self.assertNotIn("后宽-MM", self.result.columns)
        self.assertNotIn("等效长", self.result.columns)
        self.assertEqual(row["插片指数"], 276)
        self.assertEqual(row["自动尺码"], "4L")
        self.assertEqual(row["自动长度余量"], 146)
        self.assertEqual(self.result.columns[0], "DIMENSION-ID")
        self.assertEqual(self.result.columns[-1], "TRIM")
        self.assertTrue(self.result["DIMENSION-ID"].is_monotonic_increasing)
        self.assertFalse(self.result["TRIM"].str.contains("|", regex=False).any())
        self.assertFalse(self.result["TRIM"].str.contains("-", regex=False).any())
        self.assertFalse(
            self.result.loc[self.result["车形"].eq("V1"), "自动尺码"].eq("数据不全").any()
        )

    def test_v1_has_complete_upstream_coefficients(self) -> None:
        # 系数由 03.车形分类核定/output 提供；V1 已有独立系数，不再借用 V0。
        references = analysis._read_csv(analysis.REFERENCE_DATA)
        indexed = references.set_index(references["车身号"].str.strip())
        coefficient_columns = ["前宽系数", "后宽系数", "弧长系数", "周长系数"]
        values = pd.to_numeric(indexed.loc["V1", coefficient_columns].str.strip())
        self.assertTrue((values > 0).all())

    def test_acura_adx_uses_su1_formula(self) -> None:
        row = self.result.set_index("DIMENSION-ID").loc["Acura ADX SUV 2025-2026"]
        self.assertEqual(row["车形"], "SU1")
        self.assertEqual(row["W-MM"], 1842)
        self.assertEqual(row["H-MM"], 1621)
        self.assertEqual(row["参考侧高"], 1309)


if __name__ == "__main__":
    unittest.main()
