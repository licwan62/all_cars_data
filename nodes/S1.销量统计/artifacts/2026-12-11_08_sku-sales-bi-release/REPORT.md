# 发布报告

- 节点：`sku-sales-bi`（`nodes/S1.销量统计`）
- 版本：`20261211_08`
- 发布时间：`2026-12-11T18:22:16+08:00`
- 发布原因：交付物变化：皮卡销量BI.json；规则变化（修改 data/映射来源.md, data/皮卡SKU对应.csv）。

## 规则（data/）

- 相对上一版本：修改 data/映射来源.md, data/皮卡SKU对应.csv。

## 上游输入依据

- `size-calculation` `20261211_164`：运行批次实际读取，1 个文件。

## 交付物与变更

### `皮卡销量BI.json`

- 内容已变化：None 行 → None 行；存于 `nodes/S1.销量统计/artifacts/2026-12-11_07_pickup-sales/output/皮卡销量BI-20261211_07.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
