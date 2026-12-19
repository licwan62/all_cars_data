# F1 套车效果图库

[版型一览](https://47.118.61.79/car/custom-analysis.html) · [套车管理](https://47.118.61.79/car/custom-analysis.html#fits) · [本批 HAIL](https://47.118.61.79/car/custom-analysis.html?series=HAIL#fits) · [待核](https://47.118.61.79/car/custom-analysis.html?view=pending#fits) · [离线快照](套车效果图库.html) · [首批验收](../../reports/website/F1/验收报告.md)

在「定制&通用版型」中切换版型、参考尺码和套车车型。「适配尺寸」单独保留市场、分类和搜索条件。「套车管理」左栏选图纸、右栏选套图，中栏核对绑定关系。两栏独立搜索和筛选，未关联、版次待核与案例待核分开统计。「数据库车型」按市场、单年配置筛选未关联版型、未关联套图或均未关联。配置可直接关联到图纸，也可通过套车案例关联。单条套图的车型校正可预览、撤销，直接关联从版型侧解除。「套车图库」保留多选、对比、批量校正和回收站。集成 PDF 按版型和图纸 SHA 选取案例，先列版型图，再按版型排列六视图套车板。批量可按版型打包或合订为一个文件。需要原比例时选择「图纸原件」。图纸无单位时按厘米显示，车身毫米值在展示时换算为厘米，货斗保留美库英尺标签。模拟原码和推荐码分别展示。参考关联中的单年 ID 只用于取参考规格，实际模拟年段及保留项见案例备注。

## 图纸维护

编辑可新增单页 PDF（不超过 2 MiB）并更新标题和厘米尺寸。审核及管理角色可换图、回收、恢复和维护直接关联。已关联的图纸须先解绑才能回收。换图后以新 SHA 为版次，原套图留在旧版等待复核，新版不继承旧版的直接车型关联。原始资产与操作依据均保留。服务主机需要 pdfinfo、pdftoppm 生成预览。

站内图纸维护记录存放在 gallery.sqlite3 的 drawing 文档和 drawing_files 表中，随完整 SQLite 备份恢复。页面将站内维护记录与已发布清单合并。F0 正式登记与离线核对仍按节点流程独立发布，未登记版次在 F1 离线核对中保留待核。部署时保留 patterns.json 与 F0 的稳定 ID，核对站内修改过的同号图纸。

## 日常使用

1. 在 Blender 完成 303 导出。保留单件目录的 SIX_VIEWS.svg、六张 PNG 和可选 metadata.json。网页“批量上传”选整个导出目录、单个目录或多张 SVG。ZIP 按包单独选，每包最多 350 MiB。导出根目录和已整理的交接 ZIP 二选一。
2. 查看标题、车体名、帧、尺码、系列与候选。共用尺码或系列时应用到最新批次，再校正个别资料。版型下拉框中的 PAT、GEN、HAIL 对应 F0 登记的图纸和 SHA。没有足够证据时保留待核。先上传后确认，刷新后重新选择完全相同的文件可按字节续传。
3. 按尺码、车型或版型浏览。点整行或按 Enter / 空格打开。在“修正规格”按市场、车型、年份、CAB 和 BED 等检索。候选中选用一项、填写依据，再预览修正范围。仅本条使用覆盖项，模型级默认保留单条例外。允许附加独立依据的参考关联。右上关闭、点击遮罩或 Esc 退出。会话草稿仅保留在当前页面内。
4. 勾选案例后可批量校正，或对比 2 到 4 组。对比图的取景不同，不可据此推断绝对比例。“上传新版”用于同一模型、布料、尺码和版型，优先保存待审核版。整套下载包含原稿、分视图与归档元数据。图集预览由 PNG 重排，原始排版以下载的 SVG 为准。
5. 修改车型仅更新关联。原图标题、原始尺码、模拟时快照、历史版本留在版本记录。尺码配对使用当前单年配置。尺码参考按实际模拟尺码查，店铺按货架的匹配与发货关系查，版型按 ID 与图纸 SHA 查。页面重新获得焦点或收到同源更新通知时重查。

## 标准来源

产品中心的 /opt/product-center/current/vehicles.py 提供 Catalog、单年 ID 和迁移映射。F1 直接调用该实现。A2 从 A0 原子全量表和 A1 压缩来源生成分片与全量 CSV。配对页沿用 viewer-data.js 搜索，viewer.js 经 vehicle-images.js 的真实来源选择器传单年和 DIMENSION-ID 给 fit-links.js。F1 服务同样读取 /srv/www/car/data/generated 的 US、EU、RU、TM 全量 CSV 与 store-groups.json。规格版本在 A0 版本号后附输入与身份代码摘要，发布包切换时重新装载。现有照片服务和旧 resolve 路由不改变。

店铺 TM 是美国市场的附加口径。配置详情的 stores.TM.matched 和 shipping 分别取匹配尺码和店铺自动尺码。其他未提供的配置级店铺值为空。RU 保留 OZON 和发货字段。门数仅使用显式数据或原厂名称中的门数限定。美规 BED 的毫米值来自产品中心标签折算，不能作为实测货箱长度。代际和外观证据不能确定实际年款。旧 PK-M 不直接改名，原始场景码的命名体系不明时保留待核。

## 同源接口

使用既有站点 Basic 会话。Nginx 调用站点认证，服务再向回环 /account/me 核实身份。站点 admin 可管理。普通账号默认只读。独立数据目录的 roles.json 可用账号名映射 editor、reviewer，例见 [角色样例](src/roles.example.json)。编辑可导入、编辑、查看历史及下载原稿，审核可校正、删除、恢复并读取日志。管理可接管其他账号的任务。原始 SVG 只以附件返回，网页不执行上传的 SVG。所有结果使用 private, no-store。

写入和 POST 查询附 X-Fit-Request 值 1。变更请求另附唯一 Idempotency-Key，按操作者校验请求体重放。分块写入以已接收字节为断点。跨源写入被拒绝。接口响应错误包括 400 参数、401 未登录、403 权限或来源、404 未收录或失效、409 来源或修订冲突、413 容量、503 暂时不可用。409 需重新查候选和预览，网络中断可用原幂等键重试。零候选和多候选均不产生正式关联。

规格前缀为 /api/v1/vehicle-configs/specs。图库前缀为 /api/v1/cover-fits。

| 方法与相对路径 | 含义 |
| --- | --- |
| GET 规格 /facets 或 /resolve | q、market、make、model、year、dimension_id、cab_oem、bed_label 等过滤。field 可指定一个联动项。返回 facets、items、total、offset、limit、source_version、origin。默认 30，最大 500。 |
| GET 规格 /{vehicle_id} | 真实单年、来源区间、尺寸、推荐、规则、店铺及 migrated 标志。 |
| POST 规格 /sizes | ids 数组，选填 market、store、source_version。未提供的店铺返回 null。 |
| GET 或 POST /drawings | 读取站内维护记录，或按 code、rev、edition 提交 save、delete、restore、link、unlink。 |
| GET /drawing-files/{sha}/pdf 或 /png | 读取归档原件或预览。 |
| GET /mapping-configs | 按市场、关键字和单年配置查询，mapping 可选 none、noFit、noDrawing、linked。先匹配关系再分页。 |
| GET /health | 当前权限等级、来源版本、六视角、当前有效版型及图纸版次。 |
| GET 根路径、/statistics、/models 或 POST /resolve | 同一查询，按实际 size、series、market、store、shipping、vehicle_id 或 vehicle_ids、pattern_id、edition、type、view 过滤。默认 36，最大 500，返回当前页、统计、目录和可选值。 |
| POST /imports、PUT /imports/{id}?offset=N、GET /jobs、POST /jobs/{id} | files 清单包括 name、size、sha。浏览器分块 2 MiB。任务控制 pause、resume、cancel。队列重启后继续。 |
| POST 根路径 | job、item、size、series、pattern_id、edition，选填 fit_id、rev、mode。skip 跳过重复，review 增加待审版，current 设为当前。 |
| GET 或 PATCH /{fit_id} | 详情包括 versions、model、links 和 rev。PATCH 带 rev，current 可指定已完成的版本。 |
| POST /models/{id}/recognitions | 按 fit_id、rev 留存新的本地建议。 |
| POST /models/{id}/impact、/models/{id}/links、/corrections | 预览与保存均验证来源和修订，提交带预览 token。批量 changes 的元素为 mid 和 body，单一 SQLite 事务内校验全部记录。undo 支持回退上一次关联。 |
| GET /assets/{sha}、/{id}/download | 预览或下载。download=1 请求附件。version 可指定历史 ZIP。 |
| DELETE /{id}、POST /{id}/restore、GET /audit?id=… | 软删除、恢复、日志。完整前后值在审计库中。 |

实测请求与摘录如下。详情及更正结果见 [Frontier 核验](../../reports/website/F1/Frontier校正验收.json)。

```http
GET /api/v1/vehicle-configs/specs/resolve?market=US&model=Frontier&year=2021&offset=1&limit=1
```

```json
{"total":3,"offset":1,"limit":1,"source_version":"20261213_10-a9b0b82958b83da5","items":[{"vehicle_id":"0644641e0621c44e1a9d3586214f1d57-2021","cab_oem":"Crew","bed_label":"6","auto_size":"PK-M","stores":{"TM":{"matched":"PK-L","shipping":"PK-L","rule_id":"R752d8e548e"}}}]}
```

## 导出兼容

[元数据示例](src/metadata.example.json) 与任务书 cover-fit-export/v1 一致。车辆裸车图可附 VEHICLE_SIDE.png 和 VEHICLE_FRONT_3Q.png。识别优先读 metadata.json，再按已完成日志中的目录及布料名核对，再读取 SVG 文本。核心角度以分组 ID LEFT、FRONT、RIGHT、REAR、LEFT_FRONT_HIGH、RIGHT_REAR_LOW 和 PNG 真实内容校验。历史文件允许前缀。HAIL 未提供尺码提示、场景码或既有 PK 识别结果时，依次从布料、SVG、目录、单包文件名读取 _HAIL 前的尺码。上传新版时仅忽略布料名末尾点号加至少三位数字的 Blender 副本编号，各版原名保存在版本元数据中。缺图、冲突和损坏按件报告。ZIP 拒绝路径穿越、链接、嵌套、过大展开量。单件 64 MiB，单文件 32 MiB，单 PNG 16 MiB / 1400 万像素，每批最多 200 件、2000 个文件。

本地识别服务 local/v1 保留名称、来源、候选、图像引用和可用的尺寸差值。只有可核实的模型标识或带版本几何指纹、尺寸和名称相符才复用模型。没有稳定依据时各自独立。同款不同工程可分别复核。外部 AI 未启用，importer.identify 的 adapter 为可选本地扩展点，任何外部调用都需另行明确授权。无自动确认阈值。

## 部署与恢复

- 首装在 Python 3.11 环境准备 Linux x86_64 wheel 到 work/f1/wheels，依赖见 [requirements](src/service/requirements.txt)。从仓库根运行 python nodes/F1.套车效果图库/src/package_service.py。打包器校验 F0 的正式版型 SHA。解包至独立的新版本目录，检查 install.sh 和 Nginx 片段后用 bash install.sh 首装。应用只监听 127.0.0.1:8856，一个 Gunicorn 进程，四线程，一个持久队列消费者。数据库自动创建 user_version=1，未定义的高版本不得降级覆盖。
- 代码位于 /opt/cover-fits/v1，current 为服务链接。/var/lib/cover-fits 下的 gallery.sqlite3、objects、uploads、incoming 属于持久资料。网页在独立的 /srv/car-publish/releases 下。站点升级不会清理资料。后续服务版本先在隔离库和独立端口验证，切换代码需先确认数据库兼容与在途任务。回滚服务时保留数据库与 objects，不加载较旧快照。首装无前版时可撤回 Nginx 的 cover-fits.conf 引用，先核对其他站点变更并执行 nginx -t。未修改共享账号表、产品中心数据库和 Blender 工程。
- 网站常规构建走 scripts/website.py build。使用较新线上数据时从已核对的完整发布目录执行 python scripts/website.py build-layout <目录> --gallery，然后 python scripts/website.py publish-layout <A2批次目录>。发布方锁内校验父版本。页面回退从当前线上数据重新打包先前界面，或在确认没有后续发布时将 /srv/www/car 原子切回已核实的上一版 car 链接。原始资产不随页面切换。
- 批量交接可用服务主机本地命令 import_delivery.py <单批交接目录> <manifest.json 的 SHA256>。限 cover-fits 系统账号和已获授权的交接，使用应用相同的分块、识别、版本与审计逻辑。仅处理 archives 点名的 ZIP。保留交接目录、清单和回执。相同包的幂等键固定。HTTP 端不能指定此身份。
- 在仓库根用 python nodes/F1.套车效果图库/src/sync.py <实例ID> --archive D:/Licheng/Backups/all_cars_data/cover-fits 单向拉取。ECS 在 /var/backups/cover-fits 按 UTC 时间记录 SQLite 一致性快照、对象、未完成上传及角色文件。首次将交接原件在本地按 SHA 预置到 archive/objects 也会重新校验。增量下载缺少或损坏的对象，已完成哈希作为断点，水位倒退拒绝同步。同步不修改线上业务。当前按需执行，无定时清理，定期检查磁盘及归档包占用。
- 完成同步后 python scripts/run_nodes.py --nodes cover-fit-gallery。正式计算只读已登记接口和 data，不联网。A0 或 F0 更新需重跑核对并更新服务包中的版型索引。来源失效时输出待核，不主动重写历史。
- 隔离恢复使用 python nodes/F1.套车效果图库/tests/restore_browser.py <已核验备份目录>，依赖当前 A2 基线、产品中心 Catalog 副本与已备测试样本。生产恢复须先在新目录复核 backup.verify、全部资产哈希、当前版本和墓碑。核对最新审计水位并补齐快照之后的合法修订后再切换。禁止直接以旧库覆盖生产。恢复点见验收报告。
