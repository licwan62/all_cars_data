# 发布报告

- 节点：`size-compression`（`nodes/A1.压缩尺寸信息`）
- 版本：`20261205_03`
- 发布时间：`2026-12-05T21:19:17+08:00`
- 发布原因：交付物变化：EU/压缩尺码表.json、EU/压缩尺码表_皮卡.json、EU/压缩来源.json、HNT/压缩尺码表.json、HNT/压缩尺码表_皮卡.json、HNT/压缩来源.json、RU/压缩尺码表.json、RU/压缩尺码表_皮卡.json、RU/压缩来源.json、TM/压缩尺码表.json、TM/压缩尺码表_皮卡.json、TM/压缩来源.json、TM_拆分/压缩尺码表.json、TM_拆分/压缩尺码表_皮卡.json、TM_拆分/压缩来源.json、US/压缩尺码表.json、US/压缩尺码表_皮卡.json、US/压缩来源.json；规则变化（修改 data/车型组合.tsv）。

## 规则（data/）

- 相对上一版本：修改 data/车型组合.tsv。

## 上游输入依据

- `size-calculation` `20261117_02`：运行批次实际读取，6 个文件。
- `code-mapping` `20261117_03`：运行批次实际读取，1 个文件。

## 身份承接

- `US/压缩来源.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/压缩来源.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/压缩来源.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `US/压缩尺码表.json`

- 内容已变化：1721 行 → 1726 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/US/压缩尺码表-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US/压缩尺码表_皮卡.json`

- 内容已变化：147 行 → 147 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/US/压缩尺码表_皮卡-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `US/压缩来源.json`

- 内容已变化：6397 行 → 6361 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/US/压缩来源-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩尺码表.json`

- 内容已变化：1551 行 → 1556 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/HNT/压缩尺码表-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩尺码表_皮卡.json`

- 内容已变化：137 行 → 137 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/HNT/压缩尺码表_皮卡-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `HNT/压缩来源.json`

- 内容已变化：6412 行 → 6364 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/HNT/压缩来源-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩尺码表.json`

- 内容已变化：1576 行 → 1581 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/TM/压缩尺码表-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩尺码表_皮卡.json`

- 内容已变化：147 行 → 147 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/US/压缩尺码表_皮卡-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM/压缩来源.json`

- 内容已变化：6410 行 → 6362 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/TM/压缩来源-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM_拆分/压缩尺码表.json`

- 内容已变化：1145 行 → 1152 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/TM_拆分/压缩尺码表-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM_拆分/压缩尺码表_皮卡.json`

- 内容已变化：38 行 → 38 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/TM_拆分/压缩尺码表_皮卡-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `TM_拆分/压缩来源.json`

- 内容已变化：6421 行 → 6352 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/TM_拆分/压缩来源-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `EU/压缩尺码表.json`

- 内容已变化：5256 行 → 5256 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/EU/压缩尺码表-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `EU/压缩尺码表_皮卡.json`

- 内容已变化：1163 行 → 1163 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/EU/压缩尺码表_皮卡-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `EU/压缩来源.json`

- 内容已变化：29595 行 → 29595 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/EU/压缩来源-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `RU/压缩尺码表.json`

- 内容已变化：7090 行 → 7086 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/RU/压缩尺码表-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `RU/压缩尺码表_皮卡.json`

- 内容已变化：401 行 → 401 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/RU/压缩尺码表_皮卡-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `RU/压缩来源.json`

- 内容已变化：13645 行 → 13645 行；存于 `nodes/A1.压缩尺寸信息/artifacts/2026-12-05_02_json-node/output/RU/压缩来源-20261205_02.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
