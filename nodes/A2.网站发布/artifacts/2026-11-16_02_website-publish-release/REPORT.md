# 发布报告

- 节点：`website-publish`（`nodes/A2.网站发布`）
- 版本：`20261116_02`
- 发布时间：`2026-11-16T12:04:22+08:00`
- 发布原因：交付物变化：网站构建清单.json；规则变化（新增 data/batch-fitment.json）。

## 规则（data/）

- 相对上一版本：新增 data/batch-fitment.json。

## 上游输入依据

- `size-calculation` `20261112_07`：运行批次实际读取，11 个文件。
- `size-compression` `20261112_07`：运行批次实际读取，18 个文件。
- `sales-estimation` `20261112_01`：运行批次实际读取，1 个文件。

## 交付物与变更

### `网站构建清单.json`

- 内容已变化：None 行 → None 行；存于 `nodes/A2.网站发布/artifacts/2026-11-16_01_website-build/output/网站构建清单-20261116_01.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。
