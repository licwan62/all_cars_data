# 发布报告

- 节点：`size-compression`（`nodes/A1.压缩尺寸信息`）
- 版本：`20261217_05`
- 发布时间：`2026-12-17T12:38:02+08:00`
- 发布原因：上游输入变化。

## 规则（data/）

- 与上一版本相同。

## 上游输入依据

- `size-calculation` `20261217_05`：运行批次实际读取，6 个文件。
- `code-mapping` `20261217_02`：运行批次实际读取，1 个文件。

## 身份承接

- `US/压缩来源.json` ← `size-calculation` `US/全量/全量表.json`（subset）：通过。
- `EU/压缩来源.json` ← `size-calculation` `EU/全量/全量表.json`（subset）：通过。
- `RU/压缩来源.json` ← `size-calculation` `RU/全量/全量表.json`（subset）：通过。

## 交付物与变更

### `US/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/US/压缩尺码表-20261206_04.json`，未复制。

### `US/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/US/压缩尺码表_皮卡-20261217_01.json`，未复制。

### `US/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/US/压缩来源-20261217_01.json`，未复制。

### `HNT/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/HNT/压缩尺码表-20261206_04.json`，未复制。

### `HNT/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/HNT/压缩尺码表_皮卡-20261217_01.json`，未复制。

### `HNT/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/HNT/压缩来源-20261217_01.json`，未复制。

### `TM/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM/压缩尺码表-20261206_04.json`，未复制。

### `TM/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/US/压缩尺码表_皮卡-20261217_01.json`，未复制。

### `TM/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/TM/压缩来源-20261217_01.json`，未复制。

### `TM_拆分/压缩尺码表.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-06_04_json-node/output/TM_拆分/压缩尺码表-20261206_04.json`，未复制。

### `TM_拆分/压缩尺码表_皮卡.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/TM_拆分/压缩尺码表_皮卡-20261217_01.json`，未复制。

### `TM_拆分/压缩来源.json`

- 内容未变化；引用 `nodes/A1.压缩尺寸信息/artifacts/2026-12-17_01_json-node/output/TM_拆分/压缩来源-20261217_01.json`，未复制。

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
