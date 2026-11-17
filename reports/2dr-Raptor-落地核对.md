# 2dr / Raptor MODEL落地核对

{
  "status": "passed",
  "scope": "local rollout, no NAS/ECS publication",
  "US_rows": 6352,
  "changed_fields": {
    "MODEL": 91,
    "版本": 91,
    "车型销量": 341
  },
  "new_model_codes": 25,
  "existing_codes_preserved": 970,
  "shipment_rows_preserved": 377,
  "preserved": "逐源ID尺寸、自动尺码、尺寸组销量、潜力、SHAPE及所有其他非命名字段；发货数量/SKU/日期/状态"
}

新发货单无版本列；2dr/Raptor进入车型名称，残余必要适配限制保留在结构栏。历史已发出、已废弃原单不回写。源ID保留，Bronco Raptor标签顺序差异用精确例外承接。销量及市场潜力按已研究的原家族依据分配，再按新MODEL汇总；不是新增销量核实。

新增车型编码：
- Chevrolet Bel Air 2dr：0068
- Chevrolet Blazer 2dr：0069
- Chevrolet S-10 Blazer 2dr：0070
- Chevrolet Tahoe 2dr：0071
- Chevrolet Tracker 2dr：0072
- Ford Bronco 2dr：0155
- Ford Bronco Raptor：0156
- Ford F-150 Raptor：0157
- Ford Ranger Raptor：0158
- Ford Thunderbird 2dr：0159
- Toyota RAV4 2dr：0238
- Toyota Tercel 2dr：0239
- Nissan Sentra 2dr：0426
- Buick LeSabre 2dr：0530
- Jeep Wrangler 2dr：0713
- Volkswagen Dasher 2dr：1219
- GMC Jimmy 2dr：1315
- GMC Yukon 2dr：1316
- Kia Sportage 2dr：1624
- Plymouth Fury 2dr：2009
- Mitsubishi Montero 2dr：2713
- MINI Cooper 2dr：3210
- MINI Hardtop 2dr：3211
- MINI Hatchback 2dr：3212
- Suzuki Sidekick 2dr：3609

验证补充：核心回归70项通过；网站Python测试105项通过、1项跳过；搜索/数据JS测试21项通过；8个相关节点HTML校验通过。正式US压缩结果：非皮卡1721行、皮卡147行。网站本地构建通过数据验收，但5000行批量导入浏览器验收超时，候选未安装，未部署ECS。全仓结构校验另有F0自定义展示JSON引用缺失，完整仓库测试仍有旧CSV路径等未通过项；不宣称全仓通过。
