# 发布报告

- 节点：`dimension-library`（`nodes/01.整理尺寸库`）
- 版本：`20261217_05`
- 发布时间：`2026-12-17T13:14:40+08:00`
- 发布原因：交付物变化：US_CK原厂车型.json、US_CK子车型目录.json、US_CK组合尺寸对应.json、尺寸库.json、尺寸库_US.json；规则变化（修改 data/us/README.md, data/us/chevrolet_ck/factory_models.csv；新增 data/us/chevrolet_ck/inheritance.json）。

## 规则（data/）

- 相对上一版本：修改 data/us/README.md, data/us/chevrolet_ck/factory_models.csv；新增 data/us/chevrolet_ck/inheritance.json。

## 上游输入依据

- `dimension-crawler` `20261112_04`：运行批次实际读取，8 个文件。

## 交付物与变更

### `尺寸库.json`

- 内容已变化：49373 行 → 49883 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-17_04_json-node/output/尺寸库-20261217_04.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺寸库_US.json`

- 内容已变化：6395 行 → 6905 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-17_04_json-node/output/尺寸库_US-20261217_04.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺寸库_EU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/尺寸库_EU-20261112_01.json`，未复制。

### `尺寸库_RU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-12-11_174_json-node/output/尺寸库_RU-20261211_174.json`，未复制。

### `US_ID迁移.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-12-10_01_json-node/output/US_ID迁移-20261210_01.json`，未复制。

### `US_拆分候选.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_拆分候选-20261112_01.json`，未复制。

### `US_拆分待核.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_拆分待核-20261112_01.json`，未复制。

### `US_补库核对.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_补库核对-20261112_01.json`，未复制。

### `US_补库待核.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/US_补库待核-20261112_01.json`，未复制。

### `US_CK组合尺寸对应.json`

- 内容已变化：742 行 → 745 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-17_04_json-node/output/US_CK组合尺寸对应-20261217_04.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US_CK子车型目录.json`

- 内容已变化：21 行 → 21 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-17_04_json-node/output/US_CK子车型目录-20261217_04.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US_CK原厂车型.json`

- 内容已变化：572 行 → 593 行；存于 `nodes/01.整理尺寸库/artifacts/2026-12-17_04_json-node/output/US_CK原厂车型-20261217_04.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `EU_ID迁移.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/EU_ID迁移-20261112_01.json`，未复制。

### `来源映射_EU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/来源映射_EU-20261112_01.json`，未复制。

### `来源映射_RU.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-11-12_01_json-interface-migration/output/来源映射_RU-20261112_01.json`，未复制。

### `车型名称规则.json`

- 内容未变化；引用 `nodes/01.整理尺寸库/artifacts/2026-12-17_01_json-node/output/车型名称规则-20261217_01.json`，未复制。
