# Chevrolet/GMC C/K 混杂车型识别与拆分判断手册

适用市场为美国，工作范围为 1960–2000 Model Year 的原厂全尺寸皮卡及同名车型的边界识别。供 Codex 处理上架标题、适配字段和待核数据。版本 1.0，2026-12-01。

## 1. 开工先读什么

先读取当前任务原始行、项目规则及下列证据，再拆分。记录数据版本、读取范围、文件 SHA-256 和引用位置。本文的车型候选与示例允许用来追查缺项，实际适配以对应年款、配置及任务约束的证据为准。

**本版资料状态。** Library 的 `Chevrolet_CK_1973-2000_Consolidated_Audit_v2.2.md` 和 `Chevrolet_CK_1973-2000_Fitment_DB_v2.2.json` 均未能读取。Library 页面两次打开超时，原对话最近十轮无附件，已查的本地目录和 Google Drive 未找到同名文件。下文从可读的本地尺寸库、货箱判定、上架链接和组合车型审计恢复可追溯的输入与边界，并附厂家证据。v2.2 自身的记录、字段定义、裁决和未决条目仍未知。取得原件后逐行对账，保留原状态和冲突，以原件定位替换 `v2_2_unavailable`，不可将本手册的字段建议写成原库结构。

| 类别 | 如何引用与使用 |
| --- | --- |
| **A 用户审计文件已记录** | 引用 v2.2 原文件的节标题/行号或数据库记录 ID/JSON Pointer。当前 v2.2 原件已读取条目为零。`A1–A5` 为实际读到的用户替代资料，按各自证据粒度使用。 |
| **B 额外公开来源研究** | 引用厂家资料原件或扫描件，注明车型年、市场、PDF 页与印刷页、表列或车型代号、证明的具体字段。它可以独立确认车辆配置，但产品适配仍需尺寸或任务指定规则支持。 |
| **C 推断/未确认** | 记录原文及推断依据。如证据仅为标题、旧对话、零件适用表、别名类比或缺年目录，标 `REVIEW`，不能作为发布适配的证据。历史对话中用户贴出的适配段可作为回归输入。 |

### 用户替代资料和可恢复结果

本地相对路径以 `D:/Licheng/Repo/all_cars_data` 为根。下列 JSON 位置使用零基 `/rows/<i>`，也可用所列标识重定位。正式运行应重算文件指纹并按标识核对。

| ID | 可读资料及定位 | 已恢复的信息与限制 |
| --- | --- | --- |
| A1 | `json/dimension-library/尺寸库_US.json`，`/rows/810–844`，SHA-256 `712897d1c3e7ac3137079e254454837b9cd06d89d7b10ee770fd1578d6ab0f9f` | Chevrolet `C/K` 组合尺寸、Cab、Bed、代际及 Classic、R/V、DRW 标记。`/rows/825` 为 Longhorn 1968–1972 Regular 8.5，`/rows/828`、`/rows/831` 分开记录早期 9-ft。`/rows/842` 为 R/V 1987–1988 Regular 6.5 组合。组合区间、代表年、安全尺寸及「可入库」状态只能按该表口径使用。 |
| A2 | `json/link-analysis-pickup/上架链接明细.json`，`/rows/10,13,15,19,20,29,33,60,68,76,90`，SHA-256 `b1c2928b991f7dd16dd8a3b81c0ce0fe4720959129581dd91d225244c1ac98fc` | 恢复 11 条混杂 SKU 的原始标题、拟适配窗口和 Cab/Bed。`/rows/19` 的 `Excludes 1992-2000 DRW` 是独立 SKU 条件。`/rows/20` 的 Crew 8-ft DRW 1973–1991 是另一条输入。 |
| A3 | `json/pickup-bed-type/皮卡货箱类型.json`，`/rows/5–39,3804`，SHA-256 `3c19e211b56b63ad8db9c968aabefc350d5f135640cf0bfc514c2f5ecd2627e6` | Chevrolet `BED-TYPE` 中的 `SB/LB` 为业务箱长类型。Classic Crew 6.5 等有「待核名称」。`/rows/3804` 的 GMC C/K 是 RU 且缺货箱配置，不能用于美国车型确认。 |
| A4 | `json/size-calculation/US/全量/全量表.json`，如 `/rows/1495–1497`，SHA-256 `8af5755d9addc0090874d99ed28a913178ecc19a581b83db15c4f66cf62be63b` | 可用于找回原尺寸组和需拆的 TRIM 字样。组合 TRIM 池同处出现 `Suburban` 等词，须回查车型和车身分支。 |
| A5 | `reports/美国车型年份缺口/2026-11-01_02_combined-models/实施说明.md`，「覆盖纠错」首段 | 用户组合车型审计明确将 Chevrolet C/K 保留待核，并要求用显式成员、逐成员年份和尺寸证据。 |

## 2. 车型识别与历史命名

### 2.1 车型身份分层

每个候选由 `market + make + generation + model_year + model_code + body_type` 锁定，配置另挂 `cab + bed + box_style + rear_wheels + special_variant`。`model_code` 采用同品牌、同车型年有依据的车型名，另保留 `factory_series_raw`、`factory_model_id`、铭牌、目录标题及输入别名。早期 GMC 只有数字系列或更长的工厂编号时，保留该年原厂叫法与驱动，不强造 C/K 前缀。`series_class` 使用 1500/2500/3500 表示名义级别，遇归属不明留 `null`。级别、GVWR、轴距、车型铭牌和市场各自独立。

| 年款与代际入口 | Chevrolet 候选 | GMC 候选及注意点 |
| --- | --- | --- |
| 1960–1966，第一代 `GEN1_1960_1966` | 查 C10/C20/C30 及对应年存在的四驱型号。1960 原厂技术资料已列 K10、K20，并用 C14/C15、C25、C36 等字样〔B12〕。保留完整厂方编号，再逐年确认名义级别与特定箱长。 | 检索当年 `1000/1500/2500`、`K1000/K1500` 和厂方模型编号。1963 GMC 原厂规格表同时列出这五档〔B13〕。按 GMC 实际系列、驱动及车身表登记，早期 `2500` 须先校准其当年级别。不得把 Chevrolet 同年级别或配置信息平移。 |
| 1967–1972，Action Line `GEN2_ACTION_LINE` | 查 C10/K10、C20/K20、C30 等。Longhorn 与 9-ft 分支独立核对，详见下文。 | 查 `1500/2500/3500` 等系列及其 C/K 车型代码，保留有证据的 `C35` 等别名。`Custom Camper` 须核实是不是该年加长货箱版本。 |
| 1973–1986，Rounded Line / Square Body `GEN3_SQUARE_BODY`，阶段 `CK` | C10/K10、C20/K20、C30/K30，逐车型年核对 2WD/4WD 和 Cab/Bed。 | 早期资料需同时识别铭牌 `15/25/35`（C15/K15、C25/K25、C35/K35）和目录级别 `1500/2500/3500`。后期资料搜索 C1500/K1500、C2500/K2500、C3500/K3500（`Sierra` 可能是目录名或装饰级别）。同年同驱动如经证据判为同一车型，早短码作为别名引用一次。短码停用年、长码首次供售年、K35 起始及逐配置差异需按年度目录确认。 |
| 1987–1991，同一 Square Body 车身，阶段 `RV` | 1987 查 R10/V10、R20/V20、R30/V30。同代后段查 R3500/V3500 及原目录的 R/V 10/20/30 形式，逐年裁决。1991 原厂案例见 B05。 | 查 R1500/V1500、R2500/V2500、R3500/V3500。B03 与 B04 分别提供 1987 和 1988 的锚点。部分具体版本延续到后段，要逐车型/车身/年款核验。 |
| 1988–2000，`GEN4_GMT400` / 本项目 OBS，阶段 `CK` 或 `CK_CLASSIC` | 查 C1500/K1500、C2500/K2500、C3500/K3500，后段另核 Classic、车身和系列。 | 查 GMC Sierra 的同年 C/K 1500、2500、3500 厂方型号，将 `Sierra` 保留于品牌/车型展示字段或别名。与 Chevrolet 的车型代码即使相同也分开记。 |

C/K 通常是 C 后驱/两驱、K 四驱。Square Body R/V 是 R 两驱、V 四驱。1987 起 R/V 属旧车身，GMT400 从 1988 MY 起，是并行分支。自然年上市时间、注册时间和厂家车型年分别保存。遇到 `OBS`、`Classic`、`Sierra`、`Silverado`、`Cheyenne`、`Scottsdale` 等词，先保留原词，再结合明确身份分代。1999–2000 同时检查 GMT400 延续和 GMT800 新车身，通过厂方车型编码、目录标题和具体配置辨别。`GMT400` 的 `C3500HD`、底盘驾驶室、Stake/Flatbed、SUV（如 Suburban、Blazer/Jimmy、Tahoe/Yukon）、中型车、底盘改装和其它市场进入独立范围判定。若输入确为该车型，保留识别结果并按本手册原厂皮卡范围标 `EXCLUDED`。范围仍不明的候选标 `REVIEW`。

### 2.2 易错边界与特殊货斗

- **Longhorn**。Chevrolet C20/C30 的 8.5-ft 原厂 Fleetside 候选。A1 支持 1968–1972 的组合尺寸口径，B01 支持 1972 原厂车型配置。1968 起始年、每年两型号分别用年度资料复查。GMC 的 `Custom Camper`/`Camper Special` 可作线索，需把同年车型代号和实际 8.5-ft 箱长连在一起。普通露营套件可能是 8-ft。保留 `special_variant` 和厂家原词。
- **9-ft**。独立的名义 108 英寸等级。B01 对 1972 Chevrolet C30 Stepside 有明确记录。早期 Chevrolet 两代的组合窗口见 A1，GMC 1963 原厂资料将 `2500 Series` 下的 `2503` 明确列为 9-ft Fenderside pickup〔B13〕。GMC 1967 原厂资料确认 `CM-3500/CS-3500` Fenderside、9-ft，实测箱内长 108¼ 英寸〔B11〕。其余年份按原厂编码逐年核。GMC `2500 Series` 与 `C35/C3500` 是旧输入提出的核对方向，凡缺该年该市场原厂 Fenderside/9-ft 联结即 `REVIEW`。同为 133 英寸轴距也可能是 8.5-ft Longhorn，不能用轴距直接换算箱长。
- **Square Body 和 R/V Crew**。分别核 Chevrolet / GMC，检查 20/2500 与 30/3500 的目录行，车型按两驱、四驱核对。`Bonus Cab` 与 `Crew Cab` 分列。1987 GMC 年款手册与 1988 GMC 年款手册均有应检查的重型 Crew 分支，A1 的 Chevrolet 大区间不能决定 GMC 的任何配置。1988 R/V 的短床和普通驾驶室尤其检查目录是 pickup、Cab & Chassis 或仅 SUV。
- **GMT400 Extended 与 Crew**。6.5-ft Extended、8-ft Extended、8-ft Crew、晚期 6.5-ft Crew 是四个独立交集。比较 1988/1989 起点、1991/1992 Crew 交接、1998/1999/2000 延续以及晚年 2500 Crew。A1 有 1999 Extended 6.5 条目和 1992–1998 Crew 8 条目，B07 支持 2000 Chevrolet 旧款目录列有 2500 与 3500 的 Crew。精确的 Series、驱动、Bed、轮型继续查对应表格。
- **轮型**。DRW 和 SRW 是后轴轮型。`Dually`、`Big Dooley` 只有在厂方或可靠来源明确当年用法时作为 DRW 别名。轮型不能由 `3500`、Crew、宽体外观或货斗长度自动补出。

### 2.3 五个消费者子系列

仅在底层车型身份确定后赋业务标签。Square Body 阶段 CK/RV 共用车身归类口径，明确标记阶段。早期两代留空或按项目另设标签。

| 业务标签 | 底层条件 |
| --- | --- |
| Square Body 10 | `GEN3_SQUARE_BODY`，1500 名义级别。 |
| Square Body 20&30 | `GEN3_SQUARE_BODY`，2500 或 3500 名义级别。两者保留独立车型和配置。 |
| OBS 1500 | `GEN4_GMT400`，1500 名义级别。 |
| OBS 2500 | `GEN4_GMT400`，2500 名义级别。 |
| OBS 3500 | `GEN4_GMT400`，3500 名义级别。 |

## 3. 按原子车型年匹配

### 3.1 解析和品牌拆分

1. 保存原始行 ID、原文、原始字段、标题字串位置和任务参数。解析用副本统一连字符、大小写、空格、英尺符号及小数。先按已识别的品牌段、车身/配置分句和括号建立作用域，再解析内部斜杠。限制年份属于哪个子句。`1973–2000` 如果是组合标题覆盖窗口，只作查询上限和下限。
2. `Chevy` → `Chevrolet`。仅在明确写了两品牌或有独立的来源字段时生成两品牌分支。只有 `Chevy C/K` 就先跑 Chevrolet。依任务另查 GMC 同级车时，记录为新候选分支，独立证明。只有 `GM`、`C/K` 或相冲突的品牌词时保存多个候选或未知品牌，并保持 `REVIEW`。`GMC C10` 等错配应保存原词和原因，在有同年证据后才能把它解释成级别转写。
3. 识别家族与限制词，保留字面解析和需要验证的历史别名。`C/K` 单独出现时仅限定家族。若业务明确用它统称跨代对象，则让相交年段中的 CK、RV、GMT400 都进入候选，具体厂牌与前缀照证据。若它是严格的 C/K 车型代码约束，不扩成 R/V。

| 原始词 | 解析后的候选选择器 |
| --- | --- |
| `C/K/R/V 10/20/30` | 前缀集合 C、K、R、V × 明示级别 10、20、30；按品牌和代际解释。对 Chevrolet 检索 C10/K10 等及 R10/V10 等。对 GMC 在明确属于合写级别的场合检索本品牌 15/25/35、1500/2500/3500 及 R/V 长码。若短码明确被标为 GMC 型号，先报品牌冲突。 |
| `C/K 1500/2500/3500` | C/K 前缀和三个独立系列；GMT400 两品牌都可能有同码，Square Body GMC 也可用长码。结合年、品牌和阶段筛选。 |
| `C/K 25/3500` | 常见混写候选为 2500 与 3500，`25` 也可能是 GMC 的历史铭牌。保留原始 25，只有同年同代上下文或已审词表明确支持才还原缩写。没有 1500 成员。遇早期或跨期无说明，歧义 `REVIEW`。 |
| `C/K1500-3500`、`C/K10-3500` | 首例需批准的枚举别名才可展开三个级别；次例跨命名体系，按上下文列各代候选并保留歧义。连字符不得解释成整数区间。 |
| `C35/C3500`、`K35/K3500` | 先作为并列别名候选，不用字符串相似度合并；查 GMC 同年同驱动、系列、部件代号，确认同一身份后只留一个原子车型。 |

### 3.2 配置交集与裁决顺序

4. **按具体车型和 Model Year 展开。** 在原请求的年份范围内，逐年枚举指定品牌/代际的具体车型候选，用当年身份与配置行检索。跨连续年份只在证据明确覆盖同一配置时允许从区间展开。年份缺失或年份可能是生产/上牌日期时，保留 `year=null` 或多个候选，先核实范围。年表中已知车型存在但缺该配置，仍保留待核。
5. **Cab 与 Bed 在同一条配置上精确求交集。** `Regular/Standard/Conventional Cab`、`Extended/Club Coupe`、`Crew/3+3` 只能按同代同厂资料或经核字典归一。原始称呼仍保存。`Bonus Cab`、`Double Cab`、两门/三门 Extended 等在证据表中作为独立值或子变体。`6.5'`、`6½ ft` 和目录中经核的名义箱长规范为同一档，`8.0'`、`8.5'`、`9.0'` 各自独立。精确长度、测量基准和原厂名义长度分列。`SB`、`LB`、`Standard Bed` 单写时须有该年该车型已核词表，不能随代际自动增减。`Cab=Regular` 和 `Bed=8` 必须出现在同一配置行，或能通过同一原厂车型代号可靠联结的表列。
6. **有明确要求才启用 Box Style 或轮型匹配。** 保留品牌原名，如 Chevrolet `Fleetside/Stepside/Sportside` 和 GMC `Wideside/Fenderside/Sportside`。平直侧板、外凸挡泥板等可做另列归一标签，但跨品牌和年代的等效性要单独证明。未指定条件允许候选保持各自已知值。用户说忽略 DRW 时，将本任务的轮型筛选设为 `ANY` 或仅在标题视图隐藏 DRW，按用户表述的范围执行。保留数据库轮型事实、来源原文、未知状态及 SKU 专属排除。若已有 `Excludes 1992–2000 DRW`，标题的轮型简化不能扩大该 SKU 的适配。要改变 SKU 适用性须有明确授权和证据。
7. **查裁决及冲突。** 使用同市场、品牌、代际及车型年的证据核对所请求的完整条件。`CONFIRMED` 表示这一组条件有可复查证据。`REVIEW` 用于配置缺证、车型名冲突、市场不明、来源矛盾、精度不足。`EXCLUDED` 用于有明确反证、不在任务范围或明确排除的 SKU 条件，注明排除范围。库缺行、某页未列或可选字段为 `null` 均不能单独判 `EXCLUDED`。本地「可入库」为尺寸流程状态，须按该库原口径单独保存。
8. **按身份与同条件连续合并。** 按市场、品牌、代际、阶段、车型代码、Series、驱动、车身、Cab、Bed、Box Style、轮型、特殊版本、裁决以及有效限制分组。只有逐年证据连续且组键无变化才合并，区间保留每年的来源引用与原子行 ID。未知的可选字段不能证明配置跨年等同。有跨年原厂同条件证据时才归并该字段在输出中未受约束的记录，并保留原子事实。允许按车型年列出两个品牌中的同名配置，映射和标题引用仍保持品牌归属。
9. 输出原行 → 原子记录 → 连续区间 → 可选标题，以及未决、冲突、排除清单和候选数。任何未解析 token 留下原位置及原因。来源级资料无法证明产品适配时，可输出车辆配置已证、商品适配待核的两层状态，标题发布仅消费任务要求的已确认层。

`null` 在数据库中等于未知。查询字段另用 `ANY`（任务未限制）、`EXACT` 或 `UNRESOLVED`（输入有值但未判明）。例如库字段 `rear_wheels=null` 不匹配 `EXACT(DRW)` 或 `EXACT(SRW)`，可以在无轮型要求的视图显示该条经证实的 Cab/Bed，但其轮型仍为未知。匹配时通过空值的写法属于错误。负条件如 `exclude(DRW)` 同样要核实，未知轮型不能自动通过。

```text
for each input row:
    parse raw spans, scopes, selectors, and constraints
    for each supported or unresolved brand branch:
        identify candidate generation/phase, models and model years
        for each candidate identity and model year:
            compare Cab and Bed on linked configuration evidence
            apply explicit optional constraints and SKU exclusions
            resolve historical status and, if requested, SKU fitment status
            retain evidence, conflicts, reason codes and raw tokens
    collapse adjacent qualified years within each unchanged condition key
    emit the mapping and unresolved ledger
    render a title only from the eligible mapping and the original title spans
```


## 4. 冲突台账与原有 11 条记录的处置

以下窗口从 A2 恢复。它们是输入边界。使用原 SKU、Cab/Bed、排除条件逐行运行 `3。一个窗口可同时产出 `CONFIRMED`、`REVIEW` 和 `EXCLUDED` 原子项。历史文案里添加的 GMC 分支仍须 GMC 证据。

| A2 行 | 原始窗口与配置 | 拆分重点与尚需裁决 |
| --- | --- | --- |
| 19 | 1973–2000 Crew 8-ft，排除 1992–2000 DRW | 分为 Square Body CK、R/V、GMT400 和后段 Classic；扩展查询 20/2500 Crew，保留原 SKU 排除。 |
| 20 | 1973–1991 Crew 8-ft DRW | 分 CK 与 R/V，逐年核驱动与双后轮。不能与第 19 行共享适配裁决。 |
| 68 | 1988–2000 Extended 8-ft DRW | 查 GMT400 各年长箱 Extended 及具体轮型，留意 Classic。`Cab & Chassis` 不能证明原厂货箱。 |
| 15 | 1973–2000 Regular 8-ft DRW | 分代后按配置验证。较早时期 DRW、R/V 1988 Regular 以及 1999/2000 各级别待逐项复核。 |
| 76 | 1989–1999 Extended 6.5-ft | 1989、1998、1999 分别核 Chevrolet/GMC、具体 Series、驱动和货箱。 |
| 60 | 1988–2000 Extended 8-ft | 对不同 Series 分段核对。不能给 1500 自动继承 2500/3500 的结束年。 |
| 90 | 1968–1972 Longhorn Regular 8.5-ft | 查 Chevrolet C20、C30 的年度配置。若补 GMC，另核 Custom Camper 的系列、开始年和箱长。 |
| 10 | 1973–1998 Regular 6.5-ft | 分 Square Body 10、R/V 和 OBS 1500。A1 的 R/V 1987–1988 组合与旧文案仅列 1987 的短箱范围有差异，保留 1988 的具体车型待核。 |
| 29 | 1960–1972 Regular 8-ft | 拆 1960–1966 与 1967–1972。单核早期 K10/K1000/K1500 起始年及具体箱长。1960 Chevrolet K10 已见原厂技术表，1963 GMC K1500 系列已有 8-ft 候选 `K1502`〔B12、B13〕。 |
| 13 | 1973–2000 Regular 8-ft | 多级别分别验证。1987 后 R/V 的 Regular 车型身份不能由 Crew、Bonus、底盘车或 SUV 名单补齐。 |
| 33 | 1960–1972 Regular 9-ft | Chevrolet C30 按年核 Stepside，1972 见 B01。GMC 1963 `2503` 与 1967 `CM-3500/CS-3500` 有 9-ft Fenderside 锚点〔B13、B11〕，其它名称和剩余年份分别核。 |

必须保留的冲突和未决项：

- **GMC 短码与长码。** 旧对话写过 1973–1978 短码和 1979 后长码。B02、B08 显示 GMC 早在 1973/1975 的原厂目录就使用长码。区分铭牌与目录，保留待核的短码适用边界及每档四驱起始年。A3 的俄市场占位行亦不能填此缺口。
- **被省略的 Crew 分支。** 旧文案偏向 30/3500。B08 可见 1973 GMC 两驱 3/4-ton 与 1-ton 3+3、8-ft，B02 提供 1975 C2500/C3500 具体行，B04 列 1988 GMC R2500 Crew，B07 列 2000 Chevrolet C/K2500 Crew 类目。逐年验证车型、驱动及轮型，再裁决 SKU 覆盖。
- **Classic Crew 6.5 与 1999 1500。** A1 有 Classic 1999–2000 Crew 6.5 汇总，A3 标「待核名称」。A4 的 TRIM 池混入 1500、Suburban 等词。B06 的汇总或轴距列可引导查证，B07 的类目同样不能证明每个箱长/轮型。先回到当年可订购或规格表，以同一车型代码联结配置。单独复核 1999 Extended 6.5、1999/2000 的 1500 局部延续，以及 Chevrolet 与 GMC 分别能否确定。
- **R/V 收尾与源词冲突。** 1988 GMC 有不同 R/V 和 Sierra 目录，1989–1991 需要分年份查同牌的原厂车型代码。1991 Chevrolet R/V Crew 锚点可用，GMC 不能从 Chevrolet 目录继承。若 Chevrolet 旧源写 1988 R30/V30、另一个源写 1988 R/V3500 一类名称，分别登记来源类型和车型代码，待同年同配置证实后才建立别名。
- **早期特殊箱床。** 8-ft、8.5-ft Longhorn 与 9-ft Stepside 独立。1968 的 Longhorn 两个系列、GMC Custom Camper 的 1969–1972 窗口、GMC 9-ft 除 1963、1967 锚点以外的早期名牌和逐年供售范围仍有缺口。旧输入的 Chevrolet K10 1961–1972 是 Regular 8-ft 说法，1960 K10 车型在 B12 已出现。须把 1960 K10 身份和 1960 K10 Regular 8-ft 的可用性分案，后者仍待核。B11 的 1967 `Camper Cruiser` 说明了装备称呼，单凭该词不能判为加长箱。1975 GMC 的 9-ft stake 平台是另一车身，不能替代 1960–1972 的 9-ft pickup 证据。〔B02〕

每条待核记录至少写 `field`、`assertions[]`（来源、年、市场、车型代码、原文和值）、`decision`、`reason_code`、`needed_evidence`。保留被否决的来源及拒用理由。`MODEL_ALIAS_AMBIGUOUS`、`CONFIG_EVIDENCE_MISSING`、`SOURCE_CONFLICT`、`MARKET_MISMATCH`、`EXPLICIT_SKU_EXCLUSION` 可作为建议原因码。后续取得 v2.2 时将原有未决项及反证一并导入，不因新证据已解决一个子项而删除同组其余待核项。

## 5. 从混杂输入到输出

### 例 1｜真实目录配置与两品牌分支

原始适配字段 `Chevy/GMC C/K/R/V 10/20/30 (1988); Chevy C/K/R/V 10/20/30 (1991), Crew Cab, 8-ft Long Bed`。为这条回归输入明确配置后缀作用于两个子句，C/K/R/V 是家族级别简写。品牌作用域为 1988 两品牌、1991 Chevrolet。要求 Crew 及 8-ft，Box Style 和轮型筛选均为 `ANY`。本例展示本手册已直接复核的锚点和未决余集，车辆存在性与商品适配分开。

| 分支 | 年款 | 规范化输出 |
| --- | --- | --- |
| GMC R/V | 1988 | `GMC R2500` 2WD、`GMC R3500` 2WD、`GMC V3500` 4WD，均为 Square Body RV、Crew、8-ft Wideside。车辆配置 `CONFIRMED`〔B04〕。把已知的 DRW 子配置保留在独立记录，当前查询没有设轮型要求。 |
| Chevrolet R/V | 1991 | `Chevrolet R3500` 2WD、`Chevrolet V3500` 4WD，均为 Square Body RV、Crew、8-ft。车辆配置 `CONFIRMED`〔B05〕。 |
| 1988 剩余分支 | 1988 | Chevrolet R/V 和两品牌 GMT400 的其余候选逐年比对本品牌的 Crew/8-ft 表；没有足够配置证据的记录为 `REVIEW`。GMC 1988 R/V 低系列 Crew、V2500 Crew 按 B04 的车型选择范围单独核对。 |
| Chevrolet 1991 其余分支 | 1991 | B05 的两代完整选车概览将该年新 C/K 全尺寸皮卡限定 Regular/Extended，将旧 R/V 配置的 Crew 置于 1-ton。就该目录所表述的美国原厂皮卡范围，1991 Chevrolet GMT400 + Crew，以及 Chevrolet 1991 R/V 非 1-ton + Crew，标 `EXCLUDED` 并保存目录定位。 |

输出保持单年，并保留未审核候选列表。`1988–1991` 既会填补缺年的 1989、1990，也会混入不相同的车型身份。若是实际 SKU 作业，商品适配仍需对照项目批准的规则或实物匹配记录。

### 例 2｜斜杠简写和 GMC Crew

原始适配字段 `GMC C/K 25/3500 1975 Crew LB(8')`。`25` 在 1975 GMC 的上下文产生 2500 候选。查同年原厂箱长表，确认 `GMC C2500` 和 `GMC C3500`（均为 1975、Square Body CK、2WD、Crew、8-ft Wide-Side），锚点为 B02。保留 `C25`、`C35` 作为有待本年铭牌证据的输入别名。同目录 PDF 第 2 页的说明提到 4WD 3+3，PDF 第 5 页的 Crew 箱长栏列 C-2500/C-3500，四驱表则列 K-1500/K-2500。把潜在的 K2500/K3500 Crew 具体型号及箱长保留为 `REVIEW / SOURCE_CONFLICT`，追查订购表或增补页。未指定轮型时，显示已确认的车辆配置并保留未证实轮型的 `null`。若输入为 `GMC C10 1975`，标 `REVIEW / MODEL_ALIAS_AMBIGUOUS`；核实用户是否把 Chevrolet 系列名用作 GMC 同级别速记。

### 例 3｜同年不同箱床，精确筛选

原始适配字段 `Chevrolet C/K Longhorn 1972 Regular LB(8.5')`。以 B01 的型号与货箱两张表交叉确认 Chevrolet C20 Longhorn、C30 Longhorn（1972、Action Line、2WD、Regular、8.5-ft Fleetside）为车辆配置 `CONFIRMED`。如果输入改为 `Chevrolet C/K 1972 Regular LB(9')`，依据同一厂家资料尝试 C30 Stepside，输出仅匹配到 9-ft 的车辆配置，拒绝 C30 Longhorn 这一候选配置。若品牌字段另有 GMC，其同年 9-ft 或 8.5-ft 配置另行取证。独立运行 `GMC C/K 1963/1967 Regular LB(9')` 时，1963 由 B13 输出 `GMC 2500 Series / Model 2503`、Regular、9-ft Fenderside。1967 按 B11 输出同一 3500 系列的 `CM-3500` 与 `CS-3500` 原厂代码分支（两驱、Action Line、Fenderside、9-ft），保留原代码差别，不以 Chevrolet C30 代称。

### 例 4｜轮型限制和连续边界

以下为测试用合成数据，验证算法，不作为历史证据。请求 `Chevy/GMC C/K 3500 1997-2000 Crew LB(8')`，SKU 规则排除 `1998 DRW`。测试库有 Chevrolet C3500/GMT400/Crew/8-ft/DRW 的 1997、1998、1999，三年车辆配置均证实。另有 2000 同身份的轮型未知行。假定本例已单独证实 1997、1999 的 SKU 适配。

- Chevrolet SKU 映射为 1997、1999 两段 `CONFIRMED`，1998 `EXCLUDED / EXPLICIT_SKU_EXCLUSION`，2000 `REVIEW`（本测试的 SKU 证据不足。启用 `EXACT(DRW)` 时也不能通过未知值）。
- GMC 没有同品牌配置条目时为 `REVIEW`，保留车型候选，不继承 Chevrolet。输入的 1997–2000 不能变成一段 SKU 适配。
- 若仅将标题的 DRW 词隐藏，原子轮型、排除项以及有间断的年份保持原状。

## 6. JSON 字段建议

这是建议的中间交换格式。按 `record_id` 追踪一辆车型年的一条配置主张，只有确认同一身份和同一配置的来源可以共享一条记录。`query` 与可为空的事实值分开。多值选择用数组，区间输出另存 `year_start`、`year_end`、`atomic_ids` 和逐年依据。示例对应例 2 的一条车辆配置，SKU 适配仍待核。

```json
{
  "schema_version": "ck-handbook-draft-1",
  "input_id": "EXAMPLE-02",
  "raw_fitment": "GMC C/K 25/3500 1975 Crew LB(8')",
  "query": {
    "market": "US",
    "model_years": [1975],
    "cab": {"mode": "EXACT", "value": "CREW"},
    "bed_nominal_in": {"mode": "EXACT", "value": 96},
    "box_style": {"mode": "ANY"},
    "rear_wheels": {"mode": "ANY"}
  },
  "record": {
    "record_id": "US:GMC:GEN3:CK:1975:C2500:PICKUP:CREW:96:WIDESIDE",
    "market": "US",
    "make": "GMC",
    "model_code": "C2500",
    "factory_series_raw": "C-2500",
    "factory_model_id": null,
    "model_year": 1975,
    "generation": "GEN3_SQUARE_BODY",
    "naming_phase": "CK",
    "series_class": 2500,
    "drive": "2WD",
    "body_type": "PICKUP",
    "cab": "CREW",
    "cab_raw": "CREW CAB",
    "bed_nominal_in": 96,
    "bed_inside_in": 98,
    "bed_raw": "8",
    "box_style": "WIDESIDE",
    "box_style_raw": "WIDE-SIDE PICKUP",
    "rear_wheels": null,
    "special_variant": null,
    "consumer_bucket": "Square Body 20&30",
    "vehicle_status": "CONFIRMED",
    "fitment_status": "REVIEW",
    "reason_codes": ["SKU_EVIDENCE_MISSING"],
    "source_refs": [
      {"source_id": "B02", "pdf_page": 5, "printed_page": 9, "locator": "Dimensions, Wide-Side Pickup / Crew Cab C-2500"}
    ],
    "conflicts": [],
    "exclusions": []
  }
}
```

生产记录用独立 ID 或经核复合键。若同一车的 SRW、DRW 都有证据，将轮型键纳入 ID，`null` 不能覆盖有值行。证据对象再加 `claim_fields`、`observed_market`、`accessed_on`、来源类型、URL 或文件路径/版本/指针、转录及表列限定。独立记录 `variant_applicability` 表达某字段确实不适用，避免用 `null` 表示「无特殊版」或「任何版」。将旧库原始行及其原始状态保存为独立 `source_records`，让同一主张可关联多个来源。

## 7. 标题生成

- 从已确认且符合本任务用途的映射出发，仅替换车型片段及必要的年份片段。逐字符保留原 Cab、Bed、卖点、品牌以外的其余文案和格式。`Cab/Bed` 的规范化字段只用于内部匹配。缺少安全发布映射时保留原标题待核，另交可核实的改写候选。
- 每个不同车型年段跟随自己的品牌和车型。相同字面代码在两品牌都得到独立确认时，可以写 `Chevy & GMC C3500` 等短写，且仅限输出含义完全一致的区段。跨品牌、跨代、跨配置的标题不得把总年段挂到所有车型。
- 不自行增加 `Select`、`Fits`、`Pickup`。原文已有同词时保留。只有用户明确要求时才压缩到 200 或 50 字符。优先用允许的品牌缩写、合并同条件区间及缩短分隔符，原有 Cab/Bed、其它卖点和排除标记仍按授权范围处理。按照请求的比较符验证字符数，`小于 50` 即最多 49 个字符。默认计空格和标点，目标系统另有计数法时以目标系统为准。
- 多品牌或多区间在上限内写不清时，将长度可行的 SKU 识别标签和完整适配表一并列出，标明用途。如果要求的是一条可直接发布的完整标题且仍无法满足，报告超限或信息丢失的具体位置。禁止以共同大年份、误导性的车系名或删去必要限制来凑字数。
- 格式示例（假定 1972 两项的商品适配均已另外确认）。输入 `Chevy C/K Longhorn 1972 Regular LB(8.5') Waterproof`，输出 `Chevy C20/C30 Longhorn 1972 Regular LB(8.5') Waterproof`。输出为 55 字符。如果用户同时要求少于 50 且保留全部卖点，须另行处理长度冲突，完整映射继续保留。

## 8. 核验清单与不可做事项

交付前逐行执行以下检查，报告未决数和出处。

- [ ] 输入的品牌、车型词、年份、Cab/Bed 和否定条件的作用域已记录。无未登记的舍弃 token。
- [ ] 每个发布原子项有美国市场、明确品牌、车型年、代际/阶段、具体车型、同一配置的 Cab/Bed 证据。GMC 无 Chevrolet 短码借用，无跨市场复制。
- [ ] `C/K 25/3500` 无额外 1500。GMC 短长码去重有同年同身份依据。1988 R/V 和 GMT400 分开，1999–2000 GMT400 与 GMT800 分开。
- [ ] 箱长各档无混并，`Bonus Cab` 未被当作 Extended、Crew 或 Double。Box Style、轮型只在明确约束时匹配。`null` 不满足某个特定值或排除条件。
- [ ] 缺行和冲突落入 `REVIEW`。`EXCLUDED` 指向反证或明确范围。轮型和既有 SKU 排除不会随标题压缩而丢失。
- [ ] 逐年展开压缩后的区间，结果与待发布原子行完全相同，并可追到逐年证据。无跨未知项、断年、品牌或变体合并。
- [ ] 标题的 Cab/Bed 与其它未获编辑授权的字符保持原样，年份语义可还原，压缩后按实际字符数过检。
- [ ] 交付时保留未决条目、品牌/车型/年款/配置冲突、本地替代来源和 v2.2 可用状态。数据迁移遵守项目已有的审核入口。

**不可做事项**

- 不用车型总年段填满每个 Cab/Bed，不将相邻年份、零件跨年适用、收录车辆或车架尺寸当作当年原厂配置证据。
- 不用一个尺寸行、一条 `TRIM` 列或消费者分类反推完整车型清单，不把宽度安全值当成所有成员的原厂测量值。
- 不把同码跨品牌、同名跨代、近似货箱和轮型合并。不要用照片外观或轴距单独决定具体 SKU。
- 不根据标题生成结果反写审计事实，不覆盖旧裁决或删除相互矛盾的来源。未能取得原件时不编造 v2.2 的字段、统计、配置行或来源页码。

## 9. 公开证据索引

以下页码使用从 1 开始的 PDF 页。链接指向 GM/厂方作品原件或扫描镜像。目录印刷页只在能辨认时附注。页面只支撑所列字段。

- **B01｜1972 Chevrolet Truck，GM Heritage。** PDF 第 4 页车型与箱长表、第 7 页 Fleetside/Longhorn、第 8 页 Stepside、第 13 页车型价目表。按表区分 C20/C30 Longhorn 与 C30 9-ft Stepside，C30 9-ft 实测栏为 108¼ 英寸，名义档仍为 108。 [车型表 p.4](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1972-Chevrolet-Truck.pdf#page=4) · [Longhorn p.7](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1972-Chevrolet-Truck.pdf#page=7) · [Stepside p.8](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1972-Chevrolet-Truck.pdf#page=8) · [价目表 p.13](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1972-Chevrolet-Truck.pdf#page=13)
- **B02｜1975 GMC Pickups，GMC 原厂销售目录。** PDF 第 5 页，印刷第 8–9 页。四驱表见 K-1500/K-2500。右页将 Crew C-2500/C-3500、8-ft Wide-Side pickup 与 stake 平台分列。PDF 第 2 页的 4WD 3+3 概述未给出相同粒度的车型表。 [概述 p.2](https://xr793.com/wp-content/uploads/2017/08/1975-GMC-Pickups.pdf#page=2) · [目录 p.5](https://xr793.com/wp-content/uploads/2017/08/1975-GMC-Pickups.pdf#page=5)
- **B03｜1987 Chevrolet Full-Size Pickup 与 1987 GMC R&V Pickups。** Chevrolet PDF 第 8 页（印刷第 14–15 页）列 R/V 10/20/30，并列 GMC 1500/2500/3500 前缀系列。GMC PDF 第 5、7 页展示 Bonus/Crew 和技术表，封底标 `8979-87 USA`、印于加拿大。具体车型查相应车型栏。 [Chevrolet p.8](https://xr793.com/wp-content/uploads/2019/06/1987-Chevrolet-Full-Size-Pickup.pdf#page=8) · [GMC p.5](https://xr793.com/wp-content/uploads/2025/06/1987-GMC-Full-Size-Pickups-CAD.pdf#page=5) · [GMC p.7](https://xr793.com/wp-content/uploads/2025/06/1987-GMC-Full-Size-Pickups-CAD.pdf#page=7)
- **B04｜1988 GMC V-Pickup, V-Jimmy, Suburban, Bonus/Crew Cab。** PDF 第 7 页 Crew 说明（印刷第 12–13 页。前一跨页第 10–11 页也列有配置）。原厂区分 Crew 与 Bonus，并列出 8-ft Wideside、R-2500 Crew、R-3500 Crew、V-3500 Crew 和部分双后轮条件。按各车型段和市场再使用技术表。 [1988 GMC 旧车身目录 p.7](https://xr793.com/wp-content/uploads/2017/08/1988-GMC.pdf#page=7)
- **B05｜1991 Chevrolet Compact & Full-Size Pickups。** 选车概览印刷第 2 页（PDF 第 3 页），另见 PDF 第 39 页、印刷第 54–55 页 R/V Crew/Bonus。新 C/K 为 Regular/Extended，旧 R/V 有两驱/四驱 1-ton 的 8-ft Crew/Bonus。 [选车概览](https://xr793.com/wp-content/uploads/2018/10/1991-Chevrolet-Pickups.pdf#page=3) · [R/V Crew/Bonus p.39](https://xr793.com/wp-content/uploads/2018/10/1991-Chevrolet-Pickups.pdf#page=39)
- **B06｜1999 GM Upfitter，C/K Truck (Current) / General Information。** Current 第 30 页的轴距与载荷分布表，以及 General Information 第 13 页认证标牌，证明旧车身技术文档区分系列/车型类别。订购可用性、品牌、箱长和轮型仍按具体配置表核查。 [Current p.30](https://www.gmupfitter.com/wp-content/uploads/2021/07/1999_LD_CKTruckCurrent.pdf#page=30) · [General Information p.13](https://www.gmupfitter.com/wp-content/uploads/2021/07/1999_LD_GeneralInformation.pdf#page=13)
- **B07｜2000 Chevrolet C/K & Silverado Truck Restoration Kit。** PDF 第 27 页区分旧款 C/K 2500、3500 的 Regular/Extended 与 Crew 类目。该页支持系列与 Cab 类目的核查起点，箱长和轮型仍按具体配置页匹配。 [2000 Chevrolet 套件 p.27](https://gmt400.info/wp-content/uploads/2023/09/2000-Chevrolet-Truck-and-Silverado.pdf#page=27)
- **B08｜1973 GMC Pickups, Suburbans, Cab & Chassis。** PDF 与印刷页均为第 8、10 页。第 8 页列两驱 3/4-ton、1-ton 的 3+3 与原厂 8-ft Wide-Side，亦列 1-ton 3+3 可用 DRW。第 10 页四驱表用 K-1500/K-2500。 [3+3 p.8](https://xr793.com/wp-content/uploads/2017/07/1973-GMC-Pickups-and-Suburbans.pdf#page=8) · [四驱车型 p.10](https://xr793.com/wp-content/uploads/2017/07/1973-GMC-Pickups-and-Suburbans.pdf#page=10)
- **B09｜1979 GMC Pickups。** PDF 第 8 页，印刷第 14–15 页。GMC 与 Chevrolet 在同一目录按不同品牌名称和车身形式列出两门及四门车型。按原文区分各自 1500/2500/3500 与 10/20/30，以及 pickup 和 chassis。 [1979 GMC 目录 p.8](https://xr793.com/wp-content/uploads/2017/08/1979-GMC-Pickups.pdf#page=8)
- **B10｜1988 GMC Trucks 与 1991 GMC Sierra。** 1988 GMC Trucks PDF 第 2 页提供新 Sierra 的独立入口。1991 Sierra PDF 第 16 页含尺寸和 Wideside，另见车型表及拖曳页的 K-3500 Club Coupe。查 GMT400 GMC 时依本品牌列读取，避免把共用技术资料当成 GMC 全年全配置确认。 [1988 新 Sierra p.2](https://xr793.com/wp-content/uploads/2021/11/1988-GMC-Trucks.pdf#page=2) · [1991 GMC Sierra p.16](https://www.xr793.com/wp-content/uploads/2017/07/1991-GMC-Sierra.pdf#page=16)
- **B11｜1967 GMC Light Tonnage Models。** PDF 第 5 页 `Dimensions` 表的 Fenderside Pickup 列明确把 CM-3500、CS-3500 与 9-ft、133-in 轴距相连。该表单列 9-ft Stake。PDF 第 10 页的规格表另列 KM-1500/KM-2500 四驱，保留当年完整系列写法。 [箱床表 p.5](https://xr793.com/wp-content/uploads/2024/09/1967-GMC-Pickup.pdf#page=5) · [车系表 p.10](https://xr793.com/wp-content/uploads/2024/09/1967-GMC-Pickup.pdf#page=10)
- **B12｜1960 Chevrolet Truck，GM Heritage。** PDF 第 6 页（General-5）动力传动表列 K10/K20 和 C14/C15、C25、C36。第 7 页（General-6）为完整编号对照，第 10 页（General-9）为车型和车身长度栏。区别 `K10` 系列身份和某个 K14xx 的货斗配置。 [动力表 p.6](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1960-Chevrolet-Truck.pdf#page=6) · [编号表 p.7](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1960-Chevrolet-Truck.pdf#page=7) · [车身长度表 p.10](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet-trucks/1960-Chevrolet-Truck.pdf#page=10)
- **B13｜1963 GMC Pickups and Stake Racks，GMC 原厂销售目录。** PDF 第 4 页列 8-ft 1502/K1502，第 5 页列 9-ft Fenderside Model 2503，第 16 页规格表列 1000、1500、2500、K1000、K1500。出版物分列原厂皮卡与 stake。 [8-ft p.4](https://xr793.com/wp-content/uploads/2021/11/1963-GMC-Pickups.pdf#page=4) · [9-ft p.5](https://xr793.com/wp-content/uploads/2021/11/1963-GMC-Pickups.pdf#page=5) · [规格表 p.16](https://xr793.com/wp-content/uploads/2021/11/1963-GMC-Pickups.pdf#page=16)
