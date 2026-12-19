# 发布报告

- 节点：`sales-estimation`（`nodes/02.销量评估`）
- 版本：`20261210_02`
- 发布时间：`2026-12-10T12:14:46+08:00`
- 发布原因：交付物变化：原子销量.json、原子销量待核.json、市场潜力.json；上游输入变化；规则变化（修改 data/销量依据/allocation_weights.csv, data/销量依据/model_year_sales_holdouts.csv）。

## 规则（data/）

- 相对上一版本：修改 data/销量依据/allocation_weights.csv, data/销量依据/model_year_sales_holdouts.csv。

## 上游输入依据

- `dimension-library` `20261210_02`：运行批次实际读取，4 个文件。
- `dimension-crawler` `20261112_04`：运行批次实际读取，8 个文件。

## 身份承接

- `原子销量.json` ← `dimension-library` `尺寸库_US.json`（equal）：通过。
- `RU代理销量.json` ← `dimension-library` `尺寸库_RU.json`（equal）：通过。
- `市场潜力.json` ← `dimension-library` `尺寸库_US.json`（equal）：通过。

## 交付物与变更

### `原子销量.json`

- 内容已变化：17175 行 → 17180 行；存于 `nodes/02.销量评估/artifacts/2026-12-10_01_json-node/output/原子销量-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `原子销量待核.json`

- 内容已变化：1967 行 → 1988 行；存于 `nodes/02.销量评估/artifacts/2026-12-10_01_json-node/output/原子销量待核-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `RU代理销量.json`

- 内容未变化；引用 `nodes/02.销量评估/artifacts/2026-11-12_01_json-interface-migration/output/RU代理销量-20261112_01.json`，未复制。

### `市场潜力.json`

- 内容已变化：6352 行 → 6365 行；存于 `nodes/02.销量评估/artifacts/2026-12-10_01_json-node/output/市场潜力-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `积加销量.json`

- 内容未变化；引用 `nodes/02.销量评估/artifacts/2026-11-17_01_json-node/output/积加销量-20261117_01.json`，未复制。
