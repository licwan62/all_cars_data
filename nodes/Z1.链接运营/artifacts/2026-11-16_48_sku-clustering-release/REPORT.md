# 发布报告

- 节点：`sku-clustering`（`nodes/Z1.链接运营`）
- 版本：`20261116_48`
- 发布时间：`2026-11-16T10:13:25+08:00`
- 发布原因：交付物变化：批次台账.json、普通车/上架链接明细.json、普通车/尺码发货核对.json、普通车/待确认清单.json、普通车/链接分析报告.json、普通车/链接适配依据.json、经营汇总.json、资料登记.json；规则变化（修改 data/README.md, data/链接/普通/发货/待确认/26.11.18-普通车新发货发货单.csv, data/链接/皮卡/发货/已确认/26.11.18-皮卡补货发货单.csv）。

## 规则（data/）

- 相对上一版本：修改 data/README.md, data/链接/普通/发货/待确认/26.11.18-普通车新发货发货单.csv, data/链接/皮卡/发货/已确认/26.11.18-皮卡补货发货单.csv。

## 上游输入依据

- `size-calculation` `20261112_07`：运行批次实际读取，2 个文件。
- `negative-review-analysis` `20261112_01`：运行批次实际读取，1 个文件。
- `sales-estimation` `20261112_01`：运行批次实际读取，1 个文件。

## 身份承接

- `发货评估身份映射.json` ← `size-calculation` `US/全量/全量表.json`（equal）：通过。

## 交付物与变更

### `全量车型发货评估明细.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_04_shipment-operations/output/全量车型发货评估明细-20261116_04.json`，未复制。

### `发货评估身份映射.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_04_shipment-operations/output/发货评估身份映射-20261116_04.json`，未复制。

### `W型车发货评估.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_04_shipment-operations/output/W型车发货评估-20261116_04.json`，未复制。

### `皮卡发货评估.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_04_shipment-operations/output/皮卡发货评估-20261116_04.json`，未复制。

### `普通车发货评估.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_04_shipment-operations/output/普通车发货评估-20261116_04.json`，未复制。

### `灰度匹配审核.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_02_shipment-operations/output/灰度匹配审核-20261115_02.json`，未复制。

### `皮卡/链接字段审核.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_02_shipment-operations/output/皮卡/链接字段审核-20261115_02.json`，未复制。

### `皮卡/上架链接明细.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_11_shipment-operations/output/皮卡/上架链接明细-20261115_11.json`，未复制。

### `皮卡/发货分配核对.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_11_shipment-operations/output/皮卡/发货分配核对-20261115_11.json`，未复制。

### `皮卡/SKU发货数量.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_11_shipment-operations/output/皮卡/SKU发货数量-20261115_11.json`，未复制。

### `皮卡/链接分析报告.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_11_shipment-operations/output/皮卡/链接分析报告-20261115_11.json`，未复制。

### `普通车/上架链接明细.json`

- 内容已变化：168 行 → 165 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/普通车/上架链接明细-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `普通车/链接适配依据.json`

- 内容已变化：609 行 → 593 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/普通车/链接适配依据-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `普通车/尺码发货核对.json`

- 内容已变化：45 行 → 44 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/普通车/尺码发货核对-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `普通车/待确认清单.json`

- 内容已变化：37 行 → 37 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/普通车/待确认清单-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `普通车/链接分析报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/普通车/链接分析报告-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `批次台账.json`

- 内容已变化：388 行 → 383 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/批次台账-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `经营汇总.json`

- 内容已变化：388 行 → 383 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/经营汇总-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `销量明细.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_38_shipment-operations/output/销量明细-20261116_38.json`，未复制。

### `库存明细.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_41_shipment-operations/output/库存明细-20261116_41.json`，未复制。

### `差评明细.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_02_shipment-operations/output/差评明细-20261115_02.json`，未复制。

### `关键词明细.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-15_02_shipment-operations/output/关键词明细-20261115_02.json`，未复制。

### `资料登记.json`

- 内容已变化：44 行 → 44 行；存于 `nodes/Z1.链接运营/artifacts/2026-11-16_47_shipment-operations/output/资料登记-20261116_47.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `广告活动匹配审核.json`

- 内容未变化；引用 `nodes/Z1.链接运营/artifacts/2026-11-16_38_shipment-operations/output/广告活动匹配审核-20261116_38.json`，未复制。
