# 发布报告

- 节点：`shape-classification`（`nodes/03.车形分类核定`）
- 版本：`20261210_02`
- 发布时间：`2026-12-10T12:15:18+08:00`
- 发布原因：交付物变化：COVER_SHAPE.json、cover_shape_summary.json、shape_research_queue.json、车形分类.json；上游输入变化；规则变化（修改 data/US车形补充核定.csv）。

## 规则（data/）

- 相对上一版本：修改 data/US车形补充核定.csv。

## 上游输入依据

- `dimension-library` `20261210_02`：运行批次实际读取，7 个文件。
- `structure-review` `20261210_02`：运行批次实际读取，1 个文件。

## 身份承接

- `车形分类.json` ← `dimension-library` `尺寸库.json`（equal）：通过。
- `COVER_SHAPE.json` ← `dimension-library` `尺寸库.json`（equal）：通过。

## 交付物与变更

### `车形分类.json`

- 内容已变化：49330 行 → 49343 行；存于 `nodes/03.车形分类核定/artifacts/2026-12-10_01_json-node/output/车形分类-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `参考尺寸计算.json`

- 内容未变化；引用 `nodes/03.车形分类核定/artifacts/2026-11-12_01_json-interface-migration/output/参考尺寸计算-20261112_01.json`，未复制。

### `COVER_SHAPE.json`

- 内容已变化：49330 行 → 49343 行；存于 `nodes/03.车形分类核定/artifacts/2026-12-10_01_json-node/output/COVER_SHAPE-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `cover_shape_summary.json`

- 内容已变化：None 行 → None 行；存于 `nodes/03.车形分类核定/artifacts/2026-12-10_01_json-node/output/cover_shape_summary-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `shape_research_queue.json`

- 内容已变化：None 行 → None 行；存于 `nodes/03.车形分类核定/artifacts/2026-12-10_01_json-node/output/shape_research_queue-20261210_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
