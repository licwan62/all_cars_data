# 发布报告

- 节点：`size-compression`（`nodes/A1.压缩尺寸信息`）
- 版本：`20261217_02`
- 发布时间：`2026-12-17T12:29:18+08:00`
- 发布原因：交付物变化：HNT/压缩尺码表_皮卡.json、HNT/压缩来源.json、RU/压缩来源.json、TM/压缩尺码表_皮卡.json、TM/压缩来源.json、TM_拆分/压缩尺码表_皮卡.json、TM_拆分/压缩来源.json、US/压缩尺码表_皮卡.json、US/压缩来源.json；上游输入变化；规则变化（修改 data/车型组合.tsv）。

## 规则（data/）

- 相对上一版本：修改 data/车型组合.tsv。

## 上游输入依据

- `size-calculation` `20261217_02`：运行批次实际读取，6 个文件。
- `code-mapping` `20261217_02`：运行批次实际读取，1 个文件。

## 身份承接

- `US/压缩来源.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/压缩来源.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/压缩来源.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `US/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/US/压缩尺码表-20261206_04.json`，未复制。

### `US/压缩尺码表_皮卡.json`

- 内容已变化：148 行 → 185 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/US/压缩尺码表_皮卡-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US/压缩来源.json`

- 内容已变化：6374 行 → 6404 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/US/压缩来源-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/HNT/压缩尺码表-20261206_04.json`，未复制。

### `HNT/压缩尺码表_皮卡.json`

- 内容已变化：138 行 → 178 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/HNT/压缩尺码表_皮卡-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩来源.json`

- 内容已变化：6377 行 → 6407 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/HNT/压缩来源-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM/压缩尺码表-20261206_04.json`，未复制。

### `TM/压缩尺码表_皮卡.json`

- 内容已变化：148 行 → 185 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/US/压缩尺码表_皮卡-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩来源.json`

- 内容已变化：6375 行 → 6405 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/TM/压缩来源-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM_拆分/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM_拆分/压缩尺码表-20261206_04.json`，未复制。

### `TM_拆分/压缩尺码表_皮卡.json`

- 内容已变化：41 行 → 61 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/TM_拆分/压缩尺码表_皮卡-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM_拆分/压缩来源.json`

- 内容已变化：6379 行 → 6409 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/TM_拆分/压缩来源-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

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

- 内容已变化：13641 行 → 13641 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/RU/压缩来源-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
