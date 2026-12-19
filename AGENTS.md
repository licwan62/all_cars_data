# 车型资料库维护约定

本仓库由业务节点组成。先在 [pipeline.json](pipeline.json) 找到目标节点，再读该节点的 `AGENTS.md`。登记中的 `id`、`path`、`inputs`、`outputs`、`run`、`tests`、`html_output` 是当前契约，由 Z1（`sku-clustering`）维护。项目首页和业务导航见 [README](README.md)。

## 查阅与维护

- 查业务结果，打开节点根目录登记的 HTML。查数据或来源，通过 [lib/node_paths.py](lib/node_paths.py) 的 `node_output`、`node_page`、`repository_metadata` 定位接口、页面和仓库索引。历史记录用 `load_record` 解析迁移前路径。
- 各节点只取自身 `data/` 与登记的上游集中接口作为正式输入。规则、例外、人工映射及原始依据归维护节点的 `data/`。规则改动应同时更新对应测试，并在新批次记录规则依据及变化。保持稳定 ID、原始证据、待核项及市场口径。
- 当前接口、`manifest.json` 和 `html_manifest.json` 统一在根目录 `json/<节点ID>/`；仓库索引在 `json/_meta/`。**节点根目录不放 JSON 文件**。人工 JSON 配置放入 `data/`，工具依赖清单随工具或测试放置，运行证据放入对应批次。根目录 `pipeline.json` 保留作统一登记。
- 表格 JSON 使用 `vehicle-pipeline/table-v1` 的 `columns` 和 `rows` 字符串矩阵，保留前导零、空值、列序和数值原拼写。结构化对象沿用已登记 schema，文本报告使用 text-v1。生成的 JSON 和业务 HTML 由对应生成器更新。
- 节点实现在登记的 `code_dir`，测试在 `tests` 指定目录。跨节点共用代码在 `lib/`，仓库命令在 `scripts/`。根目录 `流水线状态.html` 和 `流水线状态.md` 仅由发布脚本生成。命名、产线触发、生命周期和身份承接以登记为准。

## 运行、验证与发布

用户要求的 ECS 网站改动默认在验收通过后发布到对应站点，核对线上入口再交付。用户指定仅本地、预览或暂缓时以该次要求为准。

以下命令在仓库根目录运行。查阅和核对可直接读现有交付。

| 目的 | 入口与范围 |
| --- | --- |
| 重算指定节点 | `python scripts/run_nodes.py --nodes <id>`，多个 ID 用逗号分隔。只执行点名且可生产的节点，按依赖排序并本地发布。节点命令本身在节点目录下执行。 |
| 兼容旧计算引擎 | 由登记的 `run_json_node.py` 在隔离目录中物化 CSV 并执行 `engine_run`。原生 JSON 节点使用各自登记的运行器。 |
| 本地发布或刷新总览 | `python scripts/publish_release.py` 按登记发布自动节点的现有交付。按需线用 `--nodes <id>` 或 `--lines <线>`；仅重建总览用 `--status-only`。planned、legacy 和容器只展示状态。 |
| 结构、页面、来源和业务验证 | `python scripts/validate_pipeline_structure.py`、`python scripts/build_node_html.py --check`、`python scripts/trace_pipeline.py`、`python scripts/verify_pipeline.py`。变更目录后执行结构、页面和流水线验证。首次构建验证用 `python scripts/verify_pipeline.py --rebuild <id> --fresh`，在临时沙箱比对。 |
| 仅更新离线展示 | `python scripts/build_node_html.py` 生成自包含 HTML，单独记录展示版本。展示刷新不会产生新业务证据。 |
| 对外使用 | NAS 的 CSV 交换仅导出 `public_outputs` 点名的表格至 `\\NAS8824B4\Public\PQData\pub_all_cars_data`，附 README。A2 网站使用 `scripts/website.py` 单独发布到阿里云 ECS；普通节点运行仅本地交付。 |

RU 尺寸库分批核查时，中间批次按已核证据重算 01、结构复核和 A0。从当前 A0 按原压缩行口径复算各尺码销量前 50 及交集。完成这一轮核查、更新尺码图时，再运行一次 A1（`size-compression`）生成正式压缩行。

## 批次与来源

- 用 `lib/artifact_batch.py` 的 `RunBatch` 创建 `artifacts/YYYY-MM-DD_NN_说明/`，记录 `run.json`，校验成功后原子安装交付。失败保留上次稳定结果。新交付逻辑名称带 `-YYYYMMDD_NN`，当前接口名称稳定。批次号至少两位，当日超过 99 时继续使用 100、101 等编号，按数字顺序处理。大中间表置于 `extra/` 并压缩。
- 已发布输入记来源节点、版本、实际 `artifact_file` 和 SHA256。已提交规则记 SHA 和 Git 版本；未提交规则、外部或无法引用的输入才做快照。相同字节可复用，实际输入依据逐次记录。未变化的发布和展示不新增版本。schema 2 的 `content_reference` 允许逻辑版本名与真实存储名不同。文本规则变化使用换行归一 SHA，原始字节和二进制用原始 SHA；schema 1 兼容原口径。
- 来源优先使用成功运行的实际输入（`basis: run`）。`publish-time`、`format_migration`、`checks.unverified_deliverables`、身份缺口及待核项应如实说明。自动节点缺少登记的身份承接时拒发该节点；业务明确接受缺口才使用 `--accept-identity-gaps` 并保留检查记录。
- 已有 `artifacts/`、原始单据、报告、归档及迁移记录保留原位。专门归档任务先用 `scripts/archive_old_artifacts.py --dry-run` 核查引用、未提交批次和恢复位置。历史批次不可回写。NAS 公共目录和 NAS 归档均不作节点输入。
- 本机看板只维护节点 `data/` 和审计库。完整备份 `portal/data/`（数据库、备份及恢复对象）；`cache/`、日常 `work/` 与日志可重建，旧输出迁移清单见 `json/_meta/layout_changes/`。

通用查阅、追溯和点名刷新见[流水线 Skill](.agents/skills/vehicle-pipeline/SKILL.md)。Z1 发货单核对见[发货核对 Skill](.agents/skills/vehicle-shipment-audit/SKILL.md)。
