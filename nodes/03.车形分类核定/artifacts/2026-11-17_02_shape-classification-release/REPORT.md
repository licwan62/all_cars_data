# 发布报告

- 节点：`shape-classification`（`nodes/03.车形分类核定`）
- 版本：`20261117_02`
- 发布时间：`2026-11-17T14:08:14+08:00`
- 发布原因：上游输入变化；规则变化（新增 data/model_identity_evidence_aliases.json）。

## 规则（data/）

- 相对上一版本：新增 data/model_identity_evidence_aliases.json。

## 上游输入依据

- `dimension-library` `20261117_09`：运行批次实际读取，7 个文件。
- `structure-review` `20261117_02`：运行批次实际读取，1 个文件。

## 身份承接

- `车形分类.json` ← `dimension-library` `尺寸库.json`（equal）：通过。
- `COVER_SHAPE.json` ← `dimension-library` `尺寸库.json`（equal）：通过。

## 交付物与变更

### `车形分类.json`

- 内容未变化；引用 `nodes/03.车形分类核定/artifacts/2026-11-12_01_json-interface-migration/output/车形分类-20261112_01.json`，未复制。

### `参考尺寸计算.json`

- 内容未变化；引用 `nodes/03.车形分类核定/artifacts/2026-11-12_01_json-interface-migration/output/参考尺寸计算-20261112_01.json`，未复制。

### `COVER_SHAPE.json`

- 内容未变化；引用 `nodes/03.车形分类核定/artifacts/2026-11-12_01_json-interface-migration/output/COVER_SHAPE-20261112_01.json`，未复制。

### `cover_shape_summary.json`

- 内容未变化；引用 `nodes/03.车形分类核定/artifacts/2026-11-08_02_representative-cover-shape/output/cover_shape_summary-20261108_02.json`，未复制。

### `shape_research_queue.json`

- 内容未变化；引用 `nodes/03.车形分类核定/artifacts/2026-11-12_01_json-interface-migration/output/shape_research_queue-20261112_01.json`，未复制。
