# 01.整理尺寸库 · dimension-library

从 00 登记的区域候选构建 US、EU、RU 尺寸库。先查 [来源说明](data/来源.md)，评估年份由 `data/build_config.json` 确定；原始市场和历史导入的未核实限制随记录承接。

US 组合成员、2dr/Raptor 身份、皮卡精确替换及迁移分别查 `data/us/` 的 `model_members.json`、`model_identity.json`、`pickup_replacements.json` 和区域映射。源身份可保留原拼写；迁移须区分有效替换、按年份一对多和旧 ID 停用。Audi 专项仅使用冻结证据；逐成员逐年尺寸和市场依据齐备后才替换。候选与待核留在各自接口。完整参考全集归 M0。

RU 已核尺寸保存在 `data/ru/已核尺寸与年份.json`。同一尺寸组内前驱、四驱或其他原配置尺寸不同时，使用稳定尺寸 ID、完整原配置名与上游毫米三元组登记修正。上游同名配置可用 `原整备质量kg` 区分，以原始整备质量匹配。多种核实尺寸保留各自三元组及来源引用，共享原尺寸 ID 和尺寸组销量。

## MODEL、车身形式与版本

- 按销售市场和车型年使用原厂车系目录的命名层级。来源中的完整 MODEL、编码及尺寸 ID 用于回查；标准 MODEL 的归类单独登记。
- 一般配置、驱动和套件放入版本，车身称呼放入车身形式。仅在原厂将某个衍生系列作为独立产品，且与基础系列在同一时期分别推出、更新或销售演进时，将其登记为独立 MODEL。核对记录写明市场、重叠年份、两条产品线及原厂资料。名称多一个词、尺码不同或历史改名本身不足以拆 MODEL；证据不足保留原名并标待核。
- 用户指定的特殊门数优先独立，例如美国 Wrangler 2dr。按明确门数证据登记，保留原始记录并与普通版分别检索。其余特殊门数按用户指定的车型和市场登记；仅有 Coupe 等结构描述时不推断门数。
- 美国 Audi 例：A6 e-tron 与 S6 e-tron 可分别检索，Sportback 保留在原厂全名与车身形式；A6 allroad 独立，quattro 记配置。具体年份沿用各记录的市场证据。参见 [Audi USA 电动车目录](https://www.audiusa.com/en/models/electric-models/) 和 [A6 allroad](https://www.audiusa.com/en/models/a6/a6-allroad/2026/overview/)。

[业务页面](车型尺寸库.html) · [集中接口及清单](../../json/dimension-library/) · [仓库运行约定](../../AGENTS.md)
