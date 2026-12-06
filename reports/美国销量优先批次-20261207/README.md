# 美国销量优先批次（2026-12-07）

基线 `79a4e61d`（origin/main）。范围：US 参考名录（trimslate，26,980 车型年 / 5,696 MAKE/MODEL 原名）与 US 尺寸库（`json/dimension-library/尺寸库_US.json`，6,352 行）合并成 **5,861 个做图单元**，按美国销量分三批。**只做列表与排序，不含任何长宽高数据，也不核市场供售。**

## 销量来源与口径
- GoodCarBadCar《2025 U.S Auto Sales Figures – By Model》月度表，12 个月求和：<https://www.goodcarbadcar.net/2025-u-s-auto-sales-figures-by-model-all-vehicle-ranked-2/>（抓取日 2026-12-07；366 个车型名）。逐车型数字见 `us_sales_2025_by_nameplate.csv`。
- 口径为“车型名”级全年 2025 销量，跨代际合计，不分代际、车身。奔驰为零售季度数分摊，特斯拉为估算，F-Series 求和比官方 828,832 多 10（舍入）。交叉核对：厂商通稿/Cox/best-selling-cars.com 的 F-Series、Silverado、RAV4、CR-V、Camry、Tacoma 等数字一致；Equinox 不含 EV（274,356）。
- 没有 2025 分车型销量的车型（停产旧代、库外原名）排在第 3 批末尾，`sales_basis` 标明，按最新年款排序。

## 做图单元
- 来源 `US库`：尺寸库行按 (MAKE, MODEL, 车身, 代际, CAB) 合并，保留全部 `dimension_ids`；年份取并集。
- 来源 `trimslate未入库`：参考名录中未映射到尺寸库的原名，去掉驱动/动力后缀归并为车系；原名数量见 `trimslate_variants`。
- 来源 `销量车型库外(桩)`：有销量但库和名录都没有的车型（如 Tesla Cybertruck），年份取名录最近三年或 2024-2026，代际“待核”。
- 车型名到销量车型名的映射：库内 MODEL 规范名按前缀匹配、同一单元取最长匹配，另有 24 条显式别名（F-Series、Ram Pickup、Forte/K4、MKX/Nautilus 等，见脚本 ALIAS）。

## 三批规则
| 批 | 规则 | 单元数 |
|---|---|---:|
| 1 | 按 2025 销量降序，累计**现产代**（年份止于 2024 及以后）做图单元 ≤150；含 85 个车型名，最低销量 55,231 | 150 |
| 2 | 其余 2025 销量 ≥5,000 的车型现产代 | 206 |
| 3 | 其余：旧代、销量低于 5,000、无销量数据 | 5,505 |
第 1 批取 150 的理由：按已核算的 RU 统一透视流程，每个单元需要 1 次找图/认车 + 1 次 Codex 出图 + 1 次审图，150 张约为两个 Codex 节点几个额度窗口的量，可持续接续；批 2 同量级分两轮。

## 与俄罗斯已验收成品的重叠
`ru_reuse=strict`：车型名、车身相同，年份区间重叠且起始年相差 ≤1，RU 配置不带额外车型后缀；`candidate`：同品牌、车型名相近或车身相同但配置有差异，只作参考，仍须认车。皮卡一律不判 strict。RU 行号、原件 SHA256、OSS 键见 `ru_row`、`ru_sha256`、`ru_object_key`。

## 文件
- `us_priority_batches.json/csv`：全部单元，按 `seq` 排序；`status=待核对尺寸(交Codex)` 仅表示尺寸未核，**不是做图状态**。
- `us_sales_2025_by_nameplate.csv`、`build_batches.py`、`write_out.py`（复现脚本，路径为本机工作目录）。
