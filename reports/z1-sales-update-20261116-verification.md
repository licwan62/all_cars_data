# 流水线打通验证

| 节点 | 状态 | 测试 | 重建 |
| --- | --- | --- | --- |
| nodes/00.自动化尺寸抓取器 | OK | — | — |
| nodes/01.整理尺寸库 | OK | — | — |
| nodes/02.分类结构审核 | OK | — | — |
| nodes/02.销量评估 | OK | — | — |
| nodes/02.代码映射 | OK | — | — |
| nodes/03.车形分类核定 | OK | — | — |
| nodes/A0.尺码计算 | OK | — | — |
| nodes/A1.压缩尺寸信息 | OK | — | — |
| nodes/B0.差评分析 | OK | — | — |
| nodes/B1.压缩定制评分 | OK | — | — |
| nodes/F0.定制分析 | WARN | — | — |
| nodes/C1.车型代表分析 | OK | — | — |
| nodes/E0.尺寸分析 | OK | — | — |
| nodes/X1.尺寸迭代 | 待接入 | — | — |
| nodes/X2.尺码簇分析 | 历史保留 | — | — |
| nodes/M0.车型年覆盖 | OK | — | — |
| nodes/A2.网站发布 | WARN | — | — |
| nodes/Z1.链接运营 | OK | — | — |

仓库级测试 `tests/`：未运行

## 全局问题

- dimension-crawler: HTML 展示待刷新（运行 build_node_html.py）
- dimension-library: HTML 展示待刷新（运行 build_node_html.py）
- structure-review: HTML 展示待刷新（运行 build_node_html.py）
- sales-estimation: HTML 展示待刷新（运行 build_node_html.py）
- code-mapping: HTML 展示待刷新（运行 build_node_html.py）
- shape-classification: HTML 展示待刷新（运行 build_node_html.py）
- size-calculation: HTML 展示待刷新（运行 build_node_html.py）
- size-compression: HTML 展示待刷新（运行 build_node_html.py）
- negative-review-analysis: HTML 展示待刷新（运行 build_node_html.py）
- compression-scoring: HTML 展示待刷新（运行 build_node_html.py）
- representative-model: HTML 展示待刷新（运行 build_node_html.py）
- size-analysis: HTML 展示待刷新（运行 build_node_html.py）
- dimension-iteration: HTML 展示待刷新（运行 build_node_html.py）
- size-cluster-analysis: HTML 展示待刷新（运行 build_node_html.py）
- model-year-coverage: HTML 展示待刷新（运行 build_node_html.py）
- website-publish: HTML 展示待刷新（运行 build_node_html.py）

## 节点问题

### nodes/03.车形分类核定
- 说明：上游 dimension-library 的使用版本未经运行记录核实（发布时版本）

### nodes/B1.压缩定制评分
- 说明：按需待刷新：上游 nodes/A0.尺码计算 已变化（记录 20261101_07，当前 20261112_07）：US/全量/全量表.csv

### nodes/F0.定制分析
- 提示：本节点规则在 20261112_01 发布后已变化：新增 data/pdf/Chevrolet Corvette_C3&C8_475-115.pdf, data/pdf/Chevrolet Corvette_C4-7_450-115.pdf, data/pdf/Dodge Challenger_505-125(+12×2).pdf, data/pdf/Dodge Charger_0623_515×135.pdf, data/pdf/Dodge Charger_2426_540×135.pdf, data/pdf/Ford Bronco_2DR_440-160(+12x2).pdf, data/pdf/Ford Bronco_4DR_490-160(+12x2).pdf, data/pdf/Ford Mustang_01036504_470-115.pdf, data/pdf/Ford Mustang_01036973_490-115.pdf, data/pdf/Ford Mustang_01039426_505-125.pdf, data/pdf/Jeep Wrangler_2DR_430-160(+12x2).pdf, data/pdf/Jeep Wrangler_4DR_485-165(+12x2).pdf, data/pdf/Kia Soul_16031025_425-135.pdf, data/pdf/Land Rover Range Rover Sport_33010613_480-145(+12x2).pdf, data/pdf/Land Rover Range Rover Sport_33011426_505-160(+12x2).pdf, data/pdf/MINI Cooper_2DR_32001426_390-125.pdf, data/pdf/MINI Cooper_4DR_32001426_405-125.pdf, data/pdf/MINI Countryman_32031116_415-130.pdf, data/pdf/MINI Countryman_32031726_440-140.pdf, data/pdf/Porsche 911_B_430-115.pdf, data/pdf/Porsche 911_NEW_445-120.pdf, data/pdf/Subaru Crosstrek_450-130.pdf, data/pdf/Subaru Outback_485-145.pdf, data/pdf/Subaru Outback_SP_445-125.pdf, data/pdf/Tesla Model 3_475-130.pdf, data/pdf/Tesla Model S_475-130.pdf, data/pdf/Tesla Model X_505-145.pdf, data/pdf/Tesla Model Y_480-145.pdf, data/pdf/Toyota Prius_02080426_460-125.pdf, data/pdf/Toyota Prius_02211219_400-125.pdf, data/pdf/Toyota Prius_02261217_460-130.pdf, data/pdf/定制版型档案.json, data/pdf/拆分核对说明.md, data/参考/定制车衣/combined/TESLA-XY3S_带散热.pdf, data/参考/版型原始PDF/BRONCO-2DR&4DR.pdf, data/参考/版型原始PDF/CHARGER.pdf, data/参考/版型原始PDF/COOPER.pdf, data/参考/版型原始PDF/CORVETTE.pdf, data/参考/版型原始PDF/COUNTRYMAN.pdf, data/参考/版型原始PDF/CROSSTREK&OUTBACK-SP.pdf, data/参考/版型原始PDF/DODGE-CHALLENGER.pdf, data/参考/版型原始PDF/Land Rover Range Rover Sport.pdf, data/参考/版型原始PDF/MUSTANG.pdf, data/参考/版型原始PDF/POSCHE-911.pdf, data/参考/版型原始PDF/PRIUS(C&V).pdf, data/参考/版型原始PDF/SOUL.pdf, data/参考/版型原始PDF/TESLA-XY3S.pdf, data/参考/版型原始PDF/TESLA-XY3S_带散热.pdf, data/参考/版型原始PDF/WRANGLER-2&4DR.pdf, data/参考/版型原始PDF/WRANGLER-2&4DR_标识增强.pdf, data/版型拆分规则.json
- 说明：按需待刷新：上游 nodes/A0.尺码计算 已变化（记录 20261101_07，当前 20261112_07）：US/全量/全量表.csv
- 说明：按需待刷新：上游 nodes/02.代码映射 已变化（记录 20261019_02，当前 20261112_01）：尺寸编码映射.csv

### nodes/C1.车型代表分析
- 说明：按需待刷新：上游 nodes/A0.尺码计算 已变化（记录 20261101_07，当前 20261112_07）：US/全量/全量表.csv
- 说明：按需待刷新：上游 nodes/A1.压缩尺寸信息 已变化（记录 20261101_03，当前 20261112_07）：US/压缩尺码表.csv

### nodes/E0.尺寸分析
- 说明：按需待刷新：上游 nodes/A0.尺码计算 已变化（记录 20261101_07，当前 20261112_07）：US/全量/全量表.csv

### nodes/X1.尺寸迭代
- 说明：上游 dimension-library、shape-classification、size-calculation 的使用版本未经运行记录核实（发布时版本）
- 说明：无登记交付（pending：尺寸迭代候选），不代表交付已验证

### nodes/X2.尺码簇分析
- 说明：上游 size-calculation 的使用版本未经运行记录核实（发布时版本）

### nodes/A2.网站发布
- 提示：引用的输入路径不存在：src/skeleton/tools/validate_generated_data.py: config
