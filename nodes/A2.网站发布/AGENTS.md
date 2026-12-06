# A2.网站发布 · website-publish

读取 A0、A1、销量评估登记的集中 JSON，先核对输入清单和 SHA。在临时目录转换内部 CSV。人工 TYPE、规则和部署配置归 `data/`；本地前端、骨架和制图引擎归 `src/`。

根目录 `python scripts/website.py build` 构建并登记候选。明确上线时用 `publish` 发布已验候选，或 `release` 构建并发布，目标仅阿里云 ECS。按来源 run 的 `extra_records` 恢复包并校验输入、源码、ZIP 与发布方归属；`work/website/public` 只供预览。前端验证、环境准备及部署方式见 [节点指南](README.md)。

[业务页面](网站构建与发布.html) · [集中接口及清单](../../json/website-publish/) · [仓库运行约定](../../AGENTS.md)
