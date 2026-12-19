# 发布报告

- 节点：`custom-analysis`（`nodes/F0.定制分析`）
- 版本：`20261215_04`
- 发布时间：`2026-12-15T19:59:39+08:00`
- 发布原因：交付物变化：ford_f150_supercrew_short_bed/定制SKU聚簇报告.json、ford_f250_crew_short_bed/定制SKU聚簇报告.json、ford_f350_crew_short_bed/定制SKU聚簇报告.json、ford_mustang/定制SKU聚簇报告.json、jeep_gladiator/定制SKU聚簇报告.json、kia_forte/定制SKU聚簇报告.json、kia_soul/定制SKU聚簇报告.json、mercedes_e_class/定制SKU聚簇报告.json、mini_cooper/定制SKU聚簇报告.json、mini_countryman/定制SKU聚簇报告.json、prius/定制SKU聚簇报告.json、ram1500_crew_short_bed/定制SKU聚簇报告.json、silverado2500_crew_short_bed/定制SKU聚簇报告.json、subaru_forester/定制SKU聚簇报告.json、版型登记.json；上游输入变化；规则变化（修改 data/mini_cooper_custom_analysis.json；新增 data/pdf/Chevrolet Corvette_C3&C8_475-115.pdf, data/pdf/Chevrolet Corvette_C4-7_450-115.pdf, data/pdf/Dodge Challenger_505-125(+12×2).pdf, data/pdf/Dodge Charger_0623_515×135.pdf, data/pdf/Dodge Charger_2426_540×135.pdf, data/pdf/Ford Bronco_2DR_440-160(+12x2).pdf, data/pdf/Ford Bronco_4DR_490-160(+12x2).pdf, data/pdf/Ford Mustang_01036504_470-115.pdf, data/pdf/Ford Mustang_01036973_490-115.pdf, data/pdf/Ford Mustang_01039426_505-125.pdf, data/pdf/Jeep Wrangler_2DR_430-160(+12x2).pdf, data/pdf/Jeep Wrangler_4DR_485-165(+12x2).pdf, data/pdf/Kia Soul_16031025_425-135.pdf, data/pdf/Land Rover Range Rover Sport_33010613_480-145(+12x2).pdf, data/pdf/Land Rover Range Rover Sport_33011426_505-160(+12x2).pdf, data/pdf/MINI Cooper_2DR_32001426_390-125.pdf, data/pdf/MINI Cooper_4DR_32001426_405-125.pdf, data/pdf/MINI Countryman_32031116_415-130.pdf, data/pdf/MINI Countryman_32031726_440-140.pdf, data/pdf/Porsche 911_B_430-115.pdf, data/pdf/Porsche 911_NEW_445-120.pdf, data/pdf/Subaru Crosstrek_450-130.pdf, data/pdf/Subaru Outback_485-145.pdf, data/pdf/Subaru Outback_SP_445-125.pdf, data/pdf/Tesla Model 3_475-130.pdf, data/pdf/Tesla Model S_475-130.pdf, data/pdf/Tesla Model X_505-145.pdf, data/pdf/Tesla Model Y_480-145.pdf, data/pdf/Toyota Prius_02080426_460-125.pdf, data/pdf/Toyota Prius_02211219_400-125.pdf, data/pdf/Toyota Prius_02261217_460-130.pdf, data/pdf/定制版型档案.json, data/pdf/拆分核对说明.md, data/参考/定制车衣/combined/TESLA-XY3S_带散热.pdf, data/参考/版型原始PDF/BRONCO-2DR&4DR.pdf, data/参考/版型原始PDF/CHARGER.pdf, data/参考/版型原始PDF/COOPER.pdf, data/参考/版型原始PDF/CORVETTE.pdf, data/参考/版型原始PDF/COUNTRYMAN.pdf, data/参考/版型原始PDF/CROSSTREK&OUTBACK-SP.pdf, data/参考/版型原始PDF/DODGE-CHALLENGER.pdf, data/参考/版型原始PDF/Land Rover Range Rover Sport.pdf, data/参考/版型原始PDF/MUSTANG.pdf, data/参考/版型原始PDF/POSCHE-911.pdf, data/参考/版型原始PDF/PRIUS(C&V).pdf, data/参考/版型原始PDF/SOUL.pdf, data/参考/版型原始PDF/TESLA-XY3S.pdf, data/参考/版型原始PDF/TESLA-XY3S_带散热.pdf, data/参考/版型原始PDF/WRANGLER-2&4DR.pdf, data/参考/版型原始PDF/WRANGLER-2&4DR_标识增强.pdf, data/版型拆分规则.json, data/版型解析规则.json, data/通用版型档案.json）；pending/发布说明变化。

## 规则（data/）

- 相对上一版本：修改 data/mini_cooper_custom_analysis.json；新增 data/pdf/Chevrolet Corvette_C3&C8_475-115.pdf, data/pdf/Chevrolet Corvette_C4-7_450-115.pdf, data/pdf/Dodge Challenger_505-125(+12×2).pdf, data/pdf/Dodge Charger_0623_515×135.pdf, data/pdf/Dodge Charger_2426_540×135.pdf, data/pdf/Ford Bronco_2DR_440-160(+12x2).pdf, data/pdf/Ford Bronco_4DR_490-160(+12x2).pdf, data/pdf/Ford Mustang_01036504_470-115.pdf, data/pdf/Ford Mustang_01036973_490-115.pdf, data/pdf/Ford Mustang_01039426_505-125.pdf, data/pdf/Jeep Wrangler_2DR_430-160(+12x2).pdf, data/pdf/Jeep Wrangler_4DR_485-165(+12x2).pdf, data/pdf/Kia Soul_16031025_425-135.pdf, data/pdf/Land Rover Range Rover Sport_33010613_480-145(+12x2).pdf, data/pdf/Land Rover Range Rover Sport_33011426_505-160(+12x2).pdf, data/pdf/MINI Cooper_2DR_32001426_390-125.pdf, data/pdf/MINI Cooper_4DR_32001426_405-125.pdf, data/pdf/MINI Countryman_32031116_415-130.pdf, data/pdf/MINI Countryman_32031726_440-140.pdf, data/pdf/Porsche 911_B_430-115.pdf, data/pdf/Porsche 911_NEW_445-120.pdf, data/pdf/Subaru Crosstrek_450-130.pdf, data/pdf/Subaru Outback_485-145.pdf, data/pdf/Subaru Outback_SP_445-125.pdf, data/pdf/Tesla Model 3_475-130.pdf, data/pdf/Tesla Model S_475-130.pdf, data/pdf/Tesla Model X_505-145.pdf, data/pdf/Tesla Model Y_480-145.pdf, data/pdf/Toyota Prius_02080426_460-125.pdf, data/pdf/Toyota Prius_02211219_400-125.pdf, data/pdf/Toyota Prius_02261217_460-130.pdf, data/pdf/定制版型档案.json, data/pdf/拆分核对说明.md, data/参考/定制车衣/combined/TESLA-XY3S_带散热.pdf, data/参考/版型原始PDF/BRONCO-2DR&4DR.pdf, data/参考/版型原始PDF/CHARGER.pdf, data/参考/版型原始PDF/COOPER.pdf, data/参考/版型原始PDF/CORVETTE.pdf, data/参考/版型原始PDF/COUNTRYMAN.pdf, data/参考/版型原始PDF/CROSSTREK&OUTBACK-SP.pdf, data/参考/版型原始PDF/DODGE-CHALLENGER.pdf, data/参考/版型原始PDF/Land Rover Range Rover Sport.pdf, data/参考/版型原始PDF/MUSTANG.pdf, data/参考/版型原始PDF/POSCHE-911.pdf, data/参考/版型原始PDF/PRIUS(C&V).pdf, data/参考/版型原始PDF/SOUL.pdf, data/参考/版型原始PDF/TESLA-XY3S.pdf, data/参考/版型原始PDF/TESLA-XY3S_带散热.pdf, data/参考/版型原始PDF/WRANGLER-2&4DR.pdf, data/参考/版型原始PDF/WRANGLER-2&4DR_标识增强.pdf, data/版型拆分规则.json, data/版型解析规则.json, data/通用版型档案.json。

## 上游输入依据

- `size-calculation` `20261211_164`：运行批次实际读取，1 个文件。
- `code-mapping` `20261210_02`：运行批次实际读取，1 个文件。
- `negative-review-analysis` `20261112_01`：运行批次实际读取，1 个文件。

## 交付物与变更

### `ford_mustang/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/ford_mustang/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `mercedes_e_class/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/mercedes_e_class/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `jeep_gladiator/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/jeep_gladiator/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `kia_forte/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/kia_forte/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `kia_soul/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/kia_soul/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `mini_cooper/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/mini_cooper/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `mini_countryman/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/mini_countryman/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `prius/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/prius/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `subaru_forester/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/subaru_forester/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `ford_f150_supercrew_short_bed/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/ford_f150_supercrew_short_bed/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `ford_f350_crew_short_bed/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/ford_f350_crew_short_bed/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `ford_f250_crew_short_bed/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/ford_f250_crew_short_bed/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `ram1500_crew_short_bed/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/ram1500_crew_short_bed/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `silverado2500_crew_short_bed/定制SKU聚簇报告.json`

- 内容已变化：None 行 → None 行；存于 `nodes/F0.定制分析/artifacts/2026-12-15_03_json-node/output/silverado2500_crew_short_bed/定制SKU聚簇报告-20261215_03.json`。
- 非 CSV 交付物，记录 checksum 变化，未生成内容差异。

### `版型登记.json`

- 本版本新增交付物，共 None 行。
