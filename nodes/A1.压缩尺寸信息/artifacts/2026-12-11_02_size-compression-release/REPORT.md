# 发布报告

- 节点：`size-compression`（`nodes/A1.压缩尺寸信息`）
- 版本：`20261211_02`
- 发布时间：`2026-12-11T09:19:00+08:00`
- 发布原因：交付物变化：RU/压缩尺码表.json、RU/压缩尺码表_皮卡.json、RU/压缩来源.json；上游输入变化。

## 规则（data/）

- 与上一版本相同。

## 上游输入依据

- `size-calculation` `20261211_164`：运行批次实际读取，6 个文件。
- `code-mapping` `20261210_02`：运行批次实际读取，1 个文件。

## 身份承接

- `US/压缩来源.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/压缩来源.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/压缩来源.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `US/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/US/压缩尺码表-20261206_04.json`，未复制。

### `US/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/US/压缩尺码表_皮卡-20261210_04.json`，未复制。

### `US/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/US/压缩来源-20261210_04.json`，未复制。

### `HNT/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/HNT/压缩尺码表-20261206_04.json`，未复制。

### `HNT/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/HNT/压缩尺码表_皮卡-20261210_04.json`，未复制。

### `HNT/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/HNT/压缩来源-20261210_04.json`，未复制。

### `TM/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM/压缩尺码表-20261206_04.json`，未复制。

### `TM/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/US/压缩尺码表_皮卡-20261210_04.json`，未复制。

### `TM/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/TM/压缩来源-20261210_04.json`，未复制。

### `TM_拆分/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM_拆分/压缩尺码表-20261206_04.json`，未复制。

### `TM_拆分/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/TM_拆分/压缩尺码表_皮卡-20261210_04.json`，未复制。

### `TM_拆分/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-10_04_json-node/output/TM_拆分/压缩来源-20261210_04.json`，未复制。

### `EU/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_05_json-node/output/EU/压缩尺码表-20261205_05.json`，未复制。

### `EU/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_05_json-node/output/EU/压缩尺码表_皮卡-20261205_05.json`，未复制。

### `EU/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_01_json-node/output/EU/压缩来源-20261206_01.json`，未复制。

### `RU/压缩尺码表.json`

- 内容已变化：7085 行 → 7063 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-11_01_json-node/output/RU/压缩尺码表-20261211_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `RU/压缩尺码表_皮卡.json`

- 内容已变化：401 行 → 403 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-11_01_json-node/output/RU/压缩尺码表_皮卡-20261211_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `RU/压缩来源.json`

- 内容已变化：13645 行 → 13641 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-11_01_json-node/output/RU/压缩来源-20261211_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
