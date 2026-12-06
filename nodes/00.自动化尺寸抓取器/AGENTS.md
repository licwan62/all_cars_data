# 00.自动化尺寸抓取器 · dimension-crawler

离线生成区域候选；本节点没有上游。原始来源和候选采用关系由 `data/candidate_sources.json` 与 `data/历史导入/` 维护。历史导入应带原来源、SHA 和核实限制。

另行要求采集时，按登记的 `online_run` 使用任务工作配置。现有区域预设引用旧的契约相对路径，准备及校验方式见 [联网采集指南](README.md)。联网抓取、离线候选发布、下游 01 建库各有独立依据。浏览器工具和 npm 依赖在 `browser/`。

[业务页面](车型尺寸采集.html) · [集中接口及清单](../../json/dimension-crawler/) · [仓库运行约定](../../AGENTS.md)
