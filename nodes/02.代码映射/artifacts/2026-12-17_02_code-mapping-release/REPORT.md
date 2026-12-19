# 发布报告

- 节点：`code-mapping`（`nodes/02.代码映射`）
- 版本：`20261217_02`
- 发布时间：`2026-12-17T12:26:19+08:00`
- 发布原因：交付物变化：尺寸编码映射.json、车型编码映射.json；上游输入变化；规则变化（修改 data/mapping/us/model_mapping.csv）。

## 规则（data/）

- 相对上一版本：修改 data/mapping/us/model_mapping.csv。

## 上游输入依据

- `dimension-library` `20261217_02`：运行批次实际读取，7 个文件。

## 身份承接

- `尺寸编码映射.json` ← `dimension-library` `尺寸库_US.json`（equal）：通过。

## 交付物与变更

### `车型编码映射.json`

- 内容已变化：995 行 → 1015 行；存于 `nodes/02.代码映射/artifacts/2026-12-17_01_json-node/output/车型编码映射-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `尺寸编码映射.json`

- 内容已变化：6365 行 → 6395 行；存于 `nodes/02.代码映射/artifacts/2026-12-17_01_json-node/output/尺寸编码映射-20261217_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
