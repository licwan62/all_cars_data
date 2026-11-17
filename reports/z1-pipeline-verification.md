# 流水线打通验证

| 节点 | 状态 | 测试 | 重建 |
| --- | --- | --- | --- |
| nodes/00.自动化尺寸抓取器 | OK | 5 passed in 0.16s | — |
| nodes/01.整理尺寸库 | OK | 59 passed in 7.02s | — |
| nodes/02.分类结构审核 | OK | 27 passed in 0.09s | — |
| nodes/02.销量评估 | OK | 34 passed in 2.76s | — |
| nodes/02.代码映射 | OK | 19 passed in 0.74s | — |
| nodes/03.车形分类核定 | OK | 126 passed in 4.11s | — |
| nodes/A0.尺码计算 | OK | 98 passed, 11 subtests passed in 12.00s | — |
| nodes/A1.压缩尺寸信息 | OK | 44 passed in 11.84s | — |
| nodes/B0.差评分析 | OK | 18 passed in 0.97s | — |
| nodes/B1.压缩定制评分 | OK | 14 passed in 0.05s | — |
| nodes/F0.定制分析 | FAIL | 2 failed, 21 passed in 0.68s | — |
| nodes/C1.车型代表分析 | OK | 4 passed in 0.03s | — |
| nodes/E0.尺寸分析 | OK | 3 passed in 0.76s | — |
| nodes/X1.尺寸迭代 | 待接入 | 4 passed, 5 subtests passed in 0.49s | — |
| nodes/X2.尺码簇分析 | 历史保留 | — | — |
| nodes/M0.车型年覆盖 | OK | 20 passed in 0.09s | — |
| nodes/A2.网站发布 | FAIL | 1 failed, 102 passed, 1 skipped in 9.53s | — |
| nodes/Z1.链接运营 | OK | 59 passed in 0.85s | — |

仓库级测试 `tests/`：8 errors in 1.10s

## 全局问题

- 仓库级测试失败：8 errors in 1.10s

## 节点问题

### nodes/03.车形分类核定
- 说明：上游 dimension-library 的使用版本未经运行记录核实（发布时版本）

### nodes/B1.压缩定制评分
- 说明：按需待刷新：上游 nodes/A0.尺码计算 已变化（记录 20261101_07，当前 20261112_07）：US/全量/全量表.csv

### nodes/F0.定制分析
- 错误：测试失败 tests: 2 failed, 21 passed in 0.68s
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
- 错误：测试失败 tests: 1 failed, 102 passed, 1 skipped in 9.53s
- 提示：引用的输入路径不存在：src/skeleton/tools/validate_generated_data.py: config
