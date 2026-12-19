# ECS 子页面界面规范

适用于总导航下的业务站点。各项目继续负责页面结构、数据来源和主题。公共导航的两份静态资源由 [scripts/ecs-navigation](../scripts/ecs-navigation/) 维护。Nginx 已在 ECS 页面标题后引入同名脚本和样式，部署位置为 `/srv/www/ecs-quick-nav.js` 与 `/srv/www/ecs-quick-nav.css`。

## 页面与控件

| 项目 | 实测基准与使用方式 |
| --- | --- |
| 字体 | 继承各站原有字体。工作台页标题 22px，区域标题通常 16px。表格沿用项目原有正文字号，长字段可通过换行、表格内滚动或详情查看。 |
| 常规控件 | 尺码配对的查询、下拉、按钮为 34px。公共令牌 `--ecs-control` 供同一档工具栏复用。灵动岛内部导航实测 37px，主题按钮对齐同一档。 |
| 间距 | 工具栏常规间隙 8px，区块间隙 12、16 或 24px。正文使用可用宽度，公共页边距 24px，700px 及以下为 16px。参考页面已有合适的页边距时沿用。 |
| 表格 | 尺码配对结果行 32px，行内按钮单独使用紧凑尺寸。长宽高数值右对齐，SKU、ASIN 和车型编号保持原有字符串格式。宽表在自身容器内滚动。 |
| 顶部 | 左侧打开矩阵导航，中央显示当前项目和上下文，右侧提供高级操作与外观。桌面端在同一行安排搜索、筛选和项目主操作。 |
| 手机 | 760px 及以下显示底部业务分组。搜索栏下滚收起、回滑恢复，输入时避开软键盘，选文件等主操作留在拇指可及位置。 |
| 浮层 | 正文点击保持打开，点击遮罩或按 Esc 关闭并恢复焦点。需保存的编辑表单遵从项目原确认流程。优先使用原有业务控件处理导出和提交。 |

首页、商品与运营、设计与交付使用同一套布局。每个页面根据实际业务选择搜索、筛选和主操作。没有搜索对象时无需空搜索框。手机列表按整行进入详情，电脑保留目录和并排核对列。动效遵循系统减少动态效果偏好。

## 移动端导航深度

从目录进入主详情列表可以使用全屏导航。同一任务继续查看子记录时，使用底部弹层，并在弹层内展开具体数据。保留上层的筛选、选中项和滚动位置，不给同一组记录的每次选择增加整页导航。

例如，进入车型后全屏显示压缩尺码，点一个年段从底部打开对应的长宽高记录，点具体配置在该层内展开。点击遮罩、下拉、按 Esc 或系统返回，均回到刚才的压缩行。只有再次返回才回车型一览。版型与关联尺码、套车与关联车型等入口遵循相同规则。

全站导航沿用侧滑抽屉。主详情下的弹层可上推到接近屏顶，保留上沿。上推后优先滚动内容，回到内容顶部再下拉恢复初始高度。主动切换模块和打开 PDF 仍保留独立入口。

卡片与压缩记录保持一整块触控区域，点缩略图与点行进入同一详情。手机端从详情看图使用底部大图，支持双指缩放、横滑换图和下滑收起。关闭后保留原年款、所选面板和浏览位置。

## 详情信息取舍

车辆参数、尺码对比、车型演变独占一行，可横滑切换，默认尺码对比。首屏直接给出关键数值。没有数据时移除对应图片和套车控件，保留有效的关联图纸。弱信息先筛除，值得保留的规则与来源用短备注随内容展示，避免增加多层折叠和无关入口。

车型演变以预估销量、市场潜力、车长、车宽、车高为主，五项共享年份轴。用真实年度预估记录统计销量，区间潜力不按年累计。多配置显示尺寸范围，选定配置再查看对应数值。缺失年份留空。

## 作用域与页面差异

`html[data-workspace]` 按业务路径区分页面，公共导航使用 `#sx`。域内关键词报告通过父页同步搜索和配色，嵌入时只保留一份导航。车型与尺码继续使用 A2 的站内组件。菜单、字段、权限和导出逻辑保留在原业务站点。

- 商品资料、关联车衣、车型图库、上架检查结果和车罩关键词总表在手机上连续加载。过滤和排序变化后由原页面重新查询。手机图库通过中央入口选品牌，通过搜索旁的筛选按钮切换市场。
- 品牌店铺保留产品横幅和分类、品牌、车型层级。Logo 库在窄屏并排展示品牌图标。产品图片比例、商标和原图保持原规格。
- 尺码表原稿使用原生图幅和已有的“适宽 / 原尺寸”。外围留位和内部滚动仅影响屏幕阅读，印刷图稿不应用公共控件样式。
- 两个画板工具使用文件输入。关键词报告的计数按钮、图例、FBA 步骤按钮及表格内图标，各自按其信息量确定高度。
- 导航注入层覆盖由独立仓库发布的静态报告。脱离 ECS 单独打开的离线交付继续使用各自项目的样式。

## 公共工作台回归

使用含商品中心、车型图库、车标和画板依赖的本地站点快照。在两个终端设置同一个 `ECS_FIXTURE_ROOT`。第一条命令启动本地预览，第二条在另一个终端执行回归。

```powershell
$env:ECS_FIXTURE_ROOT = (Resolve-Path 'work/ecs-ui-1216').Path
python scripts/ecs-navigation/checks/serve.py 9183 candidate
```

```powershell
$env:ECS_FIXTURE_ROOT = (Resolve-Path 'work/ecs-ui-1216').Path
python scripts/ecs-navigation/checks/workspace.py 9183 --full
```

默认使用 Edge，`ECS_TEST_CHANNEL` 可以指定其他已安装的 Chromium 通道。测试仅访问回环预览，商品编辑使用模拟批次接口。截图存入 `ECS_EVIDENCE_ROOT/workspace`。发布前核验两份公共资源与引用文件的线上摘要，保留原文件，更新首页和 Nginx 的版本号，检查配置并平滑重载。

## 历史页面和样式基准

验收在本地回环地址运行。快照由同一 Chromium 版本、固定数据、中文语言、上海时区、默认主题和减少动效生成。审阅后的像素基准与 SHA 清单见[验收记录](../reports/website/ecs-ui-20261208/验收报告.md)。

在仓库根目录执行以下步骤。先将验收记录所列的本地样例包置于 `work/ecs-ui-20261208/`，相邻工作区保留对应 Logo 素材与车缝项目。Python 需安装 Playwright、Pillow、PyMuPDF，以及两个画板工具原有的 Flask 依赖。

```powershell
python scripts/ecs-navigation/checks/prepare.py
# 在两个独立终端启动回环预览
python scripts/ecs-navigation/checks/serve.py 9182
python scripts/ecs-navigation/checks/serve.py 9183 candidate
```

```powershell
python scripts/ecs-navigation/checks/matrix.py candidate
python scripts/ecs-navigation/checks/matrix.py candidate --no-sheets --views 390x844
python scripts/ecs-navigation/checks/zoom.py candidate
python scripts/ecs-navigation/checks/layout.py work/ecs-ui-20261208/captures/candidate
python scripts/ecs-navigation/checks/sheets.py
python scripts/ecs-navigation/checks/flows.py candidate
python scripts/ecs-navigation/checks/compare.py work/ecs-ui-20261208/captures/candidate --views 1920x1080 1536x864 1440x900 1280x720
```

`ECS_TEST_VIEW` 指定操作用例视口，如 `1536x864`。`ECS_EVIDENCE_ROOT` 可以指定新的截图目录。比较器核验已审阅文件的 SHA，再逐像素比较。出现差异时打开对应新旧图审查，验收脚本不会替换已审阅基准。
