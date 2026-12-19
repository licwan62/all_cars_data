# 发布报告

- 节点：`size-compression`（`nodes/A1.压缩尺寸信息`）
- 版本：`20261217_11`
- 发布时间：`2026-12-17T13:36:40+08:00`
- 发布原因：交付物变化：HNT/压缩尺码表_皮卡.json、HNT/压缩来源.json、TM/压缩尺码表_皮卡.json、TM/压缩来源.json、US/压缩尺码表_皮卡.json、US/压缩来源.json；上游输入变化。

## 规则（data/）

- 与上一版本相同。

## 上游输入依据

- `size-calculation` `20261217_11`：运行批次实际读取，6 个文件。
- `code-mapping` `20261217_05`：运行批次实际读取，1 个文件。

## 身份承接

- `US/压缩来源.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/压缩来源.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/压缩来源.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `US/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/US/压缩尺码表-20261206_04.json`，未复制。

### `US/压缩尺码表_皮卡.json`

- 内容已变化：213 行 → 208 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_10_json-node/output/US/压缩尺码表_皮卡-20261217_10.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US/压缩来源.json`

- 内容已变化：6914 行 → 6914 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_10_json-node/output/US/压缩来源-20261217_10.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/HNT/压缩尺码表-20261206_04.json`，未复制。

### `HNT/压缩尺码表_皮卡.json`

- 内容已变化：208 行 → 203 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_10_json-node/output/HNT/压缩尺码表_皮卡-20261217_10.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩来源.json`

- 内容已变化：6917 行 → 6923 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_10_json-node/output/HNT/压缩来源-20261217_10.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM/压缩尺码表-20261206_04.json`，未复制。

### `TM/压缩尺码表_皮卡.json`

- 内容已变化：213 行 → 208 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_10_json-node/output/US/压缩尺码表_皮卡-20261217_10.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩来源.json`

- 内容已变化：6915 行 → 6915 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_10_json-node/output/TM/压缩来源-20261217_10.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM_拆分/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM_拆分/压缩尺码表-20261206_04.json`，未复制。

### `TM_拆分/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_07_json-node/output/TM_拆分/压缩尺码表_皮卡-20261217_07.json`，未复制。

### `TM_拆分/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_07_json-node/output/TM_拆分/压缩来源-20261217_07.json`，未复制。

### `EU/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_05_json-node/output/EU/压缩尺码表-20261205_05.json`，未复制。

### `EU/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_05_json-node/output/EU/压缩尺码表_皮卡-20261205_05.json`，未复制。

### `EU/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_01_json-node/output/EU/压缩来源-20261206_01.json`，未复制。

### `RU/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-11_01_json-node/output/RU/压缩尺码表-20261211_01.json`，未复制。

### `RU/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-11_01_json-node/output/RU/压缩尺码表_皮卡-20261211_01.json`，未复制。

### `RU/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/RU/压缩来源-20261217_01.json`，未复制。
