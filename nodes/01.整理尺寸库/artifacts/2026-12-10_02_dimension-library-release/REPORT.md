# 发布报告

- 节点：`dimension-library`（`nodes/01.整理尺寸库`）
- 版本：`20261210_02`
- 发布时间：`2026-12-10T12:10:58+08:00`
- 发布原因：交付物变化：US_ID迁移.json、尺寸库.json、尺寸库_US.json；规则变化（新增 data/us/super_duty_length_sources.json, data/us/super_duty_lengths.csv）。

## 规则（data/）

- 相对上一版本：新增 data/us/super_duty_length_sources.json, data/us/super_duty_lengths.csv。

## 上游输入依据

- `dimension-crawler` `20261112_04`：运行批次实际读取，8 个文件。

## 交付物与变更

### `尺寸库.json`

- 内容已变化：49330 行 → 49343 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-10_01_json-node/output/尺寸库-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺寸库_US.json`

- 内容已变化：6352 行 → 6365 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-10_01_json-node/output/尺寸库_US-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺寸库_EU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/尺寸库_EU-20261112_01.json`，未复制。

### `尺寸库_RU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/尺寸库_RU-20261112_01.json`，未复制。

### `US_ID迁移.json`

- 内容已变化：13 行 → 36 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-10_01_json-node/output/US_ID迁移-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US_拆分候选.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_拆分候选-20261112_01.json`，未复制。

### `US_拆分待核.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_拆分待核-20261112_01.json`，未复制。

### `US_补库核对.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_补库核对-20261112_01.json`，未复制。

### `US_补库待核.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_补库待核-20261112_01.json`，未复制。

### `EU_ID迁移.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/EU_ID迁移-20261112_01.json`，未复制。

### `来源映射_EU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/来源映射_EU-20261112_01.json`，未复制。

### `来源映射_RU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/来源映射_RU-20261112_01.json`，未复制。

### `车型名称规则.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_05_json-node/output/车型名称规则-20261112_05.json`，未复制。
