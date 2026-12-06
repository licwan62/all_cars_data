# 02.代码映射 · code-mapping

从 01 尺寸库派生稳定的 US MAKE/MODEL 编码及尺寸编码映射，供 A1 和 F0 使用。维护位置为 `data/mapping/`，编码约定见 [编码规则](data/编码规则.md)。

编码只追加、不重排、不复用。当前 US 使用两位码；同车型同年不同结构可共用 `DIMENSION-CODE`，唯一尺寸身份使用 `DIMENSION-ID`。EU/RU 历史登记保留。新增持久编码需显式审核 `data/` 改动，生产运行只消费已维护资料。

[业务页面](车型编码映射.html) · [集中接口及清单](../../json/code-mapping/) · [仓库运行约定](../../AGENTS.md)
