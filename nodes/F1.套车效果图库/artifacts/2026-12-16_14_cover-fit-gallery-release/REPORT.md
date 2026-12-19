# 发布报告

- 节点：`cover-fit-gallery`（`nodes/F1.套车效果图库`）
- 版本：`20261216_14`
- 发布时间：`2026-12-16T12:24:15+08:00`
- 发布原因：交付物变化：US/车型关联.json、同步水位.json、套车效果索引.json、尺码关联.json、待核记录.json、版型关联.json、版本记录.json；上游输入变化；规则变化（修改 data/snapshot.json, data/交接依据.json）。

## 规则（data/）

- 相对上一版本：修改 data/snapshot.json, data/交接依据.json。

## 上游输入依据

- `size-calculation` `20261211_164`：运行批次实际读取，3 个文件。
- `custom-analysis` `20261216_02`：运行批次实际读取，1 个文件。

## 身份承接

- `US/车型关联.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/车型关联.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/车型关联.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `套车效果索引.json`

- 内容已变化：38 行 → 39 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/套车效果索引-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺码关联.json`

- 内容已变化：55 行 → 62 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/尺码关联-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `版型关联.json`

- 内容已变化：35 行 → 39 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/版型关联-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `版本记录.json`

- 内容已变化：41 行 → 42 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/版本记录-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `待核记录.json`

- 内容已变化：12 行 → 9 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/待核记录-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `同步水位.json`

- 内容已变化：1 行 → 1 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/同步水位-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US/车型关联.json`

- 内容已变化：55 行 → 62 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_13_cover-fit-gallery/output/US/车型关联-20261216_13.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `EU/车型关联.json`

- 内容未变化；引用 `nodes/F1.套车效果图库/artifacts/2026-12-15_01_cover-fit-gallery/output/US/车型关联-20261215_01.json`，未复制。

### `RU/车型关联.json`

- 内容未变化；引用 `nodes/F1.套车效果图库/artifacts/2026-12-15_01_cover-fit-gallery/output/US/车型关联-20261215_01.json`，未复制。
