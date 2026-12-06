# 02.分类结构审核 · structure-review

按 `data/分类标准.json` 对 01 尺寸库做三区结构分类。确定映射、需要研究的结构及排除项分别处理。Liftback/Fastback 按车型证据查 `data/分类联网判定.csv`；待核保留上游分类。

更正结构时查 `data/结构联网修正.csv`，精确匹配市场、品牌、车型、原结构及覆盖年份，保留上游 `DIMENSION-ID`。变更需能区分原结构、核定分类和待研究项。已撤回的分类 SOP 只作追溯。

[业务页面](车型分类审核.html) · [集中接口及清单](../../json/structure-review/) · [仓库运行约定](../../AGENTS.md)
