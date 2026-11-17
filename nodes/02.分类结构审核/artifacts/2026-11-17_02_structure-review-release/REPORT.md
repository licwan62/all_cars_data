# 发布报告

- 节点：`structure-review`（`nodes/02.分类结构审核`）
- 版本：`20261117_02`
- 发布时间：`2026-11-17T14:07:11+08:00`
- 发布原因：交付物变化：车型结构.json、车型结构_US.json；上游输入变化。

## 规则（data/）

- 与上一版本相同。

## 上游输入依据

- `dimension-library` `20261117_09`：运行批次实际读取，7 个文件。

## 身份承接

- `车型结构.json` ← `dimension-library` `尺寸库.json`（equal）：通过。
- `车型结构_US.json` ← `dimension-library` `尺寸库_US.json`（equal）：通过。
- `车型结构_EU.json` ← `dimension-library` `尺寸库_EU.json`（equal）：通过。
- `车型结构_RU.json` ← `dimension-library` `尺寸库_RU.json`（equal）：通过。

## 交付物与变更

### `车型结构.json`

- 内容已变化：49330 行 → 49330 行；存于 `nodes/02.分类结构审核/artifacts/2026-11-17_01_json-node/output/车型结构-20261117_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `车型结构_US.json`

- 内容已变化：6352 行 → 6352 行；存于 `nodes/02.分类结构审核/artifacts/2026-11-17_01_json-node/output/车型结构_US-20261117_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `车型结构_EU.json`

- 内容未变化；引用 `nodes/02.分类结构审核/artifacts/2026-11-12_01_json-interface-migration/output/车型结构_EU-20261112_01.json`，未复制。

### `车型结构_RU.json`

- 内容未变化；引用 `nodes/02.分类结构审核/artifacts/2026-11-12_01_json-interface-migration/output/车型结构_RU-20261112_01.json`，未复制。
