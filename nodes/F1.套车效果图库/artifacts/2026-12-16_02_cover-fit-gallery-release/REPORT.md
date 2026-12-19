# 发布报告

- 节点：`cover-fit-gallery`（`nodes/F1.套车效果图库`）
- 版本：`20261216_02`
- 发布时间：`2026-12-16T11:18:47+08:00`
- 发布原因：交付物变化：US/车型关联.json、同步水位.json、套车效果索引.json、尺码关联.json、待核记录.json、版型关联.json；规则变化（修改 data/snapshot.json）。

## 规则（data/）

- 相对上一版本：修改 data/snapshot.json。

## 上游输入依据

- `size-calculation` `20261211_164`：运行批次实际读取，3 个文件。
- `custom-analysis` `20261215_07`：运行批次实际读取，1 个文件。

## 身份承接

- `US/车型关联.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/车型关联.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/车型关联.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `套车效果索引.json`

- 内容已变化：35 行 → 35 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_01_cover-fit-gallery/output/套车效果索引-20261216_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺码关联.json`

- 内容已变化：35 行 → 52 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_01_cover-fit-gallery/output/尺码关联-20261216_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `版型关联.json`

- 内容已变化：0 行 → 35 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_01_cover-fit-gallery/output/版型关联-20261216_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `版本记录.json`

- 内容未变化；引用 `nodes/F1.套车效果图库/artifacts/2026-12-15_07_cover-fit-gallery/output/版本记录-20261215_07.json`，未复制。

### `待核记录.json`

- 内容已变化：70 行 → 8 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_01_cover-fit-gallery/output/待核记录-20261216_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `同步水位.json`

- 内容已变化：1 行 → 1 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_01_cover-fit-gallery/output/同步水位-20261216_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US/车型关联.json`

- 内容已变化：0 行 → 52 行；存于 `nodes/F1.套车效果图库/artifacts/2026-12-16_01_cover-fit-gallery/output/US/车型关联-20261216_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `EU/车型关联.json`

- 内容未变化；引用 `nodes/F1.套车效果图库/artifacts/2026-12-15_01_cover-fit-gallery/output/US/车型关联-20261215_01.json`，未复制。

### `RU/车型关联.json`

- 内容未变化；引用 `nodes/F1.套车效果图库/artifacts/2026-12-15_01_cover-fit-gallery/output/US/车型关联-20261215_01.json`，未复制。
