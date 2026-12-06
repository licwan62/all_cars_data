# E0.尺寸分析 · size-analysis

按需读取 A0 的 US、EU、RU 全量表，按区域及自动尺码汇总宽高、极值车型与异常。统计范围、排除状态、方差、IQR 及 z 分数阈值在 `data/dimension_stats_config.json`。

并列极值保留全部车型，异常值回到对应市场与身份核对。上游全量表与美国 TRIM 由 A0 维护。

[业务页面](尺码尺寸统计.html) · [集中接口及清单](../../json/size-analysis/) · [仓库运行约定](../../AGENTS.md)
