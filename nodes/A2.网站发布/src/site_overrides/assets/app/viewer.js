(function () {
  const {
    parseTsv,
    extractRecords,
    logoMake,
    sourceTags,
    pickupKey,
    nonPickupKey,
    sameText,
    recordKind,
    compareBedValues,
    firstNumber,
    compareValues,
    fieldAtoms,
    fieldAtomicValues,
    expandYearRangeAtoms,
    parseSizeViewYaml,
    parseYamlValue,
    mergeViewConfig,
    csvList,
    unique,
    uniqueInOrder,
    uniqueYears,
    expandYears,
    normalizeMake,
    normalizeSearchText,
    recordMatchesVehicleCode,
    expandMatchShard,
    recordMatchesSearchToken,
    parseGlobalSearch,
    runGlobalSearch,
    searchSuggestions,
    queryVehicleKind,
    cleanField,
    cleanText,
    escapeHtml
  } = window.SizeViewerData; // 数据纯函数，见 viewer-data.js
  const config = window.SIZE_CHART_VIEWER;
  const app = document.getElementById("app");

  if (!config || !app) {
    return;
  }

  const directories = config.directories || [];
  const pageMode = config.pageMode || "search";
  const chartMarkets = [
    { id: "US", label: "美国", stores: [["US", "全量"], ["TM", "US-TM"]] },
    { id: "EU", label: "欧洲", stores: [["EU", "全量"]] },
    { id: "RU", label: "俄罗斯", stores: [["RU", "全量"]] }
  ];
  const requestedChartStore = new URLSearchParams(window.location.search).get("store");
  let chartMarket = chartMarkets.find(({ stores }) => stores.some(([value]) => value === requestedChartStore))
    || chartMarkets[0];
  let chartStore = chartMarket.stores.some(([value]) => value === requestedChartStore)
    ? requestedChartStore : chartMarket.id;
  // 侧栏高亮：搜索页是尺码配对，Size Chart 页是 chart
  const defaultViewConfig = {
    filters: {
      construct: { label: "CONSTRUCT", empty_label: "All constructs", source: "CONST", atomize: true },
      cab: { label: "CAB", empty_label: "All cabs", source: "CAB", atomize: true },
      bed: { label: "BED", empty_label: "All beds", source: "BED", atomize: true }
    },
    table_fields: {
      const: { label: "CONST", source: "CONST" },
      cab: { label: "CAB", source: "CAB" },
      bed: { label: "BED", source: "BED" }
    },
    excel_source: {
      match_data_path: "data/generated/size-match.json"
    },
    size_colors: {
      a: "#1777c8",
      c: "#d62828",
      h: "#00a6a6",
      s: "#f28c28",
      other: "#6b7280",
      text: "#ffffff"
    },
    match_sources: [],
    size_reference: {
      data_path: "data/generated/size-ref.json",
      match_field: "通用尺码"
    }
  };
  let activeChartSelection = "all";
  let settingsOpen = false;
  let viewConfig = defaultViewConfig;
  const frameStates = new Map();
  let chartOriginalSize = false;
  const directoryIndexes = new Map();
  const directoryMetadata = new Map();
  const tsvIndexes = new Map();
  const matchBundlePromises = new Map();
  const configuredMatchIndexPromises = new Map();
  const modelMetricsByRecord = new WeakMap();
  const modelMetricColumns = ["销量合计", "市场潜力"];
  const configuredMatchManifestPromises = new Map();
  const matchDataOrigins = new Map();
  const sizeReferenceIndex = new Map();
  const sizeReferenceOrder = new Map();
  // 尺码配对 SIZE hover：按记录所属国别（US/EU/RU）读取 A0 尺码规则，店铺来源再按货架把发货尺码换回匹配尺码（viewer-rules.js）
  const sizeRules = window.SizeViewerRules.createRuleIndex({ sourceGroup: (name) => sourceGroup(name) });
  const initialSearchQuery = initialQuery();
  const searchState = {
    scopeKey: "",
    records: [],
    columns: [],
    query: initialSearchQuery,
    selectedSource: "",
    vehicleKind: "nonpick",  // 非皮卡与皮卡分开检索：只加载并显示当前类别的分片
    selectedMake: "",
    selectedSize: "", research: "",
    selectedModel: "",
    selectedYear: "",
    selectedConstruct: "",
    selectedCab: "",
    selectedBed: "",
    columnFilters: {},
    openFilter: "",
    columnWidths: {},  // 用户拖动设定的列宽；未设定的列按表头与内容自动计算
    filterSearch: "",  // 当前筛选弹层里的选项搜索词
    resetResultScroll: false,
    visibleColumns: null,
    fieldOrder: [...(config.fieldOrder || [])],  // 页面可指定初始列顺序；表格设置里仍可调整
    dimensionUnit: "cm",
    resultView: "table",
    tableFontSize: "md",
    resultLimit: 50,
    resultPage: 1,
    sortField: "",
    sortDirection: "asc",
    status: "idle",
    message: "",
    availableMakes: [],
    requiresMakeSelection: false,
    tableMode: initialTableMode()  // 压缩表 / 全量表：同一份分片的两种视图（config.tableModes），?view= 可直接指定
  };
  let batchScope = null;
  document.addEventListener("batch-fitment-table", ({detail}) => {
    window.clearTimeout(globalSearchTimer);
    resetSearchFilters();
    const members = new Map();
    const kinds = new Set();
    for (const item of detail.items) {
      kinds.add(item.record.kind);
      if (!members.has(item.id)) members.set(item.id,new Set());
      for (const year of item.years) members.get(item.id).add(year);
    }
    batchScope = {members,label:detail.scope};
    Object.assign(searchState,{query:"", selectedSource:detail.source, tableMode:"full", resultView:"table",
      vehicleKind:kinds.size === 1 ? [...kinds][0] : "all", resetResultScroll:true});
    syncTableModeUrl();
    render();
  });
  const maxResultPageSize = 500;
  const VEHICLE_KINDS = [["nonpick", "非皮卡"], ["pick", "皮卡"]];
  let searchLoadToken = 0;
  let globalSearchTimer = 0;
  let refreshSearchSuggestions = () => {};
  let frameSearchTimer = 0;
  let headerFilterCloseTimer = 0;
  let copyFeedbackTimer = 0;
  // 压缩代号页：已展开来源车型的记录（记录对象随数据缓存常驻，重绘后保持展开）与当前表格渲染的记录
  const expandedSourceRecords = new WeakSet();
  let renderedResultRecords = [];
  // 车型代码表（CODE 前四位 → MAKE、MODEL、类别），有搜索词时才加载，用于 8 位代码解析与按车型自动切换类别；
  // 首屏的 ?q= 只在首次渲染时检查一次。lastAutoKind：上次按查询识别出的类别，识别结果不变时不再切换（保留用户随后的手动选择）
  let vehicleCodes = null;
  let makeAliases = {};
  let modelGroups = [];
  let vehicleCodesPromise = null;
  let initialVehicleCodeChecked = false;
  let lastAutoKind = "";
  // 本次搜索因会清空结果而被忽略的词（filterBySearchTokens），显示在结果摘要里
  let ignoredSearchTokens = [];
  // 车型尺寸演变可视化（size-evolution.js）：只在页面配置 evolution.enabled 时启用（size-chart 不启用）。
  // 选择状态按稳定 recordKey 存储，翻页、排序、切换表格/散点图时保留；source 或类别切换时清空。
  const evolutionConfig = config.evolution || {};
  const evolutionData = window.SizeEvolutionData || null;
  const evolutionAvailable = pageMode === "search" && Boolean(evolutionConfig.enabled && evolutionData && window.SizeEvolution);
  const EVOLUTION_COLUMN = "__evolution__";
  const EVOLUTION_COLUMN_WIDTH = "36px";
  const evolutionSelection = new Map();
  let selectedDashboardModel = "";
  let evolutionSelectionScope = "";
  let evolutionMatches = [];
  let evolutionPageRecords = new Map();
  const scatterDimensions = { L: "长度", W: "宽度", H: "高度" };
  const scatterAxes = { x: "L", y: "W" };
  const scatterGroupNames = {make: "MAKE", model: "MODEL", family: "主 Model", type: "车型类型（TYPE）"};
  const scatterPalette = ["#007b80", "#bc5528", "#6356b5", "#3476bb", "#a3447c", "#527b32", "#977016", "#535f75"];
  const scatterColors = new Map(Object.keys(scatterGroupNames).map(key => [key, new Map()]));
  const hiddenScatterGroups = new Set();
  let scatterGroupBy = "make";
  let sizeRulesOrigin = null;
  let storeGroupsOrigin = null;
  // SHAPE（车罩外形分类）中文名与说明：数据清单 shape_labels 提供，SHAPE 单元格悬停显示
  let shapeLabels = {};
  let shapeReviews = {};

  // 尺码配对页：压缩表视图是 A1 压缩记录（来源行带 DIMENSION-ID），全量表视图是 A0 行；车型可视化历史读同一份分片的全量行
  function evolutionOn() {
    return evolutionAvailable;
  }

  function applyPageMatchConfig() {
    if (!config.matchDataPath) return;
    viewConfig = {
      ...viewConfig,
      excel_source: { ...(viewConfig.excel_source || {}), match_data_path: config.matchDataPath },
      match_sources: config.matchSources || []
    };
  }

  function initialQuery() {
    return new URLSearchParams(window.location.search).get("q") || "";
  }

  // 尺码配对页的数据视图：页面声明 tableModes 时显示「视图」切换；同一份分片，切换只改显示逻辑，不重新下载
  function tableModes() {
    return Array.isArray(config.tableModes) ? config.tableModes.filter((mode) => mode && mode.key) : [];
  }

  function initialTableMode() {
    const modes = tableModes().map((mode) => mode.key);
    if (!modes.length) return "full";
    const requested = new URLSearchParams(window.location.search).get("view");
    if (modes.includes(requested)) return requested;
    return modes.includes(config.defaultTableMode) ? config.defaultTableMode : modes[0];
  }

  function tableModeLabel(key) {
    return tableModes().find((mode) => mode.key === key)?.label || key;
  }

  function syncTableModeUrl() {
    if (!tableModes().length || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    url.searchParams.set("view", searchState.tableMode);
    window.history.replaceState(window.history.state, "", url);
  }

  function pagePath(directory, file) {
    return `${config.basePath}${directory.name}/${file}`;
  }

  function chartDirectories() {
    if (activeChartSelection === "all") {
      return directories;
    }
    if (activeChartSelection.startsWith("source:")) {
      const source = activeChartSelection.slice("source:".length);
      return directories.filter((directory) => topSource(directory.name) === source);
    }
    if (activeChartSelection.startsWith("dir:")) {
      const name = activeChartSelection.slice("dir:".length);
      return directories.filter((directory) => directory.name === name);
    }
    return directories;
  }

  function selectedSizeCharts() {
    return ["nonpick", "pick"].flatMap((kind) => {
      const directory = directories.find(({ name }) => name === `${chartStore}/${kind}`);
      if (!directory) return [];
      const category = kind === "pick" ? "皮卡" : "非皮卡";
      return directory.files.map((file, index) => ({
        id: `chart-${kind}-${index + 1}`,
        label: directory.files.length === 1 ? category : `${category} ${index + 1}`,
        page: pagePath(directory, file)
      }));
    });
  }

  function sizeChartMarkup() {
    const charts = selectedSizeCharts();
    const options = (entries, selected) => entries.map(([value, label]) =>
      `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`).join("");
    return `
      <header class="size-charts-header">
        <h1>尺码表</h1>
        <div class="size-chart-filters">
          <label>国家／地区<select class="search-select" data-chart-market>${options(chartMarkets.map(({ id, label }) => [id, label]), chartMarket.id)}</select></label>
          <label>店铺<select class="search-select" data-chart-store>${options(chartMarket.stores, chartStore)}</select></label>
          <div class="chart-scale-controls" role="group" aria-label="图幅缩放">
            <button type="button" data-chart-scale="fit" aria-pressed="${!chartOriginalSize}">适宽</button>
            <button type="button" data-chart-scale="original" aria-pressed="${chartOriginalSize}">原尺寸</button>
          </div>
          ${chartStore === chartMarket.id ? '<span class="size-chart-scope">假设所有可匹配尺码均已上架</span>' : ""}
        </div>
        <nav class="size-chart-jumps" aria-label="尺码表目录">
          ${charts.map(({ id, label }) => `<a href="#${id}">${label}</a>`).join("")}
        </nav>
      </header>
      ${charts.map(({ id, label, page }, index) => `
        <figure class="size-chart-page" id="${id}">
          <div class="frame-shell"><iframe class="page-frame" title="${label}尺码表" src="${escapeHtml(page)}"${index ? ' loading="lazy"' : ""}></iframe></div>
        </figure>
      `).join("")}
    `;
  }

  function bindSizeCharts() {
    const panel = app.querySelector(".size-charts-panel");
    panel.querySelectorAll(".page-frame").forEach((frame) => {
      frame.addEventListener("load", () => {
        measureFrame(frame);
        resizeFrames();
      }, { once: true });
    });
    resizeFrames();

    panel.querySelectorAll("[data-chart-scale]").forEach(button => {
      button.onclick = () => {
        chartOriginalSize = button.dataset.chartScale === "original";
        panel.querySelectorAll("[data-chart-scale]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
        resizeFrames();
      };
    });
    panel.onchange = (event) => {
      const filter = event.target;
      if (filter.matches("[data-chart-market]")) {
        chartMarket = chartMarkets.find(({ id }) => id === filter.value);
        chartStore = chartMarket.id;
      } else {
        chartStore = filter.value;
      }
      const selector = filter.matches("[data-chart-market]") ? "[data-chart-market]" : "[data-chart-store]";
      const url = new URL(window.location.href);
      url.searchParams.set("store", chartStore);
      url.hash = "";
      history.replaceState(history.state, "", url);
      frameStates.clear();
      panel.innerHTML = sizeChartMarkup();
      panel.querySelector(selector).focus({ preventScroll: true });
      bindSizeCharts();
    };
  }

  function storeOptions() {
    const group = sourceGroup(searchState.selectedSource);
    return (viewConfig.match_sources || []).filter((source) => sourceGroup(source.name) === group);
  }

  function storeSourceFromUrl(params) {
    const source = params.get("source");
    return (viewConfig.match_sources || []).some(item => item.name === source) ? source : "US";
  }

  function sourceGroup(name) {
    const configured = (viewConfig.match_sources || []).find((source) => source.name === name);
    return cleanField(configured?.group) || cleanField(name);
  }

  function sourceOutlineMarkup() {
    const configuredSources = uniqueInOrder((viewConfig.match_sources || []).map((source) => sourceGroup(source.name)).filter(Boolean));
    const loadedSources = uniqueInOrder(searchState.records.map((record) => sourceGroup(sourceFilterValue(record))));
    const sources = uniqueInOrder([...configuredSources, ...loadedSources]);
    return `
      <ol class="chart-outline-list source-outline-list">
        ${sources.map((source) => `
          <li>
            <button class="chart-outline-node source-outline-node${sourceGroup(searchState.selectedSource) === source ? " is-active" : ""}" type="button" data-sidebar-source="${escapeHtml(source)}" aria-pressed="${sourceGroup(searchState.selectedSource) === source ? "true" : "false"}">
              <span class="chart-outline-dot"></span>
              <span>${escapeHtml(sourceLabel(source))}</span>
            </button>
          </li>
        `).join("")}
      </ol>
    `;
  }

  function render() {
    const isSearchPage = pageMode !== "charts";
    if (!isSearchPage) {
      app.innerHTML = `
        <main class="size-chart-shell">
          <section class="page-stack size-charts-panel" aria-label="Size Chart">${sizeChartMarkup()}</section>
        </main>`;
      bindSizeCharts();
      return;
    }
    app.innerHTML = `
      <main class="viewer-main viewer-shell">
        <button type="button" class="mobile-filter-launch" data-mobile-filters>筛选与设置</button>
        <dialog class="mobile-filter-drawer" aria-label="筛选与设置"><header><strong>筛选与设置</strong><button type="button" data-close-mobile>完成</button></header><div data-mobile-controls></div></dialog>
        <div class="viewer-content">
        ${isSearchPage ? `
        <section class="search-panel" aria-label="Size chart search">
          <div class="workspace-controls"><div class="global-search">
            <label>
              <span>搜索</span>
              <input class="global-search-input" type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="global-search-options" value="${escapeHtml(searchState.query)}" placeholder="车型可用逗号多选，如 Camry, Accord" autocomplete="off">
            </label>
            <div id="global-search-options" class="global-search-options" role="listbox" aria-label="搜索候选" hidden></div>
            <button class="search-reset" type="button">重置</button>
          </div>
          <div class="lazy-load-scope">
            <div class="vehicle-kind-field"><span>类别</span><div class="result-view-toggle vehicle-kind-toggle" role="group" aria-label="车型类别">
              ${VEHICLE_KINDS.map(([value, label]) => `<button type="button" data-vehicle-kind="${value}" class="${searchState.vehicleKind === value ? "is-active" : ""}" aria-pressed="${searchState.vehicleKind === value ? "true" : "false"}" ${searchState.status === "loading" ? "disabled" : ""}>${label}</button>`).join("")}
            </div></div>
            ${tableModes().length ? `<div class="vehicle-kind-field table-mode-field"><span>视图</span><div class="result-view-toggle table-mode-toggle" role="group" aria-label="数据视图">
              ${tableModes().map((mode) => `<button type="button" data-table-mode="${escapeHtml(mode.key)}" class="${searchState.tableMode === mode.key ? "is-active" : ""}" aria-pressed="${searchState.tableMode === mode.key ? "true" : "false"}" title="${escapeHtml(mode.key === "full" ? "A0 全量表：每个车型年份段一行" : "A1 压缩尺码表：同尺码合并，点品牌旁的箭头展开来源车型")}">${escapeHtml(mode.label || mode.key)}</button>`).join("")}
            </div></div>` : ""}
            ${searchState.selectedSource === "EU" ? '<a href="eu-generations.html">代际视图</a>' : ""}
            <label${storeOptions().length > 1 ? "" : " hidden"}><span>店铺</span><select class="search-select" data-lazy-source ${searchState.status === "loading" ? "disabled" : ""}>
              ${storeOptions().map((source) => `<option value="${escapeHtml(source.name)}"${searchState.selectedSource === source.name ? " selected" : ""}>${escapeHtml(cleanField(source.label) || sourceLabel(source.name))}</option>`).join("")}
            </select></label>
            <label><span>研究筛选</span><select class="search-select" data-research>
              ${Object.entries(researchPresets).map(([key,label]) => `<option value="${key}"${searchState.research === key ? " selected" : ""}>${label}</option>`).join("")}
            </select></label>
          </div>
          </div><div class="search-result-toolbar">
        <div class="match-context" aria-label="市场与表格选项">
          <nav aria-label="市场">${sourceOutlineMarkup()}</nav>
          <div class="unit-toggle" role="group" aria-label="长宽高单位">
            ${["mm", "cm", "in"].map(unit => `<button type="button" data-size-unit="${unit}" aria-pressed="${searchState.dimensionUnit === unit}">${unit.toUpperCase()}</button>`).join("")}
          </div>
          <button class="settings-launch" type="button" data-open-settings>表格设置</button>
        </div>
            ${batchScope ? `<button type="button" data-clear-batch>批量分析 · ${escapeHtml(batchScope.label)}（清除）</button>` : ""}
            <div class="search-summary" role="status"></div>
            ${tableModes().length && location.protocol !== "file:" ? '<button type="button" class="size-match-csv" data-size-match-csv title="导出当前店铺和视图的完整表格">导出 CSV</button>' : ""}
            ${window.BatchFitmentData ? '<button type="button" class="bf-launch" data-batch-fitment>批量分析</button>' : ""}
            ${evolutionOn() ? '<div class="model-dashboard-picker" data-model-picker hidden></div>' : ""}
            <div class="result-view-toggle" role="group" aria-label="结果视图">
              ${[
                ["table", "表格"],
                ...(evolutionOn() ? [["scatter", "散点图"]] : [])
              ].map(([value, label]) => `<button type="button" data-result-view="${value}" class="${searchState.resultView === value ? "is-active" : ""}" aria-pressed="${searchState.resultView === value ? "true" : "false"}">${label}</button>`).join("")}
            </div>
          </div>
          <div class="active-filter-chips" aria-label="Active filters"></div>
          <div class="search-results"></div>
          ${evolutionOn() ? `
            <section class="selection-actions" data-evolution-toolbar aria-label="所选记录与车型操作" hidden>
              <div class="selection-status" role="status" data-selection-status></div>
              <div class="selection-buttons">
                <button type="button" data-evolution-launch>车型可视化</button>
                <a data-dashboard-link>车型 Dashboard</a>
                <a data-compare-link>多车型对比 BI</a>
                <a data-scatter-link>配对散点图</a>
                <button type="button" data-evolution-clear>清空选择</button>
              </div>
            </section>
          ` : ""}
          <div class="copy-feedback" role="status" aria-live="polite"></div>
        </section>
        ${sizeSettingsModalMarkup()}
        ` : ""}
        </div>
      </main>
    `;

    setupMobileDrawer();
    bind();
    if (isSearchPage) {
      updateSearchControls();
      updateSearchResults();
      if (initialVehicleCodeChecked) {
        loadSearchIndex(currentSearchDirectories());
      } else {
        initialVehicleCodeChecked = true;
        // 首屏 URL 明确指定了 ?view= 时保持该视图，只切换类别
        const keepView = new URLSearchParams(window.location.search).has("view");
        applyQueryVehicleKind({ keepView }).then(() => loadSearchIndex(currentSearchDirectories()));
      }
    }
  }

  const mobileLayout = window.matchMedia("(max-width: 760px)");
  const drawerLocations = new Map();
  mobileLayout.addEventListener("change", setupMobileDrawer);

  function setupMobileDrawer() {
    const dialog = app.querySelector(".mobile-filter-drawer");
    if (!dialog) return;
    for (const [element, marker] of drawerLocations) {
      if (marker.isConnected) marker.replaceWith(element);
    }
    drawerLocations.clear();
    if (dialog.open) dialog.close();
    if (mobileLayout.matches) {
      for (const element of app.querySelectorAll(".match-context, .lazy-load-scope, .search-result-toolbar > .result-view-toggle")) {
        const marker = document.createComment("drawer control position");
        element.before(marker);
        drawerLocations.set(element, marker);
        dialog.querySelector("[data-mobile-controls]").append(element);
      }
    }
    const launch = app.querySelector("[data-mobile-filters]");
    launch.onclick = () => {
      dialog.showModal();
    };
    dialog.querySelector("[data-close-mobile]").onclick = () => dialog.close();
    dialog.onclick = event => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close(); } };
    dialog.onclose = () => launch.focus({ preventScroll: true });
  }

  function sizeFilterControlsMarkup() {
    return `
      <div class="sidebar-filter-title">字段筛选</div>
      <div class="sidebar-filter-list">
        <label>
          <span>MAKE</span>
          <select class="search-select" data-search-field="make" ${searchState.status === "loading" ? "disabled" : ""}>
            <option value="">All makes</option>
          </select>
        </label>
        <label>
          <span>MODEL</span>
          <select class="search-select" data-search-field="model" ${searchState.status === "loading" ? "disabled" : ""}>
            <option value="">All models</option>
          </select>
        </label>
        <label>
          <span>YEAR</span>
          <select class="search-select" data-search-field="year" ${searchState.status === "loading" ? "disabled" : ""}>
            <option value="">All years</option>
          </select>
        </label>
        <label>
          <span>${escapeHtml(filterConfig("construct").label)}</span>
          <select class="search-select" data-search-field="construct" ${searchState.status === "loading" ? "disabled" : ""}>
            <option value="">${escapeHtml(filterConfig("construct").empty_label)}</option>
          </select>
        </label>
        <label>
          <span>${escapeHtml(filterConfig("cab").label)}</span>
          <select class="search-select" data-search-field="cab" ${searchState.status === "loading" ? "disabled" : ""}>
            <option value="">${escapeHtml(filterConfig("cab").empty_label)}</option>
          </select>
        </label>
        <label>
          <span>${escapeHtml(filterConfig("bed").label)}</span>
          <select class="search-select" data-search-field="bed" ${searchState.status === "loading" ? "disabled" : ""}>
            <option value="">${escapeHtml(filterConfig("bed").empty_label)}</option>
          </select>
        </label>
      </div>
    `;
  }

  function sizeSettingsModalMarkup() {
    return `
      <div class="settings-overlay${settingsOpen ? " is-open" : ""}" data-settings-overlay>
        <section class="settings-dialog" role="dialog" aria-modal="true" aria-label="表格设置">
          <div class="settings-dialog-header">
            <div>
              <h3>表格设置</h3>
              <p>显示字段和排序</p>
            </div>
            <button type="button" class="settings-close" data-close-settings aria-label="关闭">×</button>
          </div>
          <div class="settings-dialog-body">
            <section class="settings-block">
              <h4>显示字段</h4>
              <div class="field-menu-panel settings-field-list">
                <div class="field-menu-heading">
                  <span>字段</span>
                  <span>顺序</span>
                </div>
                ${sizeDisplayFields().filter(field => !isLengthMarginColumn(field.key)).map((field) => `
                  <div class="field-option">
                    <label>
                      <input type="checkbox" data-size-field-toggle value="${escapeHtml(field.key)}" ${isSizeColumnVisible(field.key) ? "checked" : ""}>
                      <span>${escapeHtml(isSizeColumn(field.key) ? "尺码适配" : field.label)}</span>
                    </label>
                    <div class="field-order-actions">
                      <button type="button" data-size-move-field="${escapeHtml(field.key)}" data-move-direction="-1" title="上移">↑</button>
                      <button type="button" data-size-move-field="${escapeHtml(field.key)}" data-move-direction="1" title="下移">↓</button>
                    </div>
                  </div>
                `).join("")}
              </div>
            </section>
            <section class="settings-block">
              <h4>表格字号</h4>
              <div class="settings-segmented" role="group" aria-label="表格字号">
                ${[
                  ["sm", "紧凑"],
                  ["md", "标准"],
                  ["lg", "舒展"]
                ].map(([value, label]) => `
                  <button type="button" data-size-font="${value}" class="${searchState.tableFontSize === value ? "is-active" : ""}">${label}</button>
                `).join("")}
              </div>
            </section>
            <section class="settings-block">
              <h4>排序</h4>
              <div class="settings-sort-row">
                <label class="sort-control">
                  <span>排序字段</span>
                  <select class="search-select" data-size-sort-field ${searchState.status === "loading" ? "disabled" : ""}>
                    <option value="">默认顺序</option>
                    ${sizeDisplayFields().map((field) => `<option value="${escapeHtml(field.key)}"${searchState.sortField === field.key ? " selected" : ""}>${escapeHtml(field.label)}</option>`).join("")}
                  </select>
                </label>
                <button class="sort-direction" type="button" data-size-sort-direction title="切换排序方向">${searchState.sortDirection === "asc" ? "↑" : "↓"}</button>
              </div>
            </section>
          </div>
        </section>
      </div>
    `;
  }

  function bind() {
    app.querySelector("[data-size-match-csv]")?.addEventListener("click", exportStoreCsv);
    app.querySelectorAll("[data-open-settings]").forEach((button) => {
      button.addEventListener("click", () => {
        settingsOpen = true;
        render();
      });
    });

    app.querySelectorAll("[data-close-settings]").forEach((button) => {
      button.addEventListener("click", () => {
        settingsOpen = false;
        render();
      });
    });

    app.querySelectorAll("[data-settings-overlay]").forEach((overlay) => {
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
          settingsOpen = false;
          render();
        }
      });
    });

    app.querySelectorAll("[data-sidebar-source]").forEach((button) => {
      button.addEventListener("click", () => {
        batchScope = null;
        searchState.selectedSource = button.dataset.sidebarSource || "";
        searchState.scopeKey = "";
        searchState.selectedMake = "";
        searchState.selectedSize = "";
        searchState.availableMakes = [];
        searchState.requiresMakeSelection = false;
        searchState.selectedModel = "";
        searchState.selectedYear = "";
        searchState.selectedConstruct = "";
        searchState.selectedCab = "";
        searchState.selectedBed = "";
        searchState.columnFilters = {};
        searchState.openFilter = "";
        searchState.sortField = "";
        searchState.sortDirection = "asc";
        searchState.resultPage = 1;
        render();
      });
    });

    app.querySelector("[data-research]")?.addEventListener("change", event => {
      searchState.research = event.target.value;
      searchState.resultPage = 1;
      searchState.resetResultScroll = true;
      updateSearchResults();
    });

    app.querySelector("[data-clear-batch]")?.addEventListener("click", () => { batchScope = null; render(); });
    const lazySourceSelect = app.querySelector("[data-lazy-source]");
    if (lazySourceSelect) lazySourceSelect.addEventListener("change", () => {
      batchScope = null;
      searchState.selectedSource = lazySourceSelect.value;
      searchState.selectedMake = "";
      searchState.selectedSize = "";
      searchState.availableMakes = [];
      searchState.scopeKey = "";
      searchState.resultPage = 1;
      render();
    });
    app.querySelectorAll("[data-vehicle-kind]").forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.vehicleKind === searchState.vehicleKind) return;
        searchState.vehicleKind = button.dataset.vehicleKind;
        searchState.availableMakes = [];
        resetSearchFilters();
        render();
      });
    });
    // 压缩表 / 全量表：保留搜索词、来源、类别、MAKE、SIZE 与 MODEL 等选择，只清列筛选与排序（两种视图的列不同）；
    // 分片已缓存，切换不重新下载
    app.querySelectorAll("[data-table-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        const nextMode = button.dataset.tableMode;
        if (nextMode === searchState.tableMode || !tableModes().some((mode) => mode.key === nextMode)) return;
        batchScope = null;
        searchState.tableMode = nextMode;
        searchState.scopeKey = "";
        searchState.columnFilters = {};
        searchState.openFilter = "";
        searchState.sortField = "";
        searchState.sortDirection = "asc";
        searchState.resultPage = 1;
        searchState.resetResultScroll = true;
        syncTableModeUrl();
        render();
      });
    });


    app.querySelectorAll("[data-dir]").forEach((button) => {
      button.addEventListener("click", () => {
        if (directories.some((directory) => directory.name === button.dataset.dir)) {
          activeChartSelection = `dir:${button.dataset.dir}`;
          frameStates.clear();
          render();
          window.scrollTo({ top: 0, behavior: "instant" });
        }
      });
    });

    const globalInput = app.querySelector(".global-search-input");
    if (!globalInput) return;
    window.SizeMatchSearch = {
      suggestions: query => searchSuggestions(query, recordsInSearchKind(), searchRecords),
      apply(query) {
        globalInput.value = query;
        globalInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    const suggestions = app.querySelector("#global-search-options");
    let options = [], active = -1, dismissed = false;
    function hideOptions() {
      suggestions.hidden = true;
      active = -1;
      globalInput.setAttribute("aria-expanded", "false");
      globalInput.removeAttribute("aria-activedescendant");
    }
    refreshSearchSuggestions = () => {
      hideOptions();
      if (dismissed || document.activeElement !== globalInput || searchState.status !== "ready") return;
      options = searchSuggestions(globalInput.value, recordsInSearchKind(), searchRecords);
      if (!options.length) return;
      suggestions.innerHTML = options.map((item, i) =>
        `<div role="option" aria-selected="false" id="global-search-opt-${i}" data-option="${i}">${escapeHtml(item.label)}${item.count ? `<small>${item.count} 条</small>` : ""}</div>`
      ).join("");
      suggestions.hidden = false;
      globalInput.setAttribute("aria-expanded", "true");
    };
    function chooseOption(index) {
      globalInput.value = options[index].query;
      globalInput.dispatchEvent(new Event("input", {bubbles: true}));
      dismissed = true;
      hideOptions();
    }
    suggestions.addEventListener("pointerdown", event => event.preventDefault());
    suggestions.addEventListener("click", event => {
      const option = event.target.closest("[data-option]");
      if (option) chooseOption(Number(option.dataset.option));
    });
    globalInput.addEventListener("focus", () => { dismissed = false; refreshSearchSuggestions(); });
    globalInput.addEventListener("click", () => {
      if (suggestions.hidden) { dismissed = false; refreshSearchSuggestions(); }
    });
    globalInput.addEventListener("blur", hideOptions);
    globalInput.addEventListener("keydown", event => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        if (!suggestions.hidden) event.preventDefault();
        dismissed = true;
        hideOptions();
      } else if (["ArrowDown", "ArrowUp"].includes(event.key)) {
        if (suggestions.hidden) { dismissed = false; refreshSearchSuggestions(); }
        if (suggestions.hidden) return;
        event.preventDefault();
        active = event.key === "ArrowDown" ? (active + 1) % options.length : (active <= 0 ? options.length - 1 : active - 1);
        Array.from(suggestions.children).forEach((el, i) => el.setAttribute("aria-selected", String(i === active)));
        const option = suggestions.children[active];
        globalInput.setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({block: "nearest"});
      } else if (event.key === "Enter" && !suggestions.hidden && active >= 0) {
        event.preventDefault();
        chooseOption(active);
      }
    });
    globalInput.addEventListener("input", () => {
      dismissed = false;
      hideOptions();
      window.clearTimeout(globalSearchTimer);
      searchState.query = globalInput.value;
      resetSearchFilters({keepBatch:true});
      updateSourceOutlineState();
      searchLoadToken += 1;
      globalSearchTimer = window.setTimeout(async () => {
        const query = searchState.query;
        await applyQueryVehicleKind();
        if (query !== searchState.query) return;
        loadSearchIndex(currentSearchDirectories());
      }, 180);
    });

    app.querySelectorAll("[data-search-field]").forEach((select) => {
      select.addEventListener("change", () => {
        if (select.dataset.searchField === "make") {
          searchState.selectedMake = select.value;
          searchState.selectedModel = "";
          searchState.selectedYear = "";
          searchState.selectedConstruct = "";
          searchState.selectedCab = "";
          searchState.selectedBed = "";
        } else if (select.dataset.searchField === "model") {
          searchState.selectedModel = select.value;
          searchState.selectedYear = "";
          searchState.selectedConstruct = "";
          searchState.selectedCab = "";
          searchState.selectedBed = "";
        } else if (select.dataset.searchField === "year") {
          searchState.selectedYear = select.value;
          searchState.selectedConstruct = "";
          searchState.selectedCab = "";
          searchState.selectedBed = "";
        } else if (select.dataset.searchField === "construct") {
          searchState.selectedConstruct = select.value;
          searchState.selectedCab = "";
          searchState.selectedBed = "";
        } else if (select.dataset.searchField === "cab") {
          searchState.selectedCab = select.value;
          searchState.selectedBed = "";
        } else if (select.dataset.searchField === "bed") {
          searchState.selectedBed = select.value;
        }
        searchState.resultPage = 1;
        updateSearchControls();
        updateSearchResults();
      });
    });

    app.querySelectorAll("[data-result-limit]").forEach((control) => {
      control.addEventListener("change", () => {
        searchState.resultLimit = Math.min(maxResultPageSize, Math.max(1, Number(control.value) || 50));
        searchState.resultPage = 1;
        searchState.resetResultScroll = true;
        updateSearchResults();
      });
    });

    app.querySelectorAll("[data-size-field-toggle]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        ensureSizeFieldState();
        if (checkbox.checked) {
          searchState.visibleColumns.add(checkbox.value);
        } else {
          searchState.visibleColumns.delete(checkbox.value);
        }
        searchState.resultPage = 1;
        updateSearchResults();
      });
    });

    app.querySelectorAll("[data-size-unit]").forEach((button) => {
      button.addEventListener("click", () => {
        const nextUnit = button.dataset.sizeUnit || "cm";
        if (nextUnit === searchState.dimensionUnit) return;
        searchState.dimensionUnit = nextUnit;
        Object.keys(searchState.columnFilters).forEach((key) => {
          if (isRangeFilterColumn(key)) delete searchState.columnFilters[key];
        });
        if (isDimensionColumn(searchState.sortField) || isLengthMarginColumn(searchState.sortField)) {
          searchState.sortField = "";
          searchState.sortDirection = "asc";
        }
        searchState.openFilter = "";
        searchState.resultPage = 1;
        ensureSizeFieldState();
        render();
      });
    });

    app.querySelectorAll("[data-result-view]").forEach((button) => {
      button.addEventListener("click", () => {
        const nextView = button.dataset.resultView;
        if (nextView === searchState.resultView) return;
        searchState.resultView = nextView;
        app.querySelectorAll("[data-result-view]").forEach((item) => {
          const active = item.dataset.resultView === nextView;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", active ? "true" : "false");
        });
        updateSearchResults();
      });
    });

    app.querySelectorAll("[data-size-font]").forEach((button) => {
      button.addEventListener("click", () => {
        searchState.tableFontSize = button.dataset.sizeFont || "md";
        render();
      });
    });

    app.querySelectorAll("[data-size-move-field]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        moveSizeField(button.dataset.sizeMoveField, Number(button.dataset.moveDirection));
        render();
      });
    });

    const sizeSortSelect = app.querySelector("[data-size-sort-field]");
    if (sizeSortSelect) {
      sizeSortSelect.addEventListener("change", () => {
        searchState.sortField = sizeSortSelect.value;
        searchState.resultPage = 1;
        updateSearchResults();
      });
    }

    const sizeSortDirection = app.querySelector("[data-size-sort-direction]");
    if (sizeSortDirection) {
      sizeSortDirection.addEventListener("click", () => {
        searchState.sortDirection = searchState.sortDirection === "asc" ? "desc" : "asc";
        sizeSortDirection.textContent = searchState.sortDirection === "asc" ? "↑" : "↓";
        searchState.resultPage = 1;
        updateSearchResults();
      });
    }

    const resetButton = app.querySelector(".search-reset");
    resetButton.addEventListener("click", () => {
      window.clearTimeout(globalSearchTimer);
      searchState.query = "";
      if (searchState.vehicleKind === "all") searchState.vehicleKind = "nonpick";
      lastAutoKind = "";
      resetSearchFilters({ resetSource: true });
      updateSourceOutlineState();
      const globalInput = app.querySelector(".global-search-input");
      if (globalInput) {
        globalInput.value = "";
      }
      loadSearchIndex(currentSearchDirectories());
      updateSearchControls();
      updateSearchResults();
    });

    app.querySelectorAll(".page-frame").forEach((frame) => {
      frame.addEventListener("load", () => {
        measureFrame(frame);
        resizeFrames();
        if (searchState.status === "error") {
          scheduleFrameSearchIndex();
        }
      });
    });
  }

  function resetSearchFilters({ resetSource = false, keepBatch = false } = {}) {
    if (!keepBatch && batchScope) {
      batchScope = null;
      app.querySelector("[data-clear-batch]")?.remove();
    }
    searchState.research = "";
    searchState.scopeKey = "";
    if (resetSource) {
      searchState.selectedSource = defaultSourceFilter();
    }
    searchState.selectedMake = "";
    searchState.selectedSize = "";
    searchState.requiresMakeSelection = false;
    searchState.selectedModel = "";
    searchState.selectedYear = "";
    searchState.selectedConstruct = "";
    searchState.selectedCab = "";
    searchState.selectedBed = "";
    searchState.columnFilters = {};
    searchState.openFilter = "";
    searchState.sortField = "";
    searchState.sortDirection = "asc";
    searchState.resultPage = 1;
  }

  function currentSearchDirectories() {
    return directories;
  }

  async function loadSearchIndex(scopeDirectories) {
    // 配置了 match_sources 时数据来自清单，不依赖 size chart 目录（压缩代号页 directories 为空）
    if (!scopeDirectories.length && !viewConfig.match_sources?.length) {
      return;
    }

    const token = ++searchLoadToken;
    const usesConfiguredSources = Boolean(viewConfig.match_sources?.length);
    const scopeKey = usesConfiguredSources
      ? `configured:${searchState.tableMode}:${searchState.selectedSource}:${searchState.vehicleKind}:${searchState.selectedMake || "all-makes"}`
      : scopeDirectories.map((directory) => directory.name).join("|");
    if (searchState.scopeKey === scopeKey && (searchState.status === "ready" || searchState.status === "loading")) {
      updateSearchControls();
      updateSearchResults();
      return;
    }
    searchState.scopeKey = scopeKey;
    searchState.records = [];
    searchState.columns = [];
    searchState.status = "loading";
    searchState.message = searchState.selectedMake ? `Loading ${searchState.selectedMake} records...` : "正在加载全部 MAKE...";
    updateLazyMakeControl();
    updateSearchControls();
    updateSearchResults();

    try {
      const indexes = usesConfiguredSources
        ? await loadConfiguredMatchIndexes(searchState.selectedSource, searchState.selectedMake)
        : await Promise.all(scopeDirectories.map(loadDirectoryIndex));

      if (token !== searchLoadToken) {
        return;
      }

      const records = [];
      const columns = [];
      indexes.forEach((index) => {
        records.push(...index.records);
        index.columns.forEach((column) => {
          if (column && !columns.includes(column)) {
            columns.push(column);
          }
        });
      });
      setSearchIndex(scopeKey, records, columns);
    } catch (error) {
      if (token !== searchLoadToken) {
        return;
      }
      searchState.status = "error";
      searchState.message = scopeDirectories.length === 1
        ? "Waiting for page previews to finish loading..."
        : "Unable to load all folders for global search.";
      updateLazyMakeControl();
      updateSearchControls();
      updateSearchResults();
      if (scopeDirectories.length === 1) {
        scheduleFrameSearchIndex();
      }
    }
  }

  async function loadDirectoryIndex(directory) {
    if (directoryIndexes.has(directory.name)) {
      return directoryIndexes.get(directory.name);
    }

    const pages = await Promise.all(directory.files.map(async (file) => {
      const response = await fetch(pagePath(directory, file));
      if (!response.ok) {
        throw new Error(`Cannot load ${directory.name}/${file}`);
      }
      return { file, html: await response.text() };
    }));

    const parser = new DOMParser();
    const records = [];
    const columns = [];
    pages.forEach((page) => {
      const doc = parser.parseFromString(page.html, "text/html");
      records.push(...extractRecords(doc, page.file, directory, columns));
    });
    await enrichRecordsFromSource(directory, records);

    const index = { records, columns };
    directoryIndexes.set(directory.name, index);
    return index;
  }

  function scheduleFrameSearchIndex() {
    window.clearTimeout(frameSearchTimer);
    frameSearchTimer = window.setTimeout(() => {
      const fallbackDirectory = chartDirectories()[0] || directories[0];
      if (!fallbackDirectory || searchState.scopeKey !== fallbackDirectory.name) {
        return;
      }
      const records = [];
      const columns = [];
      app.querySelectorAll(".page-frame").forEach((frame) => {
        try {
          const file = frame.getAttribute("src").split("/").pop();
          if (frame.contentDocument) {
            records.push(...extractRecords(frame.contentDocument, file, fallbackDirectory, columns));
          }
        } catch (error) {
          // Some browsers block file previews from being inspected.
        }
      });
      if (records.length) {
        setSearchIndex(fallbackDirectory.name, records, columns);
      } else {
        searchState.status = "error";
        searchState.message = "Unable to read the preview pages in this browser.";
        updateSearchControls();
        updateSearchResults();
      }
    }, 120);
  }

  function setSearchIndex(scopeKey, records, columns, emptyMessage) {
    searchState.scopeKey = scopeKey;
    searchState.records = records;
    searchState.columns = columns;
    searchState.status = "ready";
    searchState.message = records.length
      ? `已按需索引 ${formatCount(records.length)} 条记录。`
      : (emptyMessage || "未读取到表格记录。");
    ensureSizeFieldState();
    if (pageMode !== "charts") {
      updateLazyMakeControl();
      updateSearchControls();
      updateSearchResults();
      return;
    }
    updateSearchControls();
    updateSearchResults();
  }

  async function enrichRecordsFromSource(directory, records) {
    try {
      const metadata = await loadDirectoryMetadata(directory);
      if (!metadata.inputPath) {
        return;
      }

      const tsvRows = await loadTsvRows(metadata.inputPath);
      let matchingRows = tsvRows.filter((row) => !metadata.storeValue || cleanField(row["店铺"]) === metadata.storeValue);
      if (!matchingRows.length && metadata.storeValue) {
        matchingRows = tsvRows;
      }

      if (metadata.profile !== "pickup") {
        const lookup = new Map();
        matchingRows.forEach((row) => {
          const key = nonPickupKey({
            make: row.MAKE,
            model: row["SHORT-MODEL"] || row.MODEL,
            year: row.YEAR,
            type: row.TYPE || row["LONG-TYPE"] || row.CONST,
            size: row.SIZE
          });
          if (!lookup.has(key)) {
            lookup.set(key, []);
          }
          lookup.get(key).push(row);
        });

        records.forEach((record) => {
          const row = (lookup.get(nonPickupKey({
            make: record.make,
            model: record.model,
            year: record.values.YEAR,
            type: record.values.TYPE,
            size: record.values.SIZE
          })) || []).shift() || matchingRows.find((candidate) => (
            sameText(candidate.MAKE, record.make)
              && sameText(candidate["SHORT-MODEL"] || candidate.MODEL, record.model)
              && cleanField(candidate.YEAR) === cleanField(record.values.YEAR)
              && cleanField(candidate.SIZE) === cleanField(record.values.SIZE)
          ));

          if (row) {
            record.construct = cleanField(row.CONST || row.CONSTRUCT);
            record.searchText = `${record.searchText} ${Object.values(row).join(" ")}`;
          }
        });
        return;
      }

      const lookup = new Map();
      matchingRows.forEach((row) => {
        const key = pickupKey({
          title: row.TITLE,
          year: row.YEAR,
          cab: row["SHORT-CAB"] || row.CAB,
          bed: row.BED,
          size: row.SIZE
        });
        if (!lookup.has(key)) {
          lookup.set(key, []);
        }
        lookup.get(key).push(row);
      });

      records.forEach((record) => {
        const row = (lookup.get(pickupKey({
          title: record.title,
          year: record.values.YEAR,
          cab: record.values.CAB,
          bed: record.values.BED,
          size: record.values.SIZE
        })) || []).shift() || matchingRows.find((candidate) => (
          sameText(candidate.TITLE, record.title)
            && cleanField(candidate.YEAR) === cleanField(record.values.YEAR)
            && cleanField(candidate.SIZE) === cleanField(record.values.SIZE)
        )) || matchingRows.find((candidate) => (
          sameText(candidate.TITLE, record.title) && cleanField(candidate.YEAR) === cleanField(record.values.YEAR)
        ));

        if (!row) {
          record.searchText = `${record.title} ${record.description}`;
          return;
        }

        record.make = cleanField(row.MAKE);
        record.model = cleanField(row.MODEL || row["SHORT-MODEL"]);
        record.construct = cleanField(row.CONST || row.CONSTRUCT);
        record.cab = cleanField(row.CAB);
        record.bed = cleanField(row.BED);
        record.type = cleanField(row.TYPE || row["LONG-TYPE"] || row.VERSION || row.CONST);
        record.searchText = Object.values(row).join(" ");
      });
    } catch (error) {
      records.forEach((record) => {
        record.searchText = `${record.title} ${record.description}`;
      });
    }
  }

  async function loadDirectoryMetadata(directory) {
    if (directoryMetadata.has(directory.name)) {
      return directoryMetadata.get(directory.name);
    }

    const metadata = { profile: "", inputPath: "", storeValue: "" };
    try {
      const response = await fetch(`${config.basePath}${directory.name}/output_generation.log`);
      if (response.ok) {
        const log = await response.text();
        metadata.profile = (log.match(/Profile:\s*([^\r\n]+)/) || [])[1]?.trim() || "";
        metadata.inputPath = ((log.match(/-\s*(data[^\r\n]+)/) || [])[1] || "").trim().replace(/\\/g, "/");
        metadata.storeValue = (log.match(/Store value:\s*([^\r\n]+)/) || [])[1]?.trim() || "";
      }
    } catch (error) {
      // The generated HTML is still searchable without source metadata.
    }
    const tags = sourceTags(directory.name);
    if (!metadata.profile && tags.includes("pick")) {
      metadata.profile = "pickup";
    }
    if (!metadata.inputPath && tags.includes("pick")) {
      metadata.inputPath = "data/input/0630/pick.tsv";
    }
    if (!metadata.storeValue && tags.includes("pick")) {
      metadata.storeValue = directory.name.split(/[\\/]/)[0].replace(/^pick-/, "");
    }
    directoryMetadata.set(directory.name, metadata);
    return metadata;
  }

  async function loadTsvRows(path) {
    if (tsvIndexes.has(path)) {
      return tsvIndexes.get(path);
    }

    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Cannot load ${path}`);
    }
    const rows = parseTsv(await response.text());
    tsvIndexes.set(path, rows);
    return rows;
  }

  function updateSearchControls() {
    const makeSelect = app.querySelector('[data-search-field="make"]');
    const modelSelect = app.querySelector('[data-search-field="model"]');
    const yearSelect = app.querySelector('[data-search-field="year"]');
    const constructSelect = app.querySelector('[data-search-field="construct"]');
    const cabSelect = app.querySelector('[data-search-field="cab"]');
    const bedSelect = app.querySelector('[data-search-field="bed"]');
    if (!makeSelect || !modelSelect || !yearSelect || !constructSelect || !cabSelect || !bedSelect) {
      return;
    }

    const ready = searchState.status === "ready";
    const makeRecords = queryFilteredRecords();
    const sourceRecords = makeRecords.filter((record) => !searchState.selectedSource || sourceFilterValue(record) === searchState.selectedSource);
    const modelRecords = sourceRecords.filter((record) => !searchState.selectedMake || sameText(record.make, searchState.selectedMake));
    const yearRecords = modelRecords.filter((record) => !searchState.selectedModel || record.model === searchState.selectedModel);
    const constructRecords = yearRecords.filter((record) => !searchState.selectedYear || record.years.includes(Number(searchState.selectedYear)));
    const cabRecords = constructRecords.filter((record) => !searchState.selectedConstruct || filterAtoms(record, "construct").includes(searchState.selectedConstruct));
    const bedRecords = cabRecords.filter((record) => !searchState.selectedCab || filterAtoms(record, "cab").includes(searchState.selectedCab));

    fillSelect(makeSelect, "All makes", unique(sourceRecords.map((record) => record.make)), searchState.selectedMake);
    fillSelect(modelSelect, "All models", unique(modelRecords.map((record) => record.model)), searchState.selectedModel);
    fillSelect(yearSelect, "All years", uniqueYears(yearRecords), searchState.selectedYear);
    fillSelect(constructSelect, filterConfig("construct").empty_label, unique(constructRecords.flatMap((record) => filterAtoms(record, "construct"))), searchState.selectedConstruct);
    fillSelect(cabSelect, filterConfig("cab").empty_label, unique(cabRecords.flatMap((record) => filterAtoms(record, "cab"))), searchState.selectedCab);
    fillSelect(bedSelect, filterConfig("bed").empty_label, unique(bedRecords.flatMap((record) => filterAtoms(record, "bed"))), searchState.selectedBed);

    makeSelect.disabled = !ready;
    modelSelect.disabled = !ready || !modelRecords.length;
    yearSelect.disabled = !ready || !yearRecords.length;
    constructSelect.disabled = !ready || !constructRecords.length;
    cabSelect.disabled = !ready || !cabRecords.length;
    bedSelect.disabled = !ready || !bedRecords.length;
  }

  function updateSearchResults() {
    const exporter = app.querySelector("[data-size-match-csv]");
    if (exporter) exporter.title = batchScope ? "导出当前批量筛选结果" : searchState.research ? "导出当前研究筛选的全部匹配记录" : "导出当前店铺和视图的完整表格";
    const launcher = app.querySelector("[data-mobile-filters]");
    if (launcher) launcher.textContent = `筛选与设置 · ${Object.values(searchState.columnFilters).filter(hasColumnFilterValue).length + [searchState.selectedMake, searchState.selectedSize, searchState.research].filter(Boolean).length}`;
    const summary = app.querySelector(".search-summary");
    const results = app.querySelector(".search-results");
    if (!summary || !results) {
      return;
    }

    // 加载状态与视图标在结果摘要上（idle/loading/ready/error），供验收脚本等待（tests/acceptance/size_match_browser.cjs）
    summary.dataset.status = searchState.status;
    refreshSearchSuggestions();
    summary.dataset.viewMode = searchState.tableMode;
    syncEvolutionSelectionScope();
    if (searchState.status === "loading" || searchState.status === "error") {
      summary.textContent = searchState.message;
      results.innerHTML = "";
      updateModelPicker([]);
      updateEvolutionToolbar([]);
      return;
    }

    const queryRecords = queryFilteredRecords();
    if (!queryRecords.length && searchState.resultView !== "scatter") {
      summary.textContent = batchScope ? "批量筛选结果：0 条记录。" : searchState.query.trim() ? `${vehicleCodeHint()}未找到匹配记录。` : searchState.message;
      results.innerHTML = "";
      updateModelPicker([]);
      updateEvolutionToolbar([]);
      return;
    }

    const matches = sortSizeRows(getSearchMatches(queryRecords));
    updateModelPicker(matches);
    const limit = pageSizeFor(matches.length);
    const maxPage = Math.max(1, Math.ceil(matches.length / limit));
    searchState.resultPage = Math.min(maxPage, Math.max(1, searchState.resultPage || 1));
    const start = (searchState.resultPage - 1) * limit;
    const visibleMatches = matches.slice(start, start + limit);
    evolutionPageRecords = new Map(visibleMatches.filter((record) => record.recordKey).map((record) => [record.recordKey, record]));
    const summaryText = vehicleCodeHint() + ignoredTokenHint() + (matches.length > visibleMatches.length
      ? `匹配结果：${formatCount(matches.length)} 条记录，当前第 ${formatCount(searchState.resultPage)} / ${formatCount(maxPage)} 页。`
      : `匹配结果：${formatCount(matches.length)} 条记录。`);
    renderSearchSummary(summary, summaryText, matches);
    updateActiveFilterChips();
    bindActiveFilterChips();
    // 重绘前记下表格与筛选弹层的滚动位置：打开/修改筛选、排序时表格不跳回左上角；翻页时回到顶部
    const previousWrap = results.querySelector(".size-results-wrap");
    const previousScroll = previousWrap ? [previousWrap.scrollLeft, searchState.resetResultScroll ? 0 : previousWrap.scrollTop] : null;
    const optionScroll = results.querySelector(".header-option-scroll")?.scrollTop || 0;
    searchState.resetResultScroll = false;
    detailRecords = [];
    if (searchState.resultView === "scatter") {
      renderSelectionScatter(results);
      updateEvolutionToolbar(matches);
      return;
    }
    results.innerHTML = renderResultsTable(visibleMatches, matches.length, maxPage);
    const wrap = results.querySelector(".size-results-wrap");
    if (wrap && previousScroll) [wrap.scrollLeft, wrap.scrollTop] = previousScroll;
    if (wrap && dashboardReturnScroll && matches.length) {
      [wrap.scrollLeft, wrap.scrollTop] = dashboardReturnScroll;
      dashboardReturnScroll = null;
    }
    const optionList = results.querySelector(".header-option-scroll");
    if (optionList) optionList.scrollTop = optionScroll;
    bindResultColumnResizers();
    bindSizeLinkedRows();
    bindSizeHeaderFilterPopovers();
    bindSizeTableFilters();
    bindSizeReferenceHovers();
    window.SizeViewerRules.bindFitment?.(results, button => {
      const row = button.closest("[data-vehicle-detail]");
      if (row) openVehicleDetail(detailRecords[Number(row.dataset.vehicleDetail)], button, "fitment");
    });
    bindShapeHovers();
    app.querySelectorAll(".identity-label,.source-toggle-make").forEach(label => {
      const show = () => {
        if (label.scrollWidth <= label.clientWidth) return;
        const floating = ensureSizeReferenceFloating();
        floating.textContent = label.textContent;
        floating.classList.add("is-open");
        positionSizeReferenceFloating(floating,label.getBoundingClientRect());
      };
      label.addEventListener("mouseenter", show);
      label.addEventListener("mouseleave", () => ensureSizeReferenceFloating().classList.remove("is-open"));
    });
    app.querySelectorAll("[data-photo]").forEach(button => {
      const floating = ensureSizeReferenceFloating();
      const show = () => {
        const image = new Image();
        image.alt = "车型图片";
        image.src = "/ru-delivery/thumb/" + encodeURIComponent(button.dataset.photo);
        floating.replaceChildren(image);
        floating.classList.add("is-open");
        positionSizeReferenceFloating(floating, button.getBoundingClientRect());
      };
      button.onmouseenter = button.onfocus = show;
      button.onclick = event => { event.stopPropagation(); show(); };
      button.onmouseleave = button.onblur = () => floating.classList.remove("is-open");
    });
    bindSourceToggles();
    updateEvolutionToolbar(matches);
    bindEvolutionResultControls();
  }

  const researchPresets = {
    "": "全部记录", classic: "经典车 · 含 1990 年前", modern: "现代车 · 含 1990 年起",
    demand: "主力市场 · 销量和潜力均居前 25%", gap: "开发机会 · 高潜力且暂无尺码"
  };

  function upperQuartile(records, key) {
    const values = records.map(record => salesTotalNumber(resultColumnValue(record, key)))
      .filter(value => value > 0).sort((a, b) => a - b);
    return values.length ? values[Math.ceil(values.length * 0.75) - 1] : Infinity;
  }

  function researchMatches(records) {
    const preset = searchState.research;
    if (!preset) return records;
    if (preset === "classic" || preset === "modern") {
      return records.filter(record => record.years?.some(year => preset === "classic" ? year < 1990 : year >= 1990));
    }
    const potential = upperQuartile(records, "市场潜力");
    const sales = preset === "demand" ? upperQuartile(records, "销量合计") : null;
    return records.filter(record => {
      if (salesTotalNumber(resultColumnValue(record,"市场潜力")) < potential) return false;
      if (preset === "demand") return salesTotalNumber(resultColumnValue(record,"销量合计")) >= sales;
      const size = cleanField(resultColumnValue(record,"SIZE") || record.size);
      return !size || size.toUpperCase() === "NULL" || size.includes("无可用尺码");
    });
  }

  function getSearchMatches(queryRecords = queryFilteredRecords()) {
    return researchMatches(queryRecords.filter((record) => {
      if (searchState.selectedMake && !sameText(record.make, searchState.selectedMake)) {
        return false;
      }
      if (searchState.selectedSource && sourceFilterValue(record) !== searchState.selectedSource) {
        return false;
      }
      if (searchState.selectedSize && !sameText(resultColumnValue(record, "SIZE") || record.size, searchState.selectedSize)) return false;
      if (searchState.selectedModel && record.model !== searchState.selectedModel) {
        return false;
      }
      if (searchState.selectedYear && !record.years.includes(Number(searchState.selectedYear))) {
        return false;
      }
      if (searchState.selectedConstruct && !filterAtoms(record, "construct").includes(searchState.selectedConstruct)) {
        return false;
      }
      if (searchState.selectedCab && !filterAtoms(record, "cab").includes(searchState.selectedCab)) {
        return false;
      }
      if (searchState.selectedBed && !filterAtoms(record, "bed").includes(searchState.selectedBed)) {
        return false;
      }
      for (const [key, value] of Object.entries(searchState.columnFilters)) {
        if (!value) continue;
        if (Array.isArray(value)) {
          if (!value.length) continue;
          const recordValues = sizeColumnFilterValues(record, key);
          if (!value.some((item) => recordValues.includes(item))) return false;
        } else if (typeof value === "object") {
          const numeric = Number(sizeColumnFilterValue(record, key));
          if (!Number.isFinite(numeric)) return false;
          if (value.min && numeric < Number(value.min)) return false;
          if (value.max && numeric > Number(value.max)) return false;
        } else if (!sizeColumnFilterValues(record, key).includes(value)) return false;
      }
      return true;
    }));
  }

  function configuredMatchPath() {
    return viewConfig.excel_source?.match_data_path || defaultViewConfig.excel_source.match_data_path;
  }

  async function loadConfiguredMatchManifest() {
    return loadMatchManifest(configuredMatchPath());
  }

  async function exportStoreCsv(event) {
    const button = event.currentTarget;
    const sourceName = searchState.selectedSource;
    const mode = searchState.tableMode;
    button.disabled = true;
    try {
      if (searchState.research || batchScope) {
        const rows = sortSizeRows(getSearchMatches());
        const columns = ["MAKE", ...resultColumns(rows)];
        const quote = value => '"' + String(value ?? "").replaceAll('"','""') + '"';
        const csv = [columns, ...rows.map(row => columns.map(key => {
          const value = tableColumnValue(row,key);
          return isDimensionColumn(key) && value ? dimensionDisplay(key,value) : value;
        }))];
        const url = URL.createObjectURL(new Blob(["\ufeff", csv.map(row => row.map(quote).join(",")).join("\r\n")], {type:"text/csv;charset=utf-8"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${sourceName}-${batchScope ? "批量筛选结果" : researchPresets[searchState.research]}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const { path, payload } = await loadConfiguredMatchManifest();
      const source = payload.sources.find(({ name }) => name === sourceName);
      const file = source?.csv_exports?.[mode];
      if (!file) throw new Error("CSV export is unavailable");
      const link = document.createElement("a");
      link.href = resolveManifestDataPath(path, file);
      link.download = `${source.name}-尺码配对-${tableModeLabel(mode)}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      showCopyFeedback(button, "无法导出当前店铺的 CSV，请重试。", false);
    } finally {
      button.disabled = false;
    }
  }

  async function loadMatchManifest(path) {
    if (!configuredMatchManifestPromises.has(path)) {
      configuredMatchManifestPromises.set(path, fetch(path, { cache: "no-cache" }).then(async (response) => {
        if (!response.ok) {
          throw new Error(`Cannot load ${path}`);
        }
        const payload = await response.json();
        matchDataOrigins.set(path, payload.origin || null);
        if (payload.shape_labels) shapeLabels = { ...shapeLabels, ...payload.shape_labels };
        if (payload.shape_reviews) shapeReviews = payload.shape_reviews;
        return { path, payload };
      }).catch((error) => {
        configuredMatchManifestPromises.delete(path);
        throw error;
      }));
    }
    return configuredMatchManifestPromises.get(path);
  }

  function updateLazyMakeControl() {
    const preset = app.querySelector("[data-research]");
    if (preset) {
      preset.value = searchState.research;
      preset.disabled = searchState.status !== "ready";
    }
    app.querySelectorAll("[data-vehicle-kind], [data-lazy-source]").forEach((control) => {
      control.disabled = searchState.status === "loading";
      if (control.dataset.vehicleKind) {
        const active = searchState.vehicleKind === "all" || searchState.vehicleKind === control.dataset.vehicleKind;
        control.classList.toggle("is-active", active);
        control.setAttribute("aria-pressed", String(active));
      }
    });

  }

  function updateSourceOutlineState() {
    app.querySelectorAll("[data-sidebar-source]").forEach((button) => {
      const active = button.dataset.sidebarSource === sourceGroup(searchState.selectedSource);
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function resolveManifestDataPath(manifestPath, recordsPath) {
    return new URL(recordsPath, new URL(manifestPath, document.baseURI)).href;
  }

  async function fetchJsonWithRetry(url, attempts = 3, options) {
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const response = await fetch(url, options);
        if (!response.ok) {
          throw new Error(`Cannot load ${url}`);
        }
        return await response.json();
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => window.setTimeout(resolve, 200 * (attempt + 1)));
      }
    }
    throw lastError;
  }

  async function loadConfiguredMatchSource(manifestPath, payload, source, configured, makeGroup, bundledShard) {
    const shard = makeGroup || source;
    const cacheKey = `${manifestPath}|${source.name}|${shard.records_path || "inline"}`;
    if (!configuredMatchIndexPromises.has(cacheKey)) {
      const promise = (async () => {
        let sourcePayload = bundledShard || shard;
        if (!bundledShard && shard.records_path) {
          const recordsPath = resolveManifestDataPath(manifestPath, shard.records_path);
          sourcePayload = await fetchJsonWithRetry(recordsPath);
        }

        const sourceName = sourcePayload.name || source.name;
        if (sourceName !== source.name) {
          throw new Error(`Configured source mismatch: expected ${source.name}, received ${sourceName}`);
        }
        if (makeGroup && cleanField(sourcePayload.make) !== cleanField(makeGroup.make)) {
          throw new Error(`Configured make mismatch: expected ${makeGroup.make}, received ${sourcePayload.make}`);
        }
        // 一份分片两种视图：full = A0 全量行，compressed = A1 压缩记录（来源行按 refs 从全量行还原）
        const views = expandMatchShard({ ...sourcePayload, name: sourceName, records: sourcePayload.records || source.records || [] });
        const label = `${source.name}${makeGroup ? ` / ${makeGroup.make}` : ""}`;
        if (shard.record_count !== undefined && Number(shard.record_count) !== views.full.records.length) {
          throw new Error(`Record count mismatch for ${label}`);
        }
        if (views.compressed && shard.compressed_count !== undefined && Number(shard.compressed_count) !== views.compressed.records.length) {
          throw new Error(`Compressed record count mismatch for ${label}`);
        }
        const prepare = (view, fallbackColumns) => {
          const columns = csvList(configured.columns).length ? csvList(configured.columns) : (view.columns.length ? view.columns : fallbackColumns);
          const records = view.records.map((record) => ({
            ...record,
            title: record.title || [record.make, record.model].filter(Boolean).join(" "),
            description: record.description || "",
            directory: source.name,
            source: source.label || configured.label || source.name,
            sourceTags: [String(source.name || "").toLowerCase()],
            file: record.file || ""
          }));
          // 可视化与跨页选择用的稳定身份：在完整分片（source + kind + MAKE）上分配，不依赖分页行号
          if (evolutionData) evolutionData.assignRecordKeys(records, source.name);
          return { records, columns };
        };
        const full = prepare(views.full, source.columns || payload.columns || []);
        const compressed = views.compressed ? prepare(views.compressed, source.compressed_columns || []) : null;
        indexModelMetrics(full.records, compressed?.records || []);
        return { full, compressed };
      })().catch((error) => {
        configuredMatchIndexPromises.delete(cacheKey);
        throw error;
      });
      configuredMatchIndexPromises.set(cacheKey, promise);
    }
    return configuredMatchIndexPromises.get(cacheKey);
  }

  async function loadMatchGroups(path, payload, source, configured, groups, bundle) {
    const loadShards = () => Promise.all(groups.map(group =>
      loadConfiguredMatchSource(path, payload, source, configured, group)));
    if (!bundle || typeof DecompressionStream !== "function") return loadShards();
    const url = resolveManifestDataPath(path, bundle);
    if (!matchBundlePromises.has(url)) {
      const pending = (async () => {
        const response = await fetch(url, { cache: "force-cache" });
        if (!response.ok) throw new Error("Cannot load " + url);
        const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
        const shards = await new Response(stream).json();
        if (shards.length !== groups.length) throw new Error("Incomplete match bundle");
        return Promise.all(groups.map((group, i) =>
          loadConfiguredMatchSource(path, payload, source, configured, group, shards[i])));
      })().catch(() => {
        matchBundlePromises.delete(url);
        return loadShards();
      });
      matchBundlePromises.set(url, pending);
    }
    return matchBundlePromises.get(url);
  }

  async function loadConfiguredMatchIndexes(selectedSource, selectedMake) {
    const { path, payload } = await loadConfiguredMatchManifest();
    const configuredSources = viewConfig.match_sources || [];
    const configuredNames = configuredSources.map((source) => source.name);
    const sources = (payload.sources || []).filter((source) => (
      (!configuredNames.length || configuredNames.includes(source.name))
      && (!selectedSource || source.name === selectedSource)
    ));

    const usesMakeGroups = sources.length > 0 && sources.every((source) => Array.isArray(source.make_groups));
    if (usesMakeGroups) {
      const kinds = searchState.vehicleKind === "all" ? ["nonpick", "pick"] : [searchState.vehicleKind];
      const kindGroups = (source) => source.make_groups.filter((group) => !group.kind || kinds.includes(group.kind));
      searchState.availableMakes = uniqueInOrder(
        sources.flatMap((source) => kindGroups(source).map((group) => cleanField(group.make)).filter(Boolean))
      ).sort((left, right) => left.localeCompare(right));
      const resolvedMake = cleanField(selectedMake);
      searchState.selectedMake = resolvedMake;
      searchState.requiresMakeSelection = false;

      const indexes = await Promise.all(sources.flatMap(source => kinds.map((kind, index) => {
        const configured = configuredSources.find(item => item.name === source.name) || {};
        const groups = kindGroups(source).filter(group => (group.kind === kind || (!group.kind && !index)) && (!resolvedMake || cleanField(group.make) === resolvedMake));
        const bundle = !resolvedMake && source.kind_bundles?.[kind];
        return loadMatchGroups(path, payload, source, configured, groups, bundle);
      })));
      return indexes.flat().map(currentView);
    }

    searchState.requiresMakeSelection = false;
    return Promise.all(sources.map((source) => {
      const configured = configuredSources.find((item) => item.name === source.name) || {};
      return loadConfiguredMatchSource(path, payload, source, configured).then(currentView);
    }));
  }

  // 当前视图的记录与列：压缩表视图要求分片带压缩记录（旧格式数据只有全量行）
  function currentView(index) {
    if (searchState.tableMode === "compressed" && tableModes().length) {
      if (!index.compressed) throw new Error("数据清单没有压缩表视图");
      return index.compressed;
    }
    return index.full;
  }

  function recordsInSearchKind() {
    return searchState.vehicleKind === "all" ? searchState.records : searchState.records.filter(record => recordKind(record) === searchState.vehicleKind);
  }

  function searchRecords(records, query) {
    return runGlobalSearch(records, query, recordMatchesToken, makeAliases, modelGroups);
  }

  function queryFilteredRecords() {
    let records = recordsInSearchKind();
    if (batchScope) records = records.flatMap(record => {
      const years = batchScope.members.get(record.values["DIMENSION-ID"]);
      if (!years) return [];
      const matched = record.years.filter(year => years.has(year));
      if (matched.length === record.years.length) return [record];
      const year = matched.join(";");
      return matched.length ? [{...record,years:matched,year,values:{...record.values,YEAR:year}}] : [];
    });
    const result = searchRecords(records, searchState.query);
    ignoredSearchTokens = result.ignored;
    return result.records;
  }

  function ignoredTokenHint() {
    return ignoredSearchTokens.length ? `未匹配的词已忽略：${ignoredSearchTokens.join("、")}；` : "";
  }

  // 非皮卡没有驾驶室/货箱，表格与表格设置都不显示 CAB、BED
  const pickupFitFields = ["车形", "前宽系数", "匹配车长-MM", "插片指数"];

  function hiddenForVehicleKind(column) {
    return (searchState.vehicleKind === "pick" && sameColumn(column, "TYPE")) || pickupFitFields.includes(column) || (searchState.vehicleKind === "nonpick" && ["CAB", "BED", "BED-TYPE"].some(key => sameColumn(column, key)));
  }

  function renderResultsTable(records, totalCount, maxPage) {
    if (!records.length) {
      return '<div class="empty-results">No rows match the current selection.</div>';
    }

    renderedResultRecords = records;
    const columns = resultColumns(records);
    const tableColumns = [
      { key: "MAKE", label: "MAKE" },
      ...columns.map((column) => ({
        key: column,
        label: isSizeColumn(column) ? "尺码适配" : isSalesTotalColumn(column) ? "销量（千辆）" : column,
        dimension: isDimensionColumn(column),
        size: isSizeColumn(column)
      }))
    ];
    const hasSources = records.some(record => recordSources(record).length);
    tableColumns.forEach((column, index) => {
      column.toggle = column.key === "MAKE" && hasSources;
      column.width = column.size ? "196px" : column.dimension ? "68px" : autoColumnWidth(column.key, column.label, records, column.toggle);
      // 右半部分的列（含右侧固定列）弹层向左展开，避免超出表格
      column.alignRight = index >= tableColumns.length / 2;
    });
    if (evolutionOn()) {
      tableColumns.unshift({ key: EVOLUTION_COLUMN, label: "", evolution: true, width: EVOLUTION_COLUMN_WIDTH });
    }
    fitColumnsToContainer(tableColumns, records);
    const tableWidth = resultTableWidth(tableColumns);
    return `
      <div class="results-table-wrap size-results-wrap">
        <table data-unit="${searchState.dimensionUnit}" class="results-table size-results-table table-font-${escapeHtml(searchState.tableFontSize)} ${searchState.dimensionUnit === "in" ? "dimension-theme-blue" : "dimension-theme-yellow"}" style="--result-table-width: ${tableWidth}px; --model-sticky-left: ${evolutionOn() ? EVOLUTION_COLUMN_WIDTH : "0px"}">
          <colgroup>
            ${tableColumns.map((column) => {
              const width = searchState.columnWidths[column.key] || column.width;
              return `<col data-col-key="${escapeHtml(column.key)}"${width ? ` style="width: ${escapeHtml(width)}"` : ""}>`;
            }).join("")}
          </colgroup>
          <thead>
            <tr>
              ${tableColumns.map((column) => column.evolution ? evolutionHeaderMarkup(records) : `
                <th class="${resultHeaderClass(column)}${searchState.openFilter === column.key || (column.size && searchState.openFilter === "长度余量") ? " is-filter-open" : ""}" data-col-key="${escapeHtml(column.key)}">
                  ${sizeHeaderLabelMarkup(column)}
                  ${sizeHeaderFilterMarkup(column, tableColumns)}
                  <span class="col-resizer" data-col-key="${escapeHtml(column.key)}" title="拖动调整列宽" aria-hidden="true"></span>
                </th>
              `).join("")}
            </tr>
          </thead>
          <tbody>
            ${records.map((record, index) => resultRowMarkup(record, index, tableColumns)).join("")}
          </tbody>
        </table>
      </div>
      <div class="result-limit-bar">
        <span>第 ${formatCount(searchState.resultPage)} / ${formatCount(maxPage)} 页 · 显示 ${formatCount(records.length)} / ${formatCount(totalCount)}</span>
        <button class="result-page-button" type="button" data-result-page="prev" data-max-page="${maxPage}" ${searchState.resultPage <= 1 ? "disabled" : ""}>上一页</button>
        <button class="result-page-button" type="button" data-result-page="next" data-max-page="${maxPage}" ${searchState.resultPage >= maxPage ? "disabled" : ""}>下一页</button>
        <label>
          <span>显示数</span>
          <select class="search-select result-limit-select" data-result-limit>
            ${[50, 100, 200, 500].map((value) => `<option value="${value}"${searchState.resultLimit === value ? " selected" : ""}>${value}</option>`).join("")}
          </select>
        </label>
      </div>
    `;
  }

  // 记录带 sources（A1 压缩来源：该压缩记录覆盖的 A0 全量表行）时，点品牌旁的箭头展开/收回来源车型各年份长宽高与车形
  function resultRowMarkup(record, index, tableColumns) {
    const sources = recordSources(record);
    const expanded = sources.length > 0 && expandedSourceRecords.has(record);
    const cells = tableColumns.map((column) => {
      if (column.evolution) return evolutionCellMarkup(record);
      if (column.toggle && sources.length) return sourceToggleCellMarkup(record, index, sources.length, expanded);
      return resultCellMarkup(record, column);
    }).join("");
    const keyAttr = evolutionOn() && record.recordKey ? ` data-record-key="${escapeHtml(record.recordKey)}"` : "";
    const row = `<tr class="copyable-result-row vehicle-detail-row${sources.length ? " has-sources" : ""}${expanded ? " is-expanded" : ""}"${keyAttr} ${detailRecordAttrs(record)} tabindex="0" aria-label="查看 ${escapeHtml(record.make)} ${escapeHtml(record.model)} ${escapeHtml(record.year || "")} 详情">${cells}</tr>`;
    if (!expanded) return row;
    return row + sources.map((source, position) => sourceRowMarkup(record, source, position === sources.length - 1, tableColumns)).join("");
  }

  function recordSources(record) {
    return Array.isArray(record.sources) ? record.sources : [];
  }

  function sourceToggleCellMarkup(record, index, count, expanded) {
    const hint = expanded ? "收回来源车型" : `展开 ${count} 条来源车型的各年份长宽高与车形`;
    const label = record.make;
    return `<td class="source-toggle-cell"><button class="source-toggle" type="button" data-source-toggle="${index}" aria-expanded="${expanded ? "true" : "false"}" title="${escapeHtml(hint)}"><span class="source-toggle-icon" aria-hidden="true"></span><strong title="${escapeHtml(label || "")}" class="source-toggle-make${label ? "" : " is-empty"}">${escapeHtml(label || "—")}</strong><em>${count}</em></button></td>`;
  }

  // 来源行按普通记录渲染（同列、同单位换算、点击复制车型信息/长宽高），CODE、销量、SIZE 留空
  function sourceRowMarkup(record, source, last, tableColumns) {
    const {tableVersion, ...sourceFields} = source;
    const item = {
      ...record, recordKey: undefined, years: undefined, model: source.MODEL || record.model, year: source.YEAR, construct: source.TYPE, type: source.TYPE, cab: source.CAB, bed: source.BED, sources: [],
      tableVersion, values: { ...sourceFields, MAKE: record.make, CONST: source.TYPE, SOURCE: record.values.SOURCE }
    };
    const cells = tableColumns.map((column) => {
      if (column.evolution) return '<td class="evolution-cell"></td>';
      if (column.toggle) return `<td class="source-branch-cell" aria-hidden="true">${last ? "└" : "├"}</td>`;
      if (column.key === "MAKE") return "<td></td>";
      if (column.size) return `<td class="fitment-cell source-size-cell">${fitmentCell(item)}</td>`;
      if (column.dimension) return sourceDimensionCellMarkup(record, item, column);
      if (isSalesTotalColumn(column.key)) return "<td></td>";
      return resultCellMarkup(item, column);
    }).join("");
    // 来源行对应的 A0 历史 recordKey（不能用 item：它继承了压缩记录自身的 recordKey）
    const historyAttr = evolutionOn() ? ` data-history-key="${escapeHtml(evolutionData.recordKeyOf({ values: source }, recordSourceName(record)))}"` : "";
    return `<tr class="source-detail-row vehicle-detail-row${last ? " is-last-source" : ""}" ${detailRecordAttrs(item)} tabindex="0" title="查看来源车型详情"${historyAttr}>${cells}</tr>`;
  }

  function dimensionCell(column, value, hint) {
    const mm = Number(value);
    const maximum = {L:8000,W:2600,H:3200}[column.key[0]];
    const fill = mm > 0 ? Math.min(100, mm * 100 / maximum) : 0;
    return `<td class="measure-value" style="--measure-fill:${fill.toFixed(2)}%" title="${hint}">${escapeHtml(mm > 0 ? dimensionDisplay(column.key,value) : "—")}</td>`;
  }

  function sourceDimensionCellMarkup(record, item, column) {
    const value = resultColumnValue(item, column.key);
    const isMax = Boolean(value) && Number(value) === Number(resultColumnValue(record, column.key));
    return dimensionCell(column, value, isMax ? "该记录的最大值" : "查看车型详情");
  }

  function bindSourceToggles() {
    app.querySelectorAll("[data-source-toggle]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const record = renderedResultRecords[Number(button.dataset.sourceToggle)];
        if (!record) return;
        if (expandedSourceRecords.has(record)) expandedSourceRecords.delete(record);
        else expandedSourceRecords.add(record);
        updateSearchResults();
        app.querySelector(`[data-source-toggle="${button.dataset.sourceToggle}"]`)?.focus({ preventScroll: true });
      });
    });
  }

  // ---------- 车型尺寸演变可视化入口（size-evolution.js） ----------

  // 视图、source 或类别切换后，已选记录不再属于当前数据范围（压缩记录与全量行的 recordKey 不同），清空
  function syncEvolutionSelectionScope() {
    if (!evolutionOn()) return;
    const scope = `${searchState.tableMode}|${searchState.selectedSource}|${searchState.vehicleKind}`;
    if (scope !== evolutionSelectionScope) {
      evolutionSelectionScope = scope;
      hiddenScatterGroups.clear();
      evolutionSelection.clear();
      selectedDashboardModel = "";
    }
  }

  function evolutionModelKey(record) {
    return evolutionData.modelKeyForRecord(record, recordSourceName(record));
  }

  // 压缩表视图的记录是 A1 压缩记录，可视化历史是 A0 全量行：车型、配置与 recordKey 都按压缩记录覆盖的来源行（产线 + DIMENSION-ID）计算，
  // 与历史分片一一对应（压缩记录可能合并多个版本/年份段，不能直接用记录本身的字段）
  function evolutionRefs(record) {
    const sources = recordSources(record);
    if (!sources.length) return [record];
    return sources.map((source) => ({
      make: record.make, model: source.MODEL || record.model, kind: record.kind, directory: record.directory,
      values: { ...source, MAKE: record.make }
    }));
  }

  function evolutionHistoryKeys(record) {
    return evolutionRefs(record).map((ref) => evolutionData.recordKeyOf(ref, recordSourceName(ref)));
  }

  function evolutionRecordLabel(record) {
    return [cleanField(resultColumnValue(record, "YEAR") || record.year), record.make, record.model, cleanField(resultColumnValue(record, "版本")), cleanField(resultColumnValue(record, "TYPE"))].filter(Boolean).join(" ");
  }

  function evolutionHeaderMarkup(records) {
    const keys = records.map((record) => record.recordKey).filter(Boolean);
    const selected = keys.filter((key) => evolutionSelection.has(key)).length;
    return `<th class="evolution-heading" data-col-key="${EVOLUTION_COLUMN}"><label title="选择本页 ${formatCount(keys.length)} 条记录（不是全部搜索结果）"><input type="checkbox" class="evolution-select" data-evolution-page-select ${keys.length && selected === keys.length ? "checked" : ""} aria-label="选择本页"></label></th>`;
  }

  // 记录勾选后在底部显示可用操作
  function evolutionCellMarkup(record) {
    if (!record.recordKey) return '<td class="evolution-cell"></td>';
    const label = escapeHtml(evolutionRecordLabel(record));
    return `<td class="evolution-cell"><input type="checkbox" class="evolution-select" data-evolution-select="${escapeHtml(record.recordKey)}" ${evolutionSelection.has(record.recordKey) ? "checked" : ""} aria-label="选择 ${label}"></td>`;
  }

  function updateEvolutionToolbar(matches) {
    if (!evolutionOn()) return;
    evolutionMatches = matches;
    const toolbar = app.querySelector("[data-evolution-toolbar]");
    if (!toolbar) return;
    toolbar.hidden = searchState.status !== "ready" || (!evolutionSelection.size && !selectedDashboardModel);
    if (toolbar.hidden) return;
    const refs = Array.from(evolutionSelection.values()).flatMap(evolutionRefs);
    const modelKeys = uniqueInOrder([...refs.map(evolutionModelKey), selectedDashboardModel].filter(Boolean));
    const models = modelKeys.map(evolutionData.parseModelKey);
    const matchKeys = new Set(matches.map((record) => record.recordKey));
    const outside = Array.from(evolutionSelection.keys()).filter((key) => !matchKeys.has(key)).length;
    const status = [
      `已选 ${formatCount(evolutionSelection.size)} 条记录 · ${formatCount(models.length)} 款车型`,
      models.length === 1 ? `${models[0].make} ${models[0].model}` : "",
      outside ? `${formatCount(outside)} 条在当前筛选外` : "",
      models.length > 12 ? "多车型对比和配对散点图载入前 12 款" : ""
    ].filter(Boolean).join(" · ");
    const statusEl = toolbar.querySelector("[data-selection-status]");
    if (statusEl.textContent !== status) statusEl.textContent = status;
    const compareParams = new URLSearchParams({
      source: searchState.selectedSource, kind: searchState.vehicleKind, unit: searchState.dimensionUnit,
      models: JSON.stringify(models.slice(0, 12).map((model) => [model.kind, model.make, model.model]))
    });
    const dashboard = toolbar.querySelector("[data-dashboard-link]");
    dashboard.hidden = models.length !== 1;
    if (!dashboard.hidden) dashboard.href = dashboardHref(modelKeys[0]);
    const compare = toolbar.querySelector("[data-compare-link]");
    const scatter = toolbar.querySelector("[data-scatter-link]");
    compare.href = `model-compare.html?${compareParams}`;
    scatter.href = `model-compare.html?${compareParams}#scatter`;
    [dashboard, compare, scatter].forEach((link) => {
      link.onclick = () => { link.href = rememberDashboardReturn(link.href); };
    });
    toolbar.querySelector("[data-evolution-launch]").onclick = (event) => openEvolutionView({
      modelKeys,
      anchorRecordKeys: refs.map((ref) => evolutionData.recordKeyOf(ref, recordSourceName(ref))),
      selectedConfigurationKeys: uniqueInOrder(refs.map((ref) => evolutionData.configurationKeyForRecord(ref, recordSourceName(ref)))),
      trigger: event.currentTarget
    });
    toolbar.querySelector("[data-evolution-clear]").onclick = () => {
      evolutionSelection.clear();
      hiddenScatterGroups.clear();
      selectedDashboardModel = "";
      const picker = app.querySelector("[data-dashboard-select]");
      if (picker) picker.value = "";
      if (searchState.resultView === "scatter") updateSearchResults();
      else refreshEvolutionSelectionUi();
      const focusTarget = picker && !picker.closest("[hidden]") ? picker : app.querySelector(".global-search-input");
      focusTarget?.focus();
    };
  }

  function setCheckboxState(input, keys) {
    const selected = keys.filter((key) => evolutionSelection.has(key)).length;
    input.checked = Boolean(keys.length) && selected === keys.length;
    input.indeterminate = selected > 0 && selected < keys.length;
  }

  // 选择变化只刷新选择框和工具栏，不重绘表格（保留滚动位置）
  function refreshEvolutionSelectionUi() {
    if (!evolutionSelection.size) hiddenScatterGroups.clear();
    app.querySelectorAll("[data-evolution-select]").forEach((input) => {
      input.checked = evolutionSelection.has(input.dataset.evolutionSelect);
    });
    const pageSelect = app.querySelector("[data-evolution-page-select]");
    if (pageSelect) setCheckboxState(pageSelect, Array.from(evolutionPageRecords.keys()));
    updateEvolutionToolbar(evolutionMatches);
  }

  function toggleEvolutionRecords(keys, checked) {
    keys.forEach((key) => {
      const record = evolutionPageRecords.get(key);
      if (checked && record) evolutionSelection.set(key, record);
      else if (!checked) evolutionSelection.delete(key);
    });
    refreshEvolutionSelectionUi();
  }

  function bindEvolutionResultControls() {
    if (!evolutionOn()) return;
    const stop = (event) => event.stopPropagation();
    app.querySelectorAll("[data-evolution-select]").forEach((input) => {
      input.addEventListener("click", stop);
      input.addEventListener("change", () => toggleEvolutionRecords([input.dataset.evolutionSelect], input.checked));
    });
    const pageSelect = app.querySelector("[data-evolution-page-select]");
    if (pageSelect) {
      pageSelect.addEventListener("click", stop);
      pageSelect.addEventListener("change", () => toggleEvolutionRecords(Array.from(evolutionPageRecords.keys()), pageSelect.checked));
    }
    refreshEvolutionSelectionUi();
  }

  function evolutionSourceLabel() {
    const configured = (viewConfig.match_sources || []).find((source) => source.name === searchState.selectedSource);
    return cleanField(configured?.label) || sourceLabel(searchState.selectedSource);
  }

  // 页面已选的 TYPE / CAB / BED / 版本 作为弹窗的初始配置选择（用户可在弹窗内调整）
  function evolutionInitialFilters() {
    const columnValues = (key) => arrayFilterValue(searchState.columnFilters[Object.keys(searchState.columnFilters).find((item) => sameColumn(item, key))]);
    return {
      type: uniqueInOrder([searchState.selectedConstruct, ...columnValues("TYPE")]),
      cab: uniqueInOrder([searchState.selectedCab, ...columnValues("CAB")]),
      bed: uniqueInOrder([searchState.selectedBed, ...columnValues("BED")]),
      version: uniqueInOrder(columnValues("版本"))
    };
  }

  const loadModelSales = evolutionData?.createSalesLoader(fetchJsonWithRetry, evolutionConfig.salesDataPath || "data/generated/sales-year-data.json");

  function openEvolutionView({ modelKeys, anchorRecordKeys, selectedConfigurationKeys, trigger, dashboard = false, onBack }) {
    // 打开时冻结当前筛选快照（完整 matches，不是当前分页）
    const currentMatchRecordKeys = getSearchMatches().flatMap(evolutionHistoryKeys);
    return window.SizeEvolution.open({
      dashboard, onBack,
      modelKeys,
      anchorRecordKeys,
      selectedConfigurationKeys,
      source: searchState.selectedSource,
      sourceLabel: evolutionSourceLabel(),
      kind: searchState.vehicleKind,
      unit: searchState.dimensionUnit,
      currentMatchRecordKeys,
      initialFilters: evolutionInitialFilters(),
      echartsSrc: evolutionConfig.echartsPath || "assets/vendor/echarts/echarts.min.js",
      lookupRule: (record) => {
        const rule = exactSizeRule(record);
        return rule && { ...rule, previousUpper: sizeRules.lengthPredecessor(rule) };
      },
      lookupFitment: fitmentForRecord,
      sizeColor: (value) => sizeBackground(value),
      sizeTextColor: sizeTextColor(),
      returnFocus: trigger,
      loadModelHistory: loadEvolutionHistory,
      loadModelSales,
      onLocateRecord: dashboard ? () => onBack() : locateEvolutionRecord
    });
  }

  const analysisPages = new Map([["dashboard","model-dashboard.html"],["compare","model-compare.html"]]);
  function mountAnalysisDrawer() {
    document.addEventListener("click", event => {
      const topic = event.target.closest('a[href*="eu-generations.html"], a[href*="us-a6-family.html"]');
      if (topic) topic.href = rememberDashboardReturn(topic.href);
    }, true);
    let drawer;
    function open(tool,url) {
      if (!analysisPages.has(tool)) return;
      if (!drawer) {
        drawer = document.createElement("dialog");
        drawer.className = "analysis-drawer";
        drawer.innerHTML = '<header><strong></strong><button type="button" aria-label="关闭分析侧栏">关闭</button></header><iframe></iframe>';
        document.body.append(drawer);
        drawer.querySelector("button").onclick = () => drawer.close();
        drawer.onclose = () => {
          drawer.querySelector("iframe").removeAttribute("src");
          const current = new URL(location.href);
          if (current.searchParams.has("analysis")) {
            current.searchParams.delete("analysis");
            history.replaceState(history.state,"",current);
          }
        };
      }
      const frame = drawer.querySelector("iframe");
      frame.title = tool === "dashboard" ? "车型概览" : "车型对比";
      drawer.querySelector("strong").textContent = frame.title;
      const target = new URL(analysisPages.get(tool),location.href);
      target.search = url.search;
      target.searchParams.delete("analysis");
      target.hash = url.hash;
      frame.src = target;
      if (!drawer.open) drawer.showModal();
    }
    document.addEventListener("click", event => {
      const link = event.target.closest("a[href]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const url = new URL(link.href,location.href);
      if (url.origin !== location.origin) return;
      const tool = [...analysisPages].find(([,file])=>url.pathname.endsWith("/"+file))?.[0];
      if (!tool) return;
      event.preventDefault();
      event.stopPropagation();
      open(tool,url);
    },true);
    window.addEventListener("message",event=>{
      const detailFrame = document.querySelector('.vehicle-detail-drawer[open] [data-detail-panel="analysis"] iframe');
      if (detailFrame && event.origin === location.origin && event.source === detailFrame.contentWindow && event.data === "close-match-analysis") {
        document.querySelector('.vehicle-detail-drawer [data-detail-tab="vehicle"]').click();
        return;
      }
      if (event.origin === location.origin && event.source === drawer?.querySelector("iframe").contentWindow && event.data === "close-match-analysis") drawer.close();
    });
    const url = new URL(location.href);
    if (analysisPages.has(url.searchParams.get("analysis"))) open(url.searchParams.get("analysis"),url);
  }

  const dashboardReturnFields = "query research selectedSource vehicleKind selectedMake selectedSize selectedModel selectedYear selectedConstruct selectedCab selectedBed columnFilters columnWidths visibleColumns fieldOrder dimensionUnit resultView tableFontSize resultLimit resultPage sortField sortDirection tableMode".split(" ");
  let dashboardReturnScroll = null;
  function dashboardHref(key) {
    const model = evolutionData.parseModelKey(key);
    const params = new URLSearchParams({ source: model.source, kind: model.kind, make: model.make, model: model.model, unit: searchState.dimensionUnit });
    return `model-dashboard.html?${params}`;
  }

  function rememberDashboardReturn(href) {
    const token = `${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
    const wrap = app.querySelector(".size-results-wrap");
    try {
      sessionStorage.setItem(`model-dashboard-return:${token}`, JSON.stringify({ state: Object.fromEntries(dashboardReturnFields.map(key=>[key,searchState[key] instanceof Set ? [...searchState[key]] : searchState[key]])), scroll: wrap ? [wrap.scrollLeft,wrap.scrollTop] : null }));
      const url = new URL(href, location.href);
      url.searchParams.set("return", token);
      return url.href;
    } catch (_) { return href; }
  }

  function updateModelPicker(matches) {
    const picker = app.querySelector("[data-model-picker]");
    if (!picker) return;
    const choices = new Map();
    matches.forEach(record => evolutionRefs(record).forEach(ref => {
      const key = evolutionModelKey(ref);
      if (!choices.has(key)) choices.set(key, evolutionData.parseModelKey(key));
    }));
    const models = [...choices].sort((a, b) => compareValues(a[1].make, b[1].make) || compareValues(a[1].model, b[1].model));
    picker.hidden = !models.length;
    if (!choices.has(selectedDashboardModel)) selectedDashboardModel = "";
    const options = `<option value="">选择车型 · ${models.length} 款</option>${models.map(([key, model]) => `<option value="${escapeHtml(key)}">${escapeHtml(model.make)} ${escapeHtml(model.model)}</option>`).join("")}`;
    if (picker.dataset.options !== options) {
      picker.dataset.options = options;
      picker.innerHTML = `<label>车型 <select data-dashboard-select aria-label="选择品牌和车型">${options}</select></label>`;
    }
    const select = picker.querySelector("select");
    select.value = selectedDashboardModel;
    select.onchange = () => {
      selectedDashboardModel = select.value;
      updateEvolutionToolbar(evolutionMatches);
    };
  }

  async function startDashboard() {
    const params = new URLSearchParams(location.search);
    const make = params.get("make"), model = params.get("model");
    const source = storeSourceFromUrl(params);
    const token = params.get("return");
    const back = () => window !== window.top ? parent.postMessage("close-match-analysis",location.origin) : location.assign(`size-match.html${token ? `?restore=${encodeURIComponent(token)}` : `?q=${encodeURIComponent([make,model].filter(Boolean).join(" "))}`}`);
    if (!make || !model || !(viewConfig.match_sources || []).some(item=>item.name === source)) {
      app.innerHTML = '<main class="dashboard-error"><h1>请选择有效车型</h1><p>从一览表上方选择品牌和车型，即可打开车型 Dashboard。</p><a href="size-match.html">返回一览表</a></main>';
      return;
    }
    searchState.selectedSource = source;
    searchState.vehicleKind = params.get("kind") === "pick" ? "pick" : "nonpick";
    searchState.dimensionUnit = ["mm","cm","in"].includes(params.get("unit")) ? params.get("unit") : "cm";
    await openEvolutionView({ modelKeys: [evolutionData.modelKey(source,searchState.vehicleKind,make,model)], anchorRecordKeys: [], selectedConfigurationKeys: [], dashboard: true, onBack: back });
  }

  async function startComparison() {
    const params=new URLSearchParams(location.search),sources=viewConfig.match_sources||[];
    const source=sources.some(s=>s.name===params.get("source"))?params.get("source"):"US";
    let models=[];
    try { const raw=JSON.parse(params.get("models")||"[]");if(Array.isArray(raw))models=raw.filter(m=>Array.isArray(m)&&["pick","nonpick"].includes(m[0])&&typeof m[1]==="string"&&typeof m[2]==="string"&&m[1]&&m[2]).slice(0,12).map(([kind,make,model])=>({kind,make,model})); } catch (_) {}
    models=[...new Map(models.map(m=>[JSON.stringify(m),m])).values()];
    return window.ModelCompare.start({source,sources,models,returnToken:params.get("return"),loadCatalog:loadComparisonCatalog,loadHistory:loadEvolutionHistory,loadSales:loadModelSales,lookupRule:exactSizeRule,echartsSrc:evolutionConfig.echartsPath});
  }

  async function loadComparisonCatalog(sourceName,kind,make) {
    const {path,payload}=await loadMatchManifest(evolutionConfig.historyDataPath||configuredMatchPath());
    const source=payload.sources.find(s=>s.name===sourceName);
    if(!source)throw new Error("找不到当前来源");
    const groups=(source.make_groups||[]).filter(g=>g.kind===kind);
    const makes=uniqueInOrder(groups.map(g=>g.make)).sort(compareValues);
    if(!make)return {makes,models:[]};
    const configured=(viewConfig.match_sources||[]).find(s=>s.name===sourceName)||{};
    const indexes=await Promise.all(groups.filter(g=>g.make===make).map(g=>loadConfiguredMatchSource(path,payload,source,configured,g)));
    const models=new Map();indexes.forEach(index=>index.full.records.forEach(record=>{const key=evolutionModelKey(record);models.set(key,evolutionData.parseModelKey(key));}));
    return {makes,models:[...models.values()].sort((a,b)=>compareValues(a.model,b.model))};
  }

  function restoreDashboardReturn() {
    const url = new URL(location.href), token = url.searchParams.get("restore");
    if (!token) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(`model-dashboard-return:${token}`));
      if (saved?.state) {
        dashboardReturnFields.forEach(key=> { if (key in saved.state) searchState[key] = key === "visibleColumns" && Array.isArray(saved.state[key]) ? new Set(saved.state[key]) : saved.state[key]; });
        // 返回页面时只恢复表格，跨页面的勾选记录未保存。
        searchState.resultView = "table";
        dashboardReturnScroll = saved.scroll;
        initialVehicleCodeChecked = true;
        if (searchState.query) url.searchParams.set("q",searchState.query);
        url.searchParams.set("view",searchState.tableMode);
      }
    } catch (_) { /* A copied return token can be absent in another browser. */ }
    url.searchParams.delete("restore");
    history.replaceState(history.state,"",url);
  }

  // 读数据清单（evolution.historyDataPath，与表格同一份 size-match-data.json），按车型涉及的 MAKE 取同产线 + kind 的分片，
  // 再按 MAKE/MODEL 精确收窄；不改检索状态
  async function loadEvolutionHistory(modelKeys) {
    const models = modelKeys.map(evolutionData.parseModelKey).filter(Boolean);
    if (!models.length) throw new Error("没有可视化的车型");
    const { path, payload } = await loadMatchManifest(evolutionConfig.historyDataPath || configuredMatchPath());
    const sourceName = models[0].source;
    const source = (payload.sources || []).find((item) => item.name === sourceName);
    if (!source) throw new Error(`数据清单中没有来源 ${sourceName}`);
    const configured = (viewConfig.match_sources || []).find((item) => item.name === source.name) || {};
    const shards = Array.isArray(source.make_groups)
      ? source.make_groups.filter((group) => models.some((model) => (!group.kind || group.kind === model.kind) && cleanField(group.make) === model.make))
      : [undefined];
    const indexes = await Promise.all(shards.map((group) => loadConfiguredMatchSource(path, payload, source, configured, group)));
    const keys = new Set(modelKeys);
    // 历史永远是全量行（同一份分片的 full 视图），与表格当前是压缩表还是全量表无关
    const records = indexes.flatMap((index) => index.full.records).filter((record) => keys.has(evolutionModelKey(record)));
    return {
      records,
      group: source.group,
      origin: { data: payload.origin || null, rules: sizeRulesOrigin, stores: storeGroupsOrigin }
    };
  }

  // 定位原记录：在当前完整结果里按稳定 ID 找到所在页并滚动到该行；「查看该车型记录」先明确切换到该车型范围
  async function locateEvolutionRecord(target) {
    if (target.switchToModel) {
      window.clearTimeout(globalSearchTimer);
      searchState.query = "";
      resetSearchFilters();
      searchState.selectedMake = target.make;
      searchState.selectedModel = target.model;
      const globalInput = app.querySelector(".global-search-input");
      if (globalInput) globalInput.value = "";
      await loadSearchIndex(currentSearchDirectories());
    }
    // target 是 A0 历史行：找到覆盖它的压缩记录，翻到所在页并展开来源行，定位到对应年份
    const matches = sortSizeRows(getSearchMatches());
    const index = matches.findIndex((record) => evolutionHistoryKeys(record).includes(target.recordKey));
    const feedbackAnchor = app.querySelector(".search-summary") || app;
    if (index < 0) {
      showCopyFeedback(feedbackAnchor, "该记录不在当前结果中，可在可视化中使用「查看该车型记录」。", false);
      return;
    }
    if (searchState.resultView !== "table") app.querySelector('[data-result-view="table"]')?.click();
    const record = matches[index];
    if (recordSources(record).length) expandedSourceRecords.add(record);
    searchState.resultPage = Math.floor(index / pageSizeFor(matches.length)) + 1;
    updateSearchResults();
    const element = app.querySelector(`[data-history-key="${cssEscape(target.recordKey)}"]`)
      || app.querySelector(`[data-record-key="${cssEscape(record.recordKey)}"]`);
    if (!element) return;
    let parent = element.parentElement?.closest("details");
    while (parent) {
      parent.open = true;
      parent = parent.parentElement?.closest("details");
    }
    element.classList.remove("is-evolution-located");
    void element.offsetWidth;
    element.classList.add("is-evolution-located");
    element.scrollIntoView({ block: "center", behavior: "smooth" });
    element.querySelector("[data-evolution-select]")?.focus({ preventScroll: true });
  }

  // 扩展坐标范围给边缘气泡留白，并为单点或相同尺寸生成非零刻度区间。
  function scatterScale(values) {
    let low = Infinity, high = -Infinity;
    for (const value of values) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    const pad = (high - low || high * 0.1) * 0.15;
    const start = Math.max(0, low - pad), end = high + pad;
    const roughStep = (end - start) / 4;
    const base = 10 ** Math.floor(Math.log10(roughStep));
    const step = [1, 2, 5, 10].find(n => n * base >= roughStep) * base;
    const first = Math.floor(start / step), last = Math.ceil(end / step);
    const ticks = Array.from({length: last - first + 1}, (_, i) => (first + i) * step);
    return {ticks, percent: value => (value / step - first) * 100 / (last - first)};
  }

  function scatterSeriesColor(index) {
    if (index < scatterPalette.length) return scatterPalette[index];
    // 大批量比较时继续沿色环取色，避免第九款车型开始重复第一组颜色。
    const hue = index * 137.508 % 360;
    const channel = offset => {
      const k = (offset + hue / 30) % 12;
      const light = 0.44 - 0.28 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * light).toString(16).padStart(2, "0");
    };
    return "#" + [0, 8, 4].map(channel).join("");
  }

  function renderSelectionScatter(results) {
    const {x, y} = scatterAxes;
    const unit = searchState.dimensionUnit;
    const divisor = {mm: 1, cm: 10, in: 25.4}[unit];
    const format = value => value.toLocaleString("en-US", {maximumFractionDigits: 2});
    const axisControl = (axis, label) => `<label>${label}
      <select class="search-select" data-scatter-axis="${axis}">${Object.entries(scatterDimensions).map(([key, name]) =>
        `<option value="${key}" ${scatterAxes[axis] === key ? "selected" : ""}>${name}</option>`).join("")}</select></label>`;
    const points = [];
    const groups = new Map();
    const colors = scatterColors.get(scatterGroupBy);
    // 通过下拉框选车时，可能还没有触发过搜索用的车型名录加载。
    if (vehicleCodes === null && evolutionSelection.size) {
      loadVehicleCodes().then(() => {
        if (searchState.resultView === "scatter" && results.isConnected) updateSearchResults();
      });
    }
    let maxPotential = 0;
    for (const record of evolutionSelection.values()) {
      const coord = axis => Number(dimensionSourceValue(record, axis + "-MM")) / divisor;
      const px = coord(x), py = coord(y);
      if (!(Number.isFinite(px) && px > 0 && Number.isFinite(py) && py > 0)) continue;
      const potential = salesTotalNumber(resultColumnValue(record, "市场潜力"));
      const refs = evolutionRefs(record);
      const model = uniqueInOrder(refs.map(ref => ref.model).filter(Boolean)).sort().join(" / ") || record.model;
      const family = uniqueInOrder(refs.map(ref =>
        modelGroups.find(group => window.SizeViewerData.matchesModelGroup(ref, group))?.name || ref.model
      ).filter(Boolean)).sort().join(" / ") || model;
      const type = resultColumnValue(record, "TYPE");
      const groupName = ({make: record.make, model: [record.make, model].filter(Boolean).join(" "),
        family: [record.make, family].filter(Boolean).join(" "), type})[scatterGroupBy] || "未标注";
      if (!colors.has(groupName)) colors.set(groupName, scatterSeriesColor(colors.size));
      if (!groups.has(groupName)) groups.set(groupName, {name: groupName, index: groups.size, count: 0});
      const group = groups.get(groupName);
      group.count++;
      points.push({record, px, py, potential, group, family, type});
      maxPotential = Math.max(maxPotential, potential || 0);
    }
    const missing = evolutionSelection.size - points.length;
    const orderedGroups = [...groups.values()].sort((a,b) => compareValues(a.name, b.name));
    results.innerHTML = `<section class="selection-scatter" aria-label="车型尺寸散点图">
      <div class="scatter-controls">${axisControl("x", "横坐标")}${axisControl("y", "纵坐标")}
        <label>颜色分组 <select class="search-select" data-scatter-group-by>${Object.entries(scatterGroupNames).map(([key, name]) =>
          `<option value="${key}" ${scatterGroupBy === key ? "selected" : ""}>${name}</option>`).join("")}</select></label>
        <span>气泡大小 · 市场潜力</span></div>
      <div class="scatter-legend" role="group" aria-label="图例">${orderedGroups.map(({name, index, count}) =>
        `<span><input type="color" data-group-color="${index}" value="${colors.get(name)}" aria-label="设置 ${escapeHtml(name)} 颜色" title="更改图例颜色">
          <button type="button" data-group-toggle="${index}" title="显示或隐藏此组">${escapeHtml(name)} <small>${formatCount(count)}</small></button></span>`
      ).join("")}</div>
      <p class="scatter-status" role="status"></p>
      <div data-scatter-plot></div><div class="scatter-tip" hidden></div></section>`;
    const groupSelect = results.querySelector("[data-scatter-group-by]");
    groupSelect.onchange = () => {
      scatterGroupBy = groupSelect.value;
      hiddenScatterGroups.clear();
      updateSearchResults();
      results.querySelector("[data-scatter-group-by]").focus();
    };
    results.querySelectorAll("[data-scatter-axis]").forEach(select => {
      select.onchange = () => {
        const axis = select.dataset.scatterAxis, other = axis === "x" ? "y" : "x";
        if (select.value === scatterAxes[other]) scatterAxes[other] = scatterAxes[axis];
        scatterAxes[axis] = select.value;
        updateSearchResults();
        results.querySelector(`[data-scatter-axis="${axis}"]`).focus();
      };
    });
    const status = results.querySelector(".scatter-status");
    const updateCount = () => {
      const visible = orderedGroups.reduce((n, g) => n + (hiddenScatterGroups.has(g.name) ? 0 : g.count), 0);
      status.textContent = evolutionSelection.size ? `显示 ${formatCount(visible)} / ${formatCount(points.length)} 条${missing ? ` · ${formatCount(missing)} 条缺少所选尺寸` : ""}` : "请先在表格中勾选车型。";
    };
    updateCount();
    if (!points.length) return;

    const sx = scatterScale(points.map(p => p.px)), sy = scatterScale(points.map(p => p.py));
    const gridX = sx.ticks.map(tick => {
      const pos = sx.percent(tick) + "%";
      return `<line x1="${pos}" x2="${pos}" y2="100%"/><text x="${pos}" y="100%" dy="1.6em" text-anchor="middle">${format(tick)}</text>`;
    }).join("");
    const gridY = sy.ticks.map(tick => {
      const pos = (100 - sy.percent(tick)) + "%";
      return `<line x2="100%" y1="${pos}" y2="${pos}"/><text y="${pos}" dx="-0.7em" dy=".32em" text-anchor="end">${format(tick)}</text>`;
    }).join("");
    points.sort((a, b) => (b.potential || 0) - (a.potential || 0));
    const bubbles = points.map(({record, px, py, potential, group, family, type}) => {
      const radius = potential > 0 ? Math.max(2.5, 18 * Math.sqrt(potential / maxPotential)) : 3;
      const label = escapeHtml(`${evolutionRecordLabel(record)} · 主 Model ${family || "未标注"} · TYPE ${type || "未标注"} · ${scatterDimensions[x]} ${format(px)} ${unit} · ${scatterDimensions[y]} ${format(py)} ${unit} · 市场潜力 ${potential === null ? "暂无" : format(potential)}`);
      return `<circle data-scatter-series="${group.index}" cx="${sx.percent(px)}%" cy="${100 - sy.percent(py)}%" r="${radius}" class="${potential === null ? "missing" : ""}" tabindex="0" role="button" aria-label="${label}" ${detailRecordAttrs(record)}></circle>`;
    }).join("");
    results.querySelector("[data-scatter-plot]").innerHTML = `<strong>${scatterDimensions[y]}（${unit}）</strong>
      <svg role="group" aria-label="已选车型尺寸分布"><g aria-hidden="true">${gridX}${gridY}</g>${bubbles}</svg>
      <strong class="scatter-x-label">${scatterDimensions[x]}（${unit}）</strong>`;
    const series = [...groups.values()].map(() => []);
    const tip = results.querySelector(".scatter-tip");
    for (const bubble of results.querySelectorAll("[data-scatter-series]")) {
      series[Number(bubble.dataset.scatterSeries)].push(bubble);
      const show = () => {
        tip.textContent = bubble.getAttribute("aria-label");
        tip.hidden = false;
        const box = bubble.getBoundingClientRect(), chart = tip.offsetParent.getBoundingClientRect();
        tip.style.left = Math.max(0, Math.min(box.left - chart.left, chart.width - tip.offsetWidth)) + "px";
        const above = box.top - chart.top - tip.offsetHeight - 6;
        tip.style.top = (above >= 0 ? above : box.bottom - chart.top + 6) + "px";
      };
      bubble.onpointerenter = bubble.onfocus = show;
      bubble.onpointerleave = bubble.onblur = () => { tip.hidden = true; };
      bubble.onkeydown = event => { if (event.key === "Escape") tip.hidden = true; };
    }
    for (const {name, index} of orderedGroups) {
      const toggle = results.querySelector(`[data-group-toggle="${index}"]`);
      const color = results.querySelector(`[data-group-color="${index}"]`);
      const applyColor = () => {
        for (const bubble of series[index]) bubble.style.setProperty("--bubble-color", color.value);
      };
      const applyVisibility = () => {
        const visible = !hiddenScatterGroups.has(name);
        toggle.setAttribute("aria-pressed", String(visible));
        for (const bubble of series[index]) bubble.style.display = visible ? "" : "none";
      };
      color.oninput = () => { colors.set(name, color.value); applyColor(); };
      toggle.onclick = () => {
        if (hiddenScatterGroups.has(name)) hiddenScatterGroups.delete(name);
        else hiddenScatterGroups.add(name);
        tip.hidden = true;
        applyVisibility();
        updateCount();
      };
      applyColor();
      applyVisibility();
    }
    bindSizeLinkedRows();
  }

  function resultPaginationMarkup(visibleCount, totalCount, maxPage) {
    return `
      <div class="result-limit-bar">
        <span>第 ${formatCount(searchState.resultPage)} / ${formatCount(maxPage)} 页 · 显示 ${formatCount(visibleCount)} / ${formatCount(totalCount)}</span>
        <button class="result-page-button" type="button" data-result-page="prev" data-max-page="${maxPage}" ${searchState.resultPage <= 1 ? "disabled" : ""}>上一页</button>
        <button class="result-page-button" type="button" data-result-page="next" data-max-page="${maxPage}" ${searchState.resultPage >= maxPage ? "disabled" : ""}>下一页</button>
        <label>
          <span>显示数</span>
          <select class="search-select result-limit-select" data-result-limit>
            ${[50, 100, 200, 500].map((value) => `<option value="${value}"${searchState.resultLimit === value ? " selected" : ""}>${value}</option>`).join("")}
          </select>
        </label>
      </div>
    `;
  }

  function pageSizeFor(totalCount) {
    return Math.min(maxResultPageSize, Math.max(1, Number(searchState.resultLimit) || 50), Math.max(1, totalCount));
  }

  function resultColumns(records) {
    const usedColumns = searchState.columns;
    const fallbackColumns = ["MODEL", "版本", "YEAR", "TYPE", "CAB", "BED", "BED-TYPE", "销量合计", "SIZE"];
    const columns = usedColumns.length ? usedColumns : fallbackColumns;
    const withModel = records.some((record) => record.model) && !columns.some((column) => sameColumn(column, "MODEL"))
      ? ["MODEL", ...columns]
      : columns;
    const ordered = sortSizeFields(withModel.map((column) => ({ key: column, label: column }))).map((field) => field.key);
    const visible = ordered.filter((column) => !sameColumn(column, "CODE") && !hiddenForVehicleKind(column) && (isSizeColumnVisible(column) || isSizeColumn(column)));
    const rightColumns = [...activeDimensionColumns()].filter((column) => visible.some((item) => sameColumn(item, column)) || records.some((record) => resultColumnValue(record, column)));
    const withoutRight = visible.filter((column) => !isSizeColumn(column) && !isDimensionColumn(column) && !isLengthMarginColumn(column) && !rightColumns.some((item) => sameColumn(item, column)));
    const hasSize = withModel.some((column) => isSizeColumn(column)) || records.some((record) => record.values.SIZE || record.size);
    return hasSize ? [...withoutRight, ...rightColumns, "SIZE"] : [...withoutRight, ...rightColumns];
  }

  function fitmentForRecord(record) {
    const fit = sizeRules.neighbors(record, recordSourceName(record), sizeRuleVersionsConsistent());
    if (fit.currentBand || !String(record.size || record.values?.SIZE).includes("无可用尺码")) return fit;
    const refs = recordSources(record);
    const reasons = unique((refs.length ? refs : [record.values]).map(source => {
      const reason = cleanField(source["原因"]);
      if (!reason) return "";
      return [cleanField(source["候选"]), reason === "超余量" ? "余量过大" : reason].filter(Boolean).join(" ");
    }));
    const known = reasons.filter(Boolean);
    if (!known.length) return fit;
    return {...fit, reason: reasons.length === 1 ? known[0] : "多种原因：" + reasons.map(x => x || "来源待核").join("、")};

  }

  function fitmentCell(record) {
    const fit = fitmentForRecord(record);
    const market = recordSourceName(record);
    const code = (["US","TM"].includes(market) && window.matchChartCodes?.[fit.currentSize]) || fit.currentSize || "";
    return window.SizeViewerRules.fitmentMarkup(fit, {
      chartFamily: /^[cash]/i.test(code) ? code[0].toLowerCase() : "other",
      measurement: mm => dimensionDisplay("L-MM", mm), unit: searchState.dimensionUnit.toUpperCase()
    });
  }

  const deliveryDimensions = new Map();
  let deliveryReady;
  const deliveryModels = new Map();
  const deliveryKey = (...parts) => parts.map(x => String(x || "").trim().toLowerCase()).join("|");
  function addDelivery(index, key, image) {
    if (!/^[0-9a-f]{64}$/.test(image.sha)) return;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(image);
  }
  async function loadDelivery() {
    async function read(name) {
      const response = await fetch("/ru-delivery/" + name);
      if (!response.ok) throw new Error("车型交付 " + response.status);
      return response.json();
    }
    const [tasks, rows] = await Promise.all([read("tasks"), read("rows")]);
    for (const task of tasks) {
      for (const photo of task.images) {
        const item = {...photo, task:task.id, category:task.category, model:task.model};
        if (task.category === "俄罗斯") addDelivery(deliveryDimensions, photo.dimension, item);
        else addDelivery(deliveryModels, deliveryKey(task.make, task.model), item);
      }
    }
    for (const row of rows) {
      for (const [, dimension] of row.configs) {
        for (const photo of row.studio_images || []) {
          addDelivery(deliveryDimensions, dimension, {...photo, task:row.id, dimension:row.id, category:"俄罗斯", model:row.fields["车型"]});
        }
      }
    }
  }
  function deliveryImages(record) {
    const matches = new Map();
    for (const ref of evolutionRefs(record)) {
      const values = ref.values || {};
      const exact = deliveryDimensions.get(values["DIMENSION-ID"]) || [];
      const years = String(values.YEAR || ref.year || "").match(/\d{4}/g) || [];
      const candidates = deliveryModels.get(deliveryKey(ref.make, ref.model)) || [];
      const cab = s => deliveryKey(s).replace(/\s*cab$/, "").replace(/^regular$/, "reg").replace(/^extended$/, "ext");
      const compatible = photo => {
        const span = String(photo.year || "").match(/\d{4}/g);
        if (!years.length || !span || years[0] > span.at(-1) || years.at(-1) < span[0]) return false;
        if (photo.category !== "皮卡") return true;
        const beds = String(photo.bed || "").match(/\d+(?:\.\d+)?/g)?.map(Number);
        return cab(values.CAB) && cab(values.CAB) === cab(photo.cab) && beds?.length &&
          Number(values.BED) >= Math.min(...beds) - 0.051 && Number(values.BED) <= Math.max(...beds) + 0.051;
      };
      for (const photo of [...exact, ...candidates.filter(compatible)]) matches.set(photo.sha, photo);
    }
    return [...matches.values()];
  }
  function deliverySection(record) {
    const photos = deliveryImages(record);
    if (!photos.length) return "";
    return '<section class="vehicle-detail-section"><h3>车型交付效果图</h3><div class="delivery-images">' + photos.map(photo => {
      const query = new URLSearchParams({task:photo.task, dim:photo.dimension, category:photo.category, model:photo.model, images:"effect"});
      const label = [photo.model, photo.year, photo.cab, photo.bed, photo.view].filter(Boolean).join(" · ");
      return `<a href="/ru-delivery/gallery?${escapeHtml(query.toString())}"><img loading="lazy" src="/ru-delivery/thumb/${photo.sha}" alt="${escapeHtml(label)}">${escapeHtml(label)} ↗</a>`;
    }).join("") + "</div></section>";
  }
  function resultCellMarkup(record, column) {
    const value = tableColumnValue(record, column.key);
    const potential = sameColumn(column.key, "市场潜力");
    if (potential || isSalesTotalColumn(column.key)) {
      const total = modelMetricsByRecord.get(record)?.[column.key];
      const unit = potential ? "分" : "辆";
      const title = `当前记录 / 车型合计：${value || "—"} / ${total ?? "—"} ${unit}`;
      return `<td class="sales-total-cell${potential ? " potential-cell" : ""}" title="${escapeHtml(title)}">${metricMarkup(modelMetricText(record, column.key), column.key)}</td>`;
    }
    if (column.dimension) {
      return dimensionCell(column, value, recordSources(record).length ? "来源车型最大值" : "实车尺寸");
    }
    if (column.size) return `<td class="fitment-cell">${fitmentCell(record)}</td>`;
    if (sameColumn(column.key, "SHAPE") && value) {
      return `<td class="shape-cell" tabindex="0" data-shape="${escapeHtml(value)}" aria-label="${escapeHtml(shapeText(value))}"><span>${escapeHtml(shapeText(value))}</span></td>`;
    }
    const vehicleField = ["MAKE", "MODEL", "版本", "TYPE", "YEAR", "CAB", "BED", "BED-TYPE", "销量合计"].some((key) => sameColumn(column.key, key));
    const compact = ["MAKE","MODEL","版本"].includes(column.key);
    const vehicleAttrs = vehicleField ? ' class="vehicle-detail-cell"' : "";
    const photo = sameColumn(column.key, "MODEL") ? deliveryImages(record)[0] : null;
    const mark = photo ? `<button type="button" class="delivery-mark" data-photo="${escapeHtml(photo.sha)}" aria-label="预览车型图片">图</button>` : "";
    return `<td title="${escapeHtml(value || "")}"${sameColumn(column.key, "MODEL") ? " data-model-cell" : ""}${vehicleAttrs}>${compact ? `<span class="identity-label" title="${escapeHtml(value || "")}">${escapeHtml(value || "")}</span>` : escapeHtml(value || "")}${mark}</td>`;
  }

  function sizeHeaderLabelMarkup(column) {
    if (column.size) return `<div class="fitment-heading"><abbr title="${window.SizeViewerRules.FITMENT_ZONES.map(zone => zone.label).join("；")}。色带仅表达长度关系。">尺码适配</abbr> <button type="button" data-size-open-filter="SIZE" data-fit-filter aria-expanded="${["SIZE","长度余量"].includes(searchState.openFilter)}">筛选${["SIZE","长度余量"].some(k => hasColumnFilterValue(searchState.columnFilters[k])) ? " ●" : ""}</button></div>`;
    const isFiltered = hasColumnFilterValue(searchState.columnFilters[column.key]);
    const isOpen = searchState.openFilter === column.key;
    const sortState = headerSortState(column.key);
    const sortHint = sortState === "asc" ? "当前升序，点击改为降序" : sortState === "desc" ? "当前降序，点击取消排序" : "点击升序排序";
    return `
      <div class="th-label th-header-control${isFiltered ? " is-filtered" : ""}${sortState !== "none" ? " is-sorted" : ""}">
        <button class="th-sort-button sort-${escapeHtml(sortState)}" type="button" data-size-sort-toggle="${escapeHtml(column.key)}" aria-label="${escapeHtml(column.label)}：${sortHint}" title="${escapeHtml(sortHint)}">
          <span class="th-text">${escapeHtml(column.label)}</span><span class="th-sort-icon" aria-hidden="true"></span>
        </button>
        <button class="th-filter-button${isFiltered ? " is-filtered" : ""}${isOpen ? " is-open" : ""}" type="button" data-size-open-filter="${escapeHtml(column.key)}" aria-expanded="${isOpen ? "true" : "false"}" aria-label="筛选 ${escapeHtml(column.label)}" title="${isFiltered ? "已筛选，点击修改" : "筛选"} ${escapeHtml(column.label)}">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12l-4.6 5.4v4.4l-2.8 1.4V8.4z"/></svg>
        </button>
      </div>
    `;
  }

  function headerSortState(key) {
    return sameColumn(searchState.sortField, key) ? searchState.sortDirection : "none";
  }

  function sizeHeaderFilterMarkup(column, tableColumns) {
    if (column.size && searchState.openFilter === "长度余量") return sizeHeaderFilterMarkup({ key: "长度余量", alignRight: true }, tableColumns);
    if (searchState.openFilter !== column.key) return "";
    const key = escapeHtml(column.key);
    const sortState = sameColumn(filterDraft.sortField, column.key) ? filterDraft.sortDirection : "none";
    const sortButton = (direction, label) => `<button type="button" class="filter-pop-sort-button${sortState === direction ? " is-active" : ""}" data-size-sort-set="${key}" data-sort-direction="${direction}">${label}</button>`;
    const fitTabs = ["SIZE","长度余量"].includes(column.key) ? `<div class="fit-filter-tabs" role="group" aria-label="筛选条件">${["SIZE","长度余量"].map(k => `<button type="button" data-size-open-filter="${k}" aria-pressed="${k === column.key}" ${k === column.key ? "disabled" : ""}>${k === "SIZE" ? "尺码" : "余量（" + searchState.dimensionUnit.toUpperCase() + "）"}</button>`).join("")}</div>` : "";
    const sortRow = `${fitTabs}
      <div class="filter-pop-section filter-pop-sort" role="group" aria-label="排序">
        ${sortButton("asc", "↑ 升序")}${sortButton("desc", "↓ 降序")}
        <button type="button" class="filter-pop-sort-button" data-size-sort-set="${key}" data-sort-direction=""${sortState === "none" ? " disabled" : ""}>不排序</button>
      </div>`;
    const isFiltered = hasColumnFilterValue(draftValue(column.key));
    const clearButton = `<button type="button" class="filter-pop-link" data-filter-clear="${key}"${isFiltered ? "" : " disabled"}>清除筛选</button>`;
    const footer = `<div class="filter-confirm-actions"><button type="button" data-filter-cancel>取消</button><button type="button" data-filter-apply>确定</button></div>`;
    const align = column.alignRight ? " align-right" : "";
    if (isRangeFilterColumn(column.key)) {
      const value = typeof draftValue(column.key) === "object" ? draftValue(column.key) : {};
      return `
        <div class="header-filter-popover${align}" role="dialog" aria-label="${key} 排序与筛选">
          ${sortRow}
          <div class="filter-pop-section">
            <div class="filter-pop-title"><span>数值范围${isSalesTotalColumn(column.key) ? "（辆）" : ""}（含边界）</span>${clearButton}</div>
            <div class="range-inputs">
              <input type="number" step="${sameColumn(column.key, "市场潜力") ? "any" : "0.1"}" data-size-range-filter="${key}" data-range-side="min" value="${escapeHtml(value.min || "")}" placeholder="最小" aria-label="最小值">
              <input type="number" step="${sameColumn(column.key, "市场潜力") ? "any" : "0.1"}" data-size-range-filter="${key}" data-range-side="max" value="${escapeHtml(value.max || "")}" placeholder="最大" aria-label="最大值">
            </div>
          </div>
          ${footer}
        </div>
      `;
    }
    const selected = arrayFilterValue(draftValue(column.key));
    const options = sizeFilterOptions(column, tableColumns).filter((option) => option.value);
    const query = searchState.filterSearch.trim().toLowerCase();
    const matchesQuery = (option) => !query || option.label.toLowerCase().includes(query);
    return `
      <div class="header-filter-popover${align}" role="dialog" aria-label="${key} 排序与筛选">
        ${sortRow}
        <div class="filter-pop-section">
          <div class="filter-pop-title"><span data-filter-count>${selected.length ? `已选 ${formatCount(selected.length)} 项` : `共 ${formatCount(options.length)} 项`}</span>${clearButton}</div>
          <input class="filter-pop-search" type="search" data-filter-search="${key}" value="${escapeHtml(searchState.filterSearch)}" placeholder="搜索选项" autocomplete="off" aria-label="搜索 ${key} 选项">
          <div class="header-option-scroll">
            ${options.map((option) => `
              <label class="header-multi-option"${matchesQuery(option) ? "" : " hidden"}>
                <input type="checkbox" data-size-multi-filter="${key}" value="${escapeHtml(option.value)}"${selected.includes(option.value) ? " checked" : ""}>
                <span>${escapeHtml(option.label)}</span><em>${option.count ? formatCount(option.count) : ""}</em>
              </label>
            `).join("")}
            <div class="filter-pop-empty"${options.some(matchesQuery) ? " hidden" : ""}>没有匹配的选项</div>
          </div>
          <div class="filter-pop-actions">
            <button type="button" class="filter-pop-link" data-filter-select-visible="${key}">选中可见项</button>
            <button type="button" class="filter-pop-link" data-filter-invert="${key}">反选可见项</button>
          </div>
        </div>
        ${footer}
      </div>
    `;
  }

  function sizeFilterOptions(column, tableColumns) {
    const currentValue = searchState.columnFilters[column.key] || "";
    const records = getSearchMatchesIgnoringColumn(column.key);
    const counts = new Map();
    records.forEach((record) => uniqueInOrder(sizeColumnFilterValues(record, column.key)).forEach((value) => {
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    }));
    const values = sortedSizeFilterValues(column.key, [...counts.keys()]);
    const allLabel = `All ${column.label}`;
    const options = [{ value: "", label: allLabel }, ...values.map((value) => ({
      value,
      label: sameColumn(column.key, "SOURCE") ? sourceLabel(value) : value,
      count: counts.get(value)
    }))];
    arrayFilterValue(currentValue).forEach((selectedValue) => {
      if (!values.includes(selectedValue)) {
        options.push({
          value: selectedValue,
          label: sameColumn(column.key, "SOURCE") ? sourceLabel(selectedValue) : selectedValue
        });
      }
    });
    return options;
  }

  function sortedSizeFilterValues(key, values) {
    if (sameColumn(key, "YEAR")) {
      return [...values].sort((left, right) => Number(right) - Number(left));
    }
    if (isSizeColumn(key)) {
      return [...values].sort(compareSizeValues);
    }
    if (sameColumn(key, "BED")) {
      return [...values].sort(compareBedValues);
    }
    if (isRangeFilterColumn(key)) {
      return [...values].sort(compareValues);
    }
    return values;
  }

  function getSearchMatchesIgnoringColumn(ignoredKey) {
    const saved = searchState.columnFilters[ignoredKey];
    delete searchState.columnFilters[ignoredKey];
    const records = getSearchMatches();
    if (saved) {
      searchState.columnFilters[ignoredKey] = saved;
    }
    return records;
  }

  function updateActiveFilterChips() {
    const chips = app.querySelector(".active-filter-chips");
    if (!chips) return;
    const primaryFilters = [
      ["source", "SOURCE", searchState.selectedSource ? sourceLabel(searchState.selectedSource) : ""],
      ["make", "MAKE", searchState.selectedMake],
      ["model", "MODEL", searchState.selectedModel],
      ["year", "YEAR", searchState.selectedYear],
      ["construct", filterConfig("construct").label, searchState.selectedConstruct],
      ["cab", filterConfig("cab").label, searchState.selectedCab],
      ["bed", filterConfig("bed").label, searchState.selectedBed]
    ].filter(([, , value]) => value).map(([key, label, value]) => ({ kind: "primary", key, label, value }));
    const columnFilters = Object.entries(searchState.columnFilters)
      .filter(([, value]) => hasColumnFilterValue(value))
      .map(([key, value]) => {
        const label = columnFilterChipValue(key, value);
        return { kind: "column", key, label: key, value: label };
      });
    const items = [...primaryFilters, ...columnFilters];
    chips.innerHTML = items.map((item) => (
      `<button class="filter-chip" type="button" data-filter-chip-kind="${escapeHtml(item.kind)}" data-filter-chip-key="${escapeHtml(item.key)}" title="取消 ${escapeHtml(item.label)} 筛选"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.value)}</span><em aria-hidden="true">×</em></button>`
    )).join("");
  }

  function bindActiveFilterChips() {
    app.querySelectorAll("[data-filter-chip-kind]").forEach((chip) => {
      if (chip.dataset.bound === "true") return;
      chip.dataset.bound = "true";
      chip.addEventListener("click", () => {
        const primaryKey = chip.dataset.filterChipKind === "primary" ? chip.dataset.filterChipKey : "";
        if (chip.dataset.filterChipKind === "column") {
          delete searchState.columnFilters[chip.dataset.filterChipKey];
        } else {
          clearPrimaryFilter(chip.dataset.filterChipKey);
        }
        searchState.resultPage = 1;
        if ((primaryKey === "source" || primaryKey === "make") && viewConfig.match_sources?.length) {
          searchState.scopeKey = "";
          loadSearchIndex(currentSearchDirectories());
          return;
        }
        updateSearchControls();
        updateSearchResults();
      });
    });
  }

  function clearPrimaryFilter(key) {
    if (key === "source") {
      searchState.selectedSource = defaultSourceFilter();
      searchState.selectedMake = "";
      searchState.selectedModel = "";
      searchState.selectedYear = "";
      searchState.selectedConstruct = "";
      searchState.selectedCab = "";
      searchState.selectedBed = "";
    } else if (key === "make") {
      searchState.selectedMake = "";
      searchState.selectedModel = "";
      searchState.selectedYear = "";
      searchState.selectedConstruct = "";
      searchState.selectedCab = "";
      searchState.selectedBed = "";
    } else if (key === "model") {
      searchState.selectedModel = "";
      searchState.selectedYear = "";
      searchState.selectedConstruct = "";
      searchState.selectedCab = "";
      searchState.selectedBed = "";
    } else if (key === "year") {
      searchState.selectedYear = "";
      searchState.selectedConstruct = "";
      searchState.selectedCab = "";
      searchState.selectedBed = "";
    } else if (key === "construct") {
      searchState.selectedConstruct = "";
      searchState.selectedCab = "";
      searchState.selectedBed = "";
    } else if (key === "cab") {
      searchState.selectedCab = "";
      searchState.selectedBed = "";
    } else if (key === "bed") {
      searchState.selectedBed = "";
    }
  }

  function bindSizeTableFilters() {
    app.querySelectorAll("[data-result-limit]").forEach((control) => {
      if (control.dataset.bound === "true") return;
      control.dataset.bound = "true";
      control.addEventListener("change", () => {
        searchState.resultLimit = Math.min(maxResultPageSize, Math.max(1, Number(control.value) || 50));
        searchState.resultPage = 1;
        searchState.resetResultScroll = true;
        updateSearchResults();
      });
    });
    app.querySelectorAll("[data-result-page]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", () => {
        const maxPage = Number(button.dataset.maxPage || "1");
        const direction = button.dataset.resultPage === "next" ? 1 : -1;
        searchState.resultPage = Math.min(maxPage, Math.max(1, searchState.resultPage + direction));
        searchState.resetResultScroll = true;
        updateSearchResults();
      });
    });
  }

  // Only the confirmation action copies these edits into the table state.
  let filterDraft = { filters: {} };

  function draftValue(key) {
    return Object.hasOwn(filterDraft.filters, key) ? filterDraft.filters[key] : searchState.columnFilters[key];
  }

  function applyHeaderFilter() {
    for (const [key, value] of Object.entries(filterDraft.filters)) {
      if (hasColumnFilterValue(value)) searchState.columnFilters[key] = value;
      else delete searchState.columnFilters[key];
    }
    searchState.sortField = filterDraft.sortField;
    searchState.sortDirection = filterDraft.sortDirection;
    searchState.resultPage = 1;
    searchState.resetResultScroll = true;
    closeHeaderFilter(true);
  }

  function hasColumnFilterValue(value) {
    if (Array.isArray(value)) return value.length > 0;
    if (value && typeof value === "object") return Boolean(value.min || value.max);
    return Boolean(value);
  }

  function arrayFilterValue(value) {
    return Array.isArray(value) ? value : (value ? [value] : []);
  }

  function columnFilterChipValue(key, value) {
    if (Array.isArray(value)) {
      const shown = value.slice(0, 4).join(", ");
      return value.length > 4 ? `${shown} +${value.length - 4}` : shown;
    }
    if (value && typeof value === "object") {
      return `${value.min || "-∞"} - ${value.max || "+∞"}`;
    }
    return sameColumn(key, "SOURCE") ? sourceLabel(value) : value;
  }

  function bindSizeHeaderFilterPopovers() {
    app.querySelectorAll("[data-size-open-filter]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const key = button.dataset.sizeOpenFilter;
        searchState.filterSearch = "";
        const closing = searchState.openFilter === key || (button.hasAttribute("data-fit-filter") && searchState.openFilter === "长度余量");
        if (!button.closest(".fit-filter-tabs")) {
          filterDraft = { filters: {}, sortField: searchState.sortField, sortDirection: searchState.sortDirection };
        }
        searchState.openFilter = closing ? "" : key;
        updateSearchResults();
        if (searchState.openFilter) {
          app.querySelector(".header-filter-popover .filter-pop-search, .header-filter-popover input[data-range-side='min']")?.focus({ preventScroll: true });
        }
      });
    });
    app.querySelectorAll("[data-size-sort-toggle]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        cycleHeaderSort(button.dataset.sizeSortToggle);
      });
    });
    app.querySelectorAll("[data-size-sort-set]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", () => {
        const direction = button.dataset.sortDirection;
        filterDraft.sortField = direction ? button.dataset.sizeSortSet : "";
        filterDraft.sortDirection = direction || "asc";
        updateSearchResults();
      });
    });
    app.querySelectorAll("[data-filter-search]").forEach((input) => {
      if (input.dataset.bound === "true") return;
      input.dataset.bound = "true";
      // 只在弹层内显示/隐藏选项，不重绘表格，输入不丢焦点
      input.addEventListener("input", () => {
        searchState.filterSearch = input.value;
        const query = input.value.trim().toLowerCase();
        const popover = input.closest(".header-filter-popover");
        let shown = 0;
        popover.querySelectorAll(".header-multi-option").forEach((option) => {
          const visible = !query || option.querySelector("span").textContent.toLowerCase().includes(query);
          option.hidden = !visible;
          if (visible) shown += 1;
        });
        popover.querySelector(".filter-pop-empty").hidden = shown > 0;
      });
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        applyHeaderFilter();
      });
    });
    const pop = app.querySelector(".header-filter-popover");
    if (!pop || pop.dataset.editBound) return;
    pop.dataset.editBound = "true";
    const key = searchState.openFilter;
    const boxes = Array.from(pop.querySelectorAll("[data-size-multi-filter]"));
    const ranges = Array.from(pop.querySelectorAll("[data-size-range-filter]"));
    const saveEdits = () => {
      const value = ranges.length
        ? Object.fromEntries(ranges.map(input => [input.dataset.rangeSide, input.value]))
        : boxes.filter(box => box.checked).map(box => box.value);
      filterDraft.filters[key] = value;
      pop.querySelector("[data-filter-clear]").disabled = !hasColumnFilterValue(value);
      const count = pop.querySelector("[data-filter-count]");
      if (count) count.textContent = value.length ? `已选 ${formatCount(value.length)} 项` : `共 ${formatCount(boxes.length)} 项`;
    };
    pop.addEventListener("change", event => {
      if (event.target.matches("[data-size-multi-filter]")) saveEdits();
    });
    pop.addEventListener("input", event => {
      if (event.target.matches("[data-size-range-filter]")) saveEdits();
    });
    pop.addEventListener("keydown", event => {
      if (event.key === "Enter" && event.target.matches("[data-size-range-filter]")) {
        event.preventDefault();
        applyHeaderFilter();
      }
    });
    pop.querySelector("[data-filter-clear]").onclick = () => {
      boxes.forEach(box => box.checked = false);
      ranges.forEach(input => input.value = "");
      saveEdits();
    };
    pop.querySelectorAll("[data-filter-select-visible], [data-filter-invert]").forEach(button => {
      button.onclick = () => {
        for (const box of boxes) {
          if (!box.closest("label").hidden) box.checked = button.hasAttribute("data-filter-invert") ? !box.checked : true;
        }
        saveEdits();
      };
    });
    pop.querySelector("[data-filter-apply]").onclick = applyHeaderFilter;
    pop.querySelector("[data-filter-cancel]").onclick = () => closeHeaderFilter(true);
  }

  function closeHeaderFilter(restoreFocus = false) {
    if (!searchState.openFilter) return;
    const key = searchState.openFilter === "长度余量" ? "SIZE" : searchState.openFilter;
    searchState.openFilter = "";
    searchState.filterSearch = "";
    filterDraft = { filters: {} };
    updateSearchResults();
    if (restoreFocus) app.querySelector(`[data-size-open-filter="${cssEscape(key)}"]`)?.focus({ preventScroll: true });
  }

  function cycleHeaderSort(key) {
    if (!sameColumn(searchState.sortField, key)) {
      searchState.sortField = key;
      searchState.sortDirection = "asc";
    } else if (searchState.sortDirection === "asc") {
      searchState.sortDirection = "desc";
    } else {
      searchState.sortField = "";
      searchState.sortDirection = "asc";
    }
    searchState.resultPage = 1;
    searchState.openFilter = "";
    updateSearchResults();
  }

  function cancelHeaderFilterClose() {
    if (headerFilterCloseTimer) {
      window.clearTimeout(headerFilterCloseTimer);
      headerFilterCloseTimer = 0;
    }
    app.querySelectorAll(".header-filter-popover.is-closing").forEach((popover) => popover.classList.remove("is-closing"));
  }

  function bindSizeLinkedRows() {
    app.querySelectorAll("[data-vehicle-detail]").forEach((row) => {
      row.addEventListener("click", (event) => {
        const button = event.target.closest("[data-detail-open]");
        if (button) { event.preventDefault(); event.stopPropagation(); }
        else if (event.target.closest("button, input, a, select, summary")) return;
        openVehicleDetail(detailRecords[Number(row.dataset.vehicleDetail)], button || row);
      });
      row.addEventListener("keydown", (event) => {
        if (event.target !== row || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        event.stopPropagation();
        openVehicleDetail(detailRecords[Number(row.dataset.vehicleDetail)], row);
      });
    });
  }

  let detailRecords = [];
  let vehicleDialog;
  let activeDetailRow;
  function detailRecordAttrs(record) {
    return `data-vehicle-detail="${detailRecords.push(record) - 1}"`;
  }

  const detailHistoryDimensions = [["车长", "lengthMm"], ["车宽", "widthMm"], ["车高", "heightMm"]];

  function detailHistoryMarkup(records, anchors, format, showModel, highlightCurrent) {
    if (!records.length) return "";
    const groups = new Map();
    for (const record of records) {
      const structure = [record.type || (record.kind === "pick" ? "皮卡" : "结构待核"), record.cab, record.bed && `货斗 ${record.bed}`].filter(Boolean).join(" · ");
      if (!groups.has(structure)) groups.set(structure, []);
      for (const interval of record.intervals) {
        groups.get(structure).push({record, ...interval, selected:anchors.has(record.recordKey)});
      }
    }
    const ordered = [...groups].sort((a,b) => Number(b[1].some(x=>x.selected)) - Number(a[1].some(x=>x.selected)) || a[0].localeCompare(b[0]));
    return ordered.map(([structure, entries]) => {
      const spans = [];
      for (const entry of entries.sort((a,b) => a.startYear-b.startYear || a.endYear-b.endYear)) {
        const r = entry.record;
        const config = [r.version, r.generation, r.seats && `${r.seats} 座`].filter(Boolean).join(" · ");
        const key = JSON.stringify([config, r.lengthMm, r.widthMm, r.heightMm, entry.selected]);
        const last = spans[spans.length-1];
        if (last && last.key === key && last.endYear + 1 === entry.startYear) last.endYear = entry.endYear;
        else spans.push({...entry, config, key});
      }
      const caption = [showModel && `${records[0].make} ${records[0].model}`, structure].filter(Boolean).join(" · ");
      const first = Math.min(...spans.map(s => s.startYear));
      const last = Math.max(...spans.map(s => s.endYear));
      const x = year => first === last ? 231 : 60 + 342 * (year - first) / (last - first);
      const graphs = detailHistoryDimensions.map(([label, field]) => {
        const samples = spans.filter(s => Number.isFinite(s.record[field]));
        if (!samples.length) return "";
        const ranges = [];
        for (const span of samples.filter(s => s.selected)) {
          const prior = ranges.at(-1);
          if (prior && span.startYear <= prior.end + 1) prior.end = Math.max(prior.end, span.endYear);
          else ranges.push({start:span.startYear, end:span.endYear});
        }
        const focusYears = ranges.map(r => r.start === r.end ? r.start : `${r.start}–${r.end}`).join("、");
        const bands = ranges.map(r => {
          const pad = first === last ? 6 : Math.min(5, 114 / (last - first));
          const left = x(r.start) - pad, right = x(r.end) + pad;
          return `<g class="history-focus-band" aria-hidden="true"><rect x="${left}" y="5" width="${right-left}" height="73"/><path d="M${left} 74v4H${right}v-4"/></g>`;
        }).join("");
        const values = samples.map(s => s.record[field]);
        const low = Math.min(...values), high = Math.max(...values);
        const y = value => low === high ? 42 : 68 - 52 * (value - low) / (high - low);
        const grid = [...new Set([low, high])].map(v =>
          `<line class="history-grid" x1="56" x2="405" y1="${y(v)}" y2="${y(v)}"/><text x="48" y="${y(v)+4}" text-anchor="end">${escapeHtml(format.measurement(v))}</text>`).join("");
        const previous = new Map();
        const points = new Map();
        const marks = samples.map(s => {
          const v = s.record[field], yy = y(v);
          const key = JSON.stringify([s.record.version,s.record.seats]);
          const prev = previous.get(key);
          previous.set(key, s);
          const line = prev && prev.endYear + 1 === s.startYear &&
            !samples.some(other => other !== s && other !== prev && other.record.version === s.record.version &&
              other.record.seats === s.record.seats && other.startYear <= s.startYear && other.endYear >= prev.endYear)
            ? `M${x(prev.endYear)} ${y(prev.record[field])}L${x(s.startYear)} ${yy}` : "";
          const years = s.startYear === s.endYear ? s.startYear : `${s.startYear}–${s.endYear}`;
          const current = highlightCurrent && s.selected;
          const description = [`${years} 年`, s.config, `${label} ${format.measurement(v)} ${format.unit}`, current && "当前记录"].filter(Boolean).join(" · ");
          const start = x(s.startYear), end = x(s.endYear);
          const position = s.startYear + "|" + v;
          if (!points.has(position)) points.set(position, {index:points.size, x:start, y:yy, descriptions:new Set()});
          points.get(position).descriptions.add(description);
          const outline = current && start < end
            ? `<rect class="history-range-outline" x="${start}" y="${yy-2.5}" width="${end-start}" height="5" rx="2.5"/>` : "";
          return `<g class="history-mark${current ? " is-current" : ""}"><title>${escapeHtml(description)}</title><path d="${line}M${start} ${yy}H${end}"/>${outline}<circle cx="${start}" cy="${yy}" r="${current ? 4 : 2.5}"/></g>`;
        }).join("");
        const hits = [...points.values()].map(point =>
          `<circle class="history-hit" data-history-point="${point.index}" tabindex="0" role="button" aria-label="${escapeHtml([...point.descriptions].join("\n"))}" cx="${point.x}" cy="${point.y}" r="9"/>`).join("");
        const years = [...new Set([first,...(last-first >= 8 ? [Math.round((first+last)/2)] : []),last])];
        const ticks = years.map(year => `<text x="${x(year)}" y="93" text-anchor="middle">${year}</text>`).join("");
        const occupied = [];
        const labeled = new Set();
        const pointLabels = [...samples].sort((a,b)=>Number(b.selected)-Number(a.selected)).map(s => {
          const point = points.get(s.startYear + "|" + s.record[field]);
          if (labeled.has(point.index)) return "";
          const value = format.measurement(s.record[field]);
          const half = Math.max(11,String(value).length*3.5);
          const cx = Math.min(424-half,Math.max(52+half,x(s.startYear)));
          const cy = y(s.record[field]);
          for (const dy of [-8,17,-21,30]) {
            const baseline = cy+dy;
            if (baseline < 10 || baseline > 80) continue;
            if (occupied.some(p=>Math.abs(p.x-cx)<p.half+half+3 && Math.abs(p.y-baseline)<13)) continue;
            occupied.push({x:cx,y:baseline,half});
            labeled.add(point.index);
            return `<text class="history-point-value" data-history-label="${point.index}" x="${cx}" y="${baseline}" text-anchor="middle">${escapeHtml(value)}</text>`;
          }
          return "";
        }).join("");
        return `<figure data-history-col="${field}"><figcaption><b>${label}</b>${focusYears ? `<span class="history-focus-key">重点年份 ${focusYears}</span>` : ""}</figcaption><svg viewBox="0 0 428 100" role="group" aria-label="${escapeHtml(caption)} ${label}，${first}–${last}">${bands}${grid}${marks}${ticks}${hits}${pointLabels}</svg><div class="history-tooltip" role="tooltip" hidden></div></figure>`;
      }).join("");
      return `<section class="history-curves"><h4>${escapeHtml(caption)}</h4>${graphs}</section>`;
    }).join("");
  }

  function bindHistoryPoints(body) {
    let activeTip;
    const selector = "[data-history-point], [data-history-label]";
    const hide = () => {
      if (activeTip) activeTip.hidden = true;
      activeTip = null;
    };
    const show = target => {
      const marker = target.closest(selector);
      if (!marker) return;
      const figure = marker.closest("figure");
      const index = marker.dataset.historyPoint ?? marker.dataset.historyLabel;
      const point = figure.querySelector(`[data-history-point="${index}"]`);
      hide();
      const tip = figure.querySelector(".history-tooltip");
      tip.textContent = point.getAttribute("aria-label");
      tip.hidden = false;
      activeTip = tip;
      const box = figure.getBoundingClientRect(), dot = point.getBoundingClientRect();
      const left = dot.left + dot.width / 2 - box.left - tip.offsetWidth / 2;
      tip.style.left = Math.max(4, Math.min(box.width - tip.offsetWidth - 4, left)) + "px";
      const above = dot.top - tip.offsetHeight - 4;
      const top = above >= body.closest(".vehicle-detail-body").getBoundingClientRect().top ? above : dot.bottom + 4;
      tip.style.top = top - box.top + "px";
    };
    for (const type of ["pointerover", "focusin"]) {
      body.addEventListener(type, event => show(event.target));
    }
    for (const type of ["pointerout", "focusout"]) {
      body.addEventListener(type, event => {
        if (event.target.closest(selector)) hide();
      });
    }
    body.onclick = event => event.target.closest(selector) ? show(event.target) : hide();
    body.onkeydown = event => {
      if (event.key === "Escape" && activeTip) {
        event.preventDefault();
        event.stopPropagation();
        hide();
      } else if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-history-point]")) {
        event.preventDefault();
        show(event.target);
      }
    };
  }

  async function renderDetailHistory(record, section, format) {
    const refs = evolutionRefs(record);
    const modelKeys = uniqueInOrder(refs.map(evolutionModelKey));
    const anchors = new Set(evolutionHistoryKeys(record));
    const body = section.querySelector("[data-detail-history-body]");
    try {
      const history = await loadEvolutionHistory(modelKeys);
      if (!section.isConnected) return;
      const records = evolutionData.dedupeRecords(history.records.map(item =>
        evolutionData.normalizeRecord(item, { source: recordSourceName(item), group: history.group })));
      const dated = records.filter(item => item.intervals.length && detailHistoryDimensions.some(([, field]) => item[field] !== null));
      const allYears = section.querySelector("[data-history-all]");
      const hasSelected = dated.some(item => anchors.has(item.recordKey));
      allYears.checked = true;
      allYears.disabled = !hasSelected;
      const render = () => {
        const visible = allYears.checked ? dated : dated.filter(item => anchors.has(item.recordKey));
        body.innerHTML = visible.length ? modelKeys.map(key =>
          detailHistoryMarkup(visible.filter(item => item.modelKey === key), anchors, format, modelKeys.length > 1, allYears.checked && hasSelected)).join("") :
          '<p class="detail-note">暂无可绘制的年份尺寸记录。</p>';
      };
      allYears.onchange = render;
      bindHistoryPoints(body);
      render();
      section.querySelector(".history-options").hidden = !dated.length;
    } catch {
      body.textContent = "尺寸历史加载失败。";
    } finally {
      body.removeAttribute("aria-busy");
    }
  }

  function openVehicleDetail(record, trigger, tab = "vehicle") {
    if (!record) return;
    if (!vehicleDialog) {
      vehicleDialog = document.createElement("dialog");
      vehicleDialog.className = "vehicle-detail-drawer";
      vehicleDialog.setAttribute("aria-labelledby", "vehicle-detail-title");
      document.body.appendChild(vehicleDialog);
      if ("closedBy" in vehicleDialog) {
        vehicleDialog.closedBy = "any";
      } else {
        const isBackdrop = event => {
          const box = vehicleDialog.getBoundingClientRect();
          return event.target === vehicleDialog && (event.clientX < box.left || event.clientX >= box.right);
        };
        let pressedBackdrop = false;
        vehicleDialog.addEventListener("pointerdown", event => { pressedBackdrop = isBackdrop(event); });
        vehicleDialog.addEventListener("pointercancel", () => { pressedBackdrop = false; });
        vehicleDialog.addEventListener("click", event => {
          if (pressedBackdrop && isBackdrop(event)) vehicleDialog.close();
          pressedBackdrop = false;
        });
      }
    }
    const detailMeasurement = value => {
      if (!cleanField(value) || !Number.isFinite(Number(value))) return "—";
      const factor = {mm:1,cm:.1,in:1/25.4}[searchState.dimensionUnit] || 1;
      return String(Math.round(Number(value)*factor*10)/10);
    };
    const detailFormat = {measurement:detailMeasurement,unit:searchState.dimensionUnit.toUpperCase()};
    const sources = recordSources(record);
    const shape = resultColumnValue(record, "SHAPE") || unique(sources.map(s => cleanField(s.SHAPE)).filter(Boolean)).join(" / ");
    const reviewedIds = unique([record.values?.["DIMENSION-ID"], ...sources.map(s => s["DIMENSION-ID"])].filter(id => id && shapeReviews[id]));
    const reviewNotes = reviewedIds.map(id => {
      const review = shapeReviews[id];
      const status = {CONFLICT: "年款或车身记录有冲突，仅供参考", PROBABLE: "有对应样车资料", INFERRED: "按车系或结构推定"}[review.status];
      const alternates = review.alternates.length ? " · 其他可能车形 " + review.alternates.join("、") : "";
      const link = /^https?:\/\//.test(review.source) ? ` · <a href="${escapeHtml(review.source)}" target="_blank" rel="noopener noreferrer">查看来源</a>` : "";
      return `<p class="detail-note">${escapeHtml(review.year + " · " + status + alternates)}${link}</p>`;
    });
    const fit = fitmentForRecord(record);
    const code = cleanField(resultColumnValue(record,"CODE"));
    const fields = ["TYPE", "版本", ...(record.tableVersion !== undefined ? ["代际"] : []), "YEAR", "CAB", "BED", "BED-TYPE", ...(record.kind === "pick" ? ["车形", "前宽系数", "匹配车长-MM", "插片指数"] : []), "销量合计", "市场潜力"].map(key => {
      const raw = resultColumnValue(record,key);
      const label = key === "版本" && record.tableVersion !== undefined ? "完整版本" : key === "销量合计" ? "销量（辆）" : key;
      const metric = modelMetricColumns.includes(key);
      const value = metric ? modelMetricText(record, key, key === "销量合计" ? formatVehicleCount : formatPotential) : raw;
      return value && value !== "—" ? `<div><dt>${escapeHtml(label)}</dt><dd${metric ? ' title="当前记录 / 车型合计"' : ""}>${metric ? metricMarkup(value, key) : escapeHtml(value)}</dd></div>` : "";
    }).join("");
    const field = key => cleanField(record.values?.[key]);
    const familyDetails = field("车系") ? `<dl class="vehicle-detail-fields">${["车系","标准MODEL","车身形式","标准版本"].map(key => `<div><dt>${key}</dt><dd>${escapeHtml(field(key) || "—")}</dd></div>`).join("")}</dl>` : "";
    const basis = field("成员口径");
    const intervals = basis === "独立成员组合" ? unique(sources.map(s => s.MODEL)).map(model => {
      const covered = new Set(sources.filter(s => s.MODEL === model).flatMap(s => window.SizeViewerData.expandYears(s.YEAR)));
      const missing = window.SizeViewerData.expandYears(record.year).filter(y => !covered.has(y));
      return model + " · 实际年份 " + [...covered].sort().join("、") + (missing.length ? " · 仅区间扩张 " + missing.join("、") : "");
    }) : [];
    const rule = exactSizeRule(record);
    vehicleDialog.innerHTML = `<header class="vehicle-detail-head"><div><p>VEHICLE ATLAS / ${escapeHtml(recordSourceName(record))}</p><h2 id="vehicle-detail-title">${escapeHtml([record.make,record.model].filter(Boolean).join(" "))}</h2><span>${escapeHtml(record.year || resultColumnValue(record,"YEAR") || "车型记录")}${sources.length ? ` · ${sources.length} 条来源记录` : ""}</span>${code ? `<span class="detail-code">CODE <strong>${escapeHtml(code)}</strong></span>` : ""}</div><button type="button" data-detail-close aria-label="关闭车型详情" autofocus>×</button></header>
      <div class="detail-action-row"><nav class="vehicle-detail-tabs" aria-label="详情内容"><button data-detail-tab="vehicle" aria-pressed="${tab === "vehicle"}">车辆参数</button><button data-detail-tab="fitment" aria-pressed="${tab === "fitment"}">尺码对比</button>${evolutionOn() ? '<button type="button" data-detail-tab="analysis" data-detail-dashboard aria-pressed="false">车系分析</button>' : ""}</nav><details class="vehicle-other-actions"><summary>复制资料</summary><div>${[["车型信息",copyTextForRecord(record)],["长宽高",copyDimensionsForRecord(record)],["车型编码",resultColumnValue(record,"CODE")]].filter(([,value])=>value).map(([name,value])=>`<button type="button" data-copy-text="${escapeHtml(value)}">复制${name}</button>`).join("")}</div></details><span data-detail-status role="status"></span></div>
      <div class="vehicle-detail-body"><div data-detail-panel="vehicle" ${tab !== "vehicle" ? "hidden" : ""}>
        <div class="vehicle-dimensions">${["L-MM","W-MM","H-MM"].map((key,i)=>`<div><span>${["车长","车宽","车高"][i]} / ${searchState.dimensionUnit.toUpperCase()}</span><strong>${escapeHtml(detailMeasurement(resultColumnValue(record,key)))}</strong></div>`).join("")}</div>
        ${sources.length ? '<p class="detail-note">压缩记录的长、宽、高分别取来源记录最大值。</p>' : ""}
        ${evolutionOn() ? `<section class="vehicle-detail-section detail-history"><header><h3>历年尺寸 · ${detailFormat.unit}</h3><div class="history-options" hidden><label><input type="checkbox" aria-label="全年代" data-history-all>全年代</label><label><input type="checkbox" aria-label="车宽" data-history-width>车宽</label><label><input type="checkbox" aria-label="车高" data-history-height>车高</label></div></header><div data-detail-history-body aria-busy="true"><p class="detail-note">正在加载尺寸历史…</p></div></section>` : ""}
        <div data-detail-photos hidden></div>
        ${recordSourceName(record) === "US" && record.make === "Audi" && /^(A6|S6|RS6)(?:$|[ /])/.test(record.model) ? '<p><a href="us-a6-family.html">A6 车系、标准车型、车身与原始编码核对 ↗</a></p>' : ""}
        ${familyDetails}${basis ? `<p>${escapeHtml(basis)}</p>` : ""}${intervals.map(item => `<p>${escapeHtml(item)}</p>`).join("")}<dl class="vehicle-detail-fields">${fields}</dl>
        ${record.tableVersion !== undefined && /\bL\d{3,5}\s+W\d{3,5}\s+H\d{3,5}\b/i.test(resultColumnValue(record,"版本")) ? '<p class="detail-note">版本中的 L、W、H 分别表示车长、车宽、车高，单位为毫米。尺寸库用这组数值区分重名记录。</p>' : ""}
        <section class="vehicle-detail-section"><h3>车形 SHAPE</h3>${shape ? shapeMarkup(shape) : '<p class="detail-note">暂无车形信息</p>'}${unique(reviewNotes).join("")}</section>
      </div><div data-detail-panel="fitment" ${tab !== "fitment" ? "hidden" : ""}><div class="detail-fitment-title"><div><span>当前匹配</span><h3>${escapeHtml(fit.currentSize || "未匹配")}</h3></div><span>车长 ${escapeHtml(detailMeasurement(fit.length))} ${searchState.dimensionUnit.toUpperCase()}</span></div>${window.SizeViewerRules.fitmentDetailMarkup(fit,detailFormat)}${rule ? `<details class="detail-rule"><summary>查看当前尺码规则</summary>${sizeRuleMarkup({...rule, exact:true, size:fit.currentSize, rows:[rule.row], matchSizes:[rule.matchSize]})}</details>` : ""}</div>${evolutionOn() ? '<div data-detail-panel="analysis" hidden></div>' : ""}</div>
`;
    vehicleDialog.querySelector("[data-detail-close]").onclick = () => vehicleDialog.close();
    vehicleDialog.querySelectorAll("[data-detail-tab]").forEach(button => button.onclick = () => {
      vehicleDialog.querySelectorAll("[data-detail-tab]").forEach(b => b.setAttribute("aria-pressed", String(b === button)));
      vehicleDialog.querySelectorAll("[data-detail-panel]").forEach(panel => panel.hidden = panel.dataset.detailPanel !== button.dataset.detailTab);
      vehicleDialog.querySelector(".vehicle-other-actions").open = false;
      if (button.dataset.detailTab === "analysis") {
        const panel = vehicleDialog.querySelector('[data-detail-panel="analysis"]');
        if (!panel.firstChild) {
          const frame = document.createElement("iframe");
          frame.title = "车系分析";
          frame.src = dashboardHref(evolutionModelKey(record));
          panel.append(frame);
        }
      }
      vehicleDialog.querySelector(".vehicle-detail-body").scrollTop = 0;
    });
    vehicleDialog.querySelectorAll("[data-copy-text]").forEach(button => button.onclick = async () => {
      const status = vehicleDialog.querySelector("[data-detail-status]");
      try { await writeClipboardText(button.dataset.copyText); status.textContent = "已复制"; button.closest("details").open = false; }
      catch { status.textContent = "复制失败，请重试"; }
    });

    const row = trigger?.closest("[data-vehicle-detail]");
    if (row) {
      activeDetailRow?.classList.remove("is-active-detail");
      activeDetailRow = row;
      row.classList.add("is-active-detail");
    }
    vehicleDialog.onclose = () => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
    vehicleDialog.showModal();
    const photoSlot = vehicleDialog.querySelector("[data-detail-photos]");
    deliveryReady?.then(() => {
      if (!photoSlot.isConnected) return;
      const photos = deliverySection(record);
      if (photos) {
        photoSlot.innerHTML = photos;
        photoSlot.hidden = false;
      }
    });
    const history = vehicleDialog.querySelector(".detail-history");
    if (history) renderDetailHistory(record, history, detailFormat);
  }

  async function copyResultRow(row) {
    const text = cleanField(row.dataset.copyText);
    if (!text) return;
    try {
      await writeClipboardText(text);
      showCopyFeedback(row, `已复制：${text}`, true);
    } catch (error) {
      showCopyFeedback(row, "复制失败，请重试。", false);
    }
  }

  async function writeClipboardText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.left = "-9999px";
    document.body.appendChild(input);
    input.select();
    input.setSelectionRange(0, text.length);
    const copied = typeof document.execCommand === "function" && document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("Clipboard API is unavailable.");
  }

  function showCopyFeedback(row, message, succeeded) {
    const feedback = app.querySelector(".copy-feedback");
    if (!feedback) return;
    if (copyFeedbackTimer) window.clearTimeout(copyFeedbackTimer);
    app.querySelectorAll(".copyable-result-row.is-copied, .vehicle-copy-target.is-copied, .dimension-copy-target.is-copied").forEach((item) => item.classList.remove("is-copied"));
    row.classList.toggle("is-copied", succeeded);
    feedback.textContent = message;
    feedback.classList.toggle("is-error", !succeeded);
    feedback.classList.add("is-open");
    copyFeedbackTimer = window.setTimeout(() => {
      row.classList.remove("is-copied");
      feedback.classList.remove("is-open", "is-error");
      copyFeedbackTimer = 0;
    }, 1800);
  }

  function sizeColumnFilterValue(record, key) {
    if (key === "版本") return tableColumnValue(record, key);
    if (sameColumn(key, "SOURCE")) return sourceFilterValue(record);
    if (sameColumn(key, "MAKE")) return record.make;
    if (sameColumn(key, "MODEL")) return record.model || resultColumnValue(record, key);
    if (sameColumn(key, "YEAR")) return cleanField(resultColumnValue(record, key) || record.year);
    if (sameColumn(key, "CONST")) return configuredRecordValue(record, "const") || record.construct;
    if (sameColumn(key, "CAB")) return configuredRecordValue(record, "cab");
    if (sameColumn(key, "BED")) return configuredRecordValue(record, "bed");
    if (sameColumn(key, "TYPE")) return record.type || resultColumnValue(record, key);
    if (sameColumn(key, "SIZE")) return resultColumnValue(record, key) || "NULL";
    if (isDimensionColumn(key)) {
      return numericDisplayValue(dimensionDisplay(key, resultColumnValue(record, key)));
    }
    if (isLengthMarginColumn(key)) {
      // 与长宽高一致：按当前显示单位（MM/CM/IN）筛选，和表格里看到的数值相同
      return numericDisplayValue(lengthMarginDisplay(resultColumnValue(record, key)));
    }
    return resultColumnValue(record, key);
  }

  function sizeColumnFilterValues(record, key) {
    const value = sizeColumnFilterValue(record, key);
    if (!value) return [];
    if (isRangeFilterColumn(key) || isSizeColumn(key)) {
      return [value];
    }
    if (sameColumn(key, "YEAR")) {
      const years = Array.isArray(record.years) ? record.years.map((year) => String(year)) : [];
      return uniqueInOrder([...years, ...fieldAtomicValues(value)]);
    }
    return fieldAtomicValues(value);
  }

  function sourceFilterValue(record) {
    return cleanField(topSource(record.directory) || record.source) || "__missing__";
  }

  function sourceLabel(value) {
    return value === "__missing__" ? "未指定" : cleanField(value);
  }

  function sizeReferenceFor(value) {
    return sizeReferenceIndex.get(cleanField(value).toUpperCase());
  }

  function bindSizeReferenceHovers() {
    const cells = app.querySelectorAll("[data-size-ref]");
    if (!cells.length) return;
    const floating = ensureSizeReferenceFloating();
    cells.forEach((cell) => {
      const show = () => {
        const rule = cell.dataset.sizeRuleId
          ? exactSizeRuleFor(cell.dataset.sizeRuleId, cell.dataset.sizeSource, cell.dataset.sizeRef, cell.dataset.sizeMatch)
          : sizeRuleFor(cell.dataset.sizeRef, cell.dataset.sizeSource);
        const ref = rule ? null : sizeReferenceIndex.get(cell.dataset.sizeRef);
        if (!rule && !ref) return;
        floating.innerHTML = rule ? sizeRuleMarkup(rule) : sizeReferenceMarkup(cell.textContent, ref);
        floating.classList.add("is-open");
        positionSizeReferenceFloating(floating, cell.getBoundingClientRect());
      };
      cell.addEventListener("mouseenter", show);
      cell.addEventListener("focus", show);
      cell.addEventListener("mousemove", () => positionSizeReferenceFloating(floating, cell.getBoundingClientRect()));
      cell.addEventListener("mouseleave", () => floating.classList.remove("is-open"));
      cell.addEventListener("blur", () => floating.classList.remove("is-open"));
    });
  }

  // SHAPE 悬停：压缩记录覆盖多个车形时（A / B）逐个列出中文名与说明
  function bindShapeHovers() {
    const cells = app.querySelectorAll("[data-shape]");
    if (!cells.length) return;
    const floating = ensureSizeReferenceFloating();
    cells.forEach((cell) => {
      const show = () => {
        floating.innerHTML = shapeMarkup(cell.dataset.shape);
        floating.classList.add("is-open");
        positionSizeReferenceFloating(floating, cell.getBoundingClientRect());
      };
      cell.addEventListener("mouseenter", show);
      cell.addEventListener("focus", show);
      cell.addEventListener("mouseleave", () => floating.classList.remove("is-open"));
      cell.addEventListener("blur", () => floating.classList.remove("is-open"));
    });
  }

  function shapeText(value) {
    return String(value || "").split("/").map(cleanField).filter(Boolean).map(k => shapeLabels[k]?.label || k).join("／");
  }

  // Roof, rear opening and deck are the features that distinguish the cover profiles.
  // Side elevations share a wheel baseline so roof height and overhang remain comparable.
  const profiles = {
    STREAMLINE_CLASSIC: [25,92,8,"M4 35Q6 23 28 22Q45 3 61 5Q78 5 91 16L116 31Q121 36 111 40H8Z","M34 22Q48 6 59 8L62 21ZM64 8Q77 10 88 21H67Z","M8 30Q23 18 36 29M66 24V34M84 31Q99 23 113 33"],
    AMPHIBIOUS: [26,91,8,"M5 22L22 27L33 23H81L109 18L116 22L106 37L85 41H30L15 35Z","M36 23L32 9L34 8L39 23Z","M11 28Q54 42 110 25M47 25V18H51L55 25M70 24V18H75"],
    CHASSIS_CAB: [25,98,8,"M5 36V24L18 17L26 6H49V32H115V37H6Z","M21 20L29 9H43V20Z","M43 23V31M55 29H113M67 30V34M88 30V34"],
    SPECIAL_BODY: [25,95,8,"M4 37V24L16 17L24 7H44V30H49V13L65 6H98L112 16V35L103 38H5Z","M19 20L27 10H39V20Z","M53 17L69 10H96M66 15V28M74 15V28M104 18V30M45 33H55"],
    TRACTOR_CAB: [25,77,8,"M5 36L7 20L19 6H48L53 14V30H86L93 34V38H6Z","M12 21L23 10H42V21Z","M44 24V32M57 28H79L81 30H57M8 29H15"],
    ANTIQUE_CAR: [22,89,9,"M9 39V24H29L37 22V8L35 7V4Q53 1 72 6L75 10H71V27L87 24Q97 23 102 33L99 39H80L74 41H36L31 34H11Z","M41 9H65V24H41ZM68 10H70V20H68Z","M11 24V36M15 24V32M19 24V31M25 23V30M8 34Q19 19 31 30L39 38H70L78 30Q91 19 102 32M39 39H73M46 27V35H65V26"],
    FAT_FENDER: [25,91,8,"M4 37Q4 27 14 24Q22 19 41 18Q48 6 61 5Q76 3 87 14L99 22Q111 25 112 35Q111 41 100 41H14Q3 41 4 37Z","M47 18Q53 8 62 8L65 8V18ZM69 8Q78 8 86 18H69Z","M6 34Q13 20 25 21Q38 21 42 35Q46 39 56 38H76Q77 26 90 25Q104 24 110 36M45 22V33Q46 36 65 35L66 21M8 28L15 26M9 31L15 29"],
    FULL_SIZE_CLASSIC: [25,101,7,"M2 32L7 26L39 23L51 12L74 12L89 23L118 17L115 27L121 30L120 38L4 39Z","M44 23L54 14H62V23ZM65 14H73L84 23H65Z","M4 29H35M32 31L85 29L116 22M63 25V35M92 34Q103 29 110 35M2 36H13M112 34H121"],
    LOW_FASTBACK: [24,95,7,"M4 35Q9 27 34 25Q49 11 65 12Q82 13 107 27L115 30V38H6Z","M40 25Q53 13 65 15Q79 16 94 25Z","M70 17L75 25M40 28L43 34H71"],
    LOW_NOTCHBACK: [24,94,7,"M4 34L11 28L39 25L53 13H72L85 24H111L116 29V38H5Z","M45 25L55 15H70L80 24Z","M64 16V24M41 29L44 35H76M87 26H109"],
    SPORT_LIFTBACK: [23,89,7,"M5 35Q8 27 26 23L42 11Q52 6 66 10L94 20L105 22L102 27L108 32L104 39H5Z","M32 23L46 13Q56 10 65 13L84 21Z","M58 13L61 22M98 24L86 30M39 27L42 35H66"],
    STANDARD_SEDAN: [23,92,7,"M4 34L9 26L30 23L44 10H69L83 21L106 23L113 30V39H5Z","M35 23L46 13H55V22ZM59 13H68L78 21H59Z","M32 26L35 35H78L80 24M58 24V35"],
    COMPACT_HATCH: [23,71,7,"M7 33L12 25L24 21L37 9Q47 6 62 8L74 11L84 25V38H7Z","M29 21L39 11H49V22ZM53 11L66 12L73 22H53Z","M52 25V34M76 15L80 27M10 29H17"],
    TALL_BOX: [24,89,7,"M6 37L9 25L19 20L28 5Q29 3 37 3H91L99 7L102 39H6Z","M23 21L31 7H42V21ZM47 7H66V21H47ZM71 7H90L94 21H71Z","M45 24V35M70 24V35M97 19V31M12 26H18"],
    WAGON: [23,94,7,"M4 34L9 26L31 23L43 10L96 10L105 17L110 38H4Z","M36 23L45 13H55V23ZM59 13H75V23H59ZM79 13H95L100 22H79Z","M58 25V35M79 24L76 34M45 8H91"],
    SLOPED_CROSSOVER: [25,92,8,"M5 33L9 22L28 18L42 7Q53 2 67 5Q84 8 101 19L109 23V36L101 39H11Z","M32 19L46 9Q53 6 58 7V19ZM62 7Q79 10 92 18L63 20Z","M37 24L42 33H75L82 22M60 22V32"],
    BOXY_SUV: [23,91,9,"M4 36V21L25 18L31 5H94L102 9V39H5Z","M29 18L35 8H48V19ZM53 8H70V19H53ZM75 8H93V19H75Z","M6 26H14M48 22V33M72 22V34M96 12V29M35 3H89"],
    PICKUP: [24,98,8,"M3 36V24L9 20H29L39 6H62L69 21H115V38H4Z","M34 19L42 9H49V19ZM53 9H60L64 19H53Z","M68 22V35M73 23H110M51 22V34H38M5 26H14"]
  };
  function silhouette(shape) {
    const geometry = profiles[shape];
    if (!geometry) return '<svg class="shape-sketch" viewBox="0 0 126 52" aria-hidden="true"><rect x="24" y="9" width="78" height="33" rx="5" fill="none" stroke="currentColor" stroke-dasharray="4 3"/><text x="63" y="32" text-anchor="middle" fill="currentColor" font-size="18">?</text></svg>';
    const [front,rear,r,body,glass,trim] = geometry;
    const wheels = [front,rear].map(x => {
      const spokes = shape === "ANTIQUE_CAR" ? [0,45,90,135].map(deg =>
        `<path d="M${x-r+1} 38h${2*r-2}" transform="rotate(${deg} ${x} 38)"/>`).join("") : "";
      return `<circle cx="${x}" cy="38" r="${r}" fill="var(--t-panel,white)"/>${spokes}<circle cx="${x}" cy="38" r="${r*.45}" fill="currentColor" fill-opacity=".24"/>`;
    }).join("");
    return `<svg class="shape-sketch" viewBox="0 0 126 52" aria-hidden="true"><g stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round"><path d="${body}" fill="currentColor" fill-opacity=".16"/><path d="${glass}" fill="currentColor" fill-opacity=".34"/><path d="${trim}" fill="none" stroke-width="1"/>${wheels}</g></svg>`;
  }
  function shapeMarkup(value) {
    const shapes = value.split("/").map(cleanField).filter(Boolean);
    const items = shapes.map((shape) => {
      const info = shapeLabels[shape];
      return `<div class="shape-reference-item">${silhouette(info?.code || shape)}<strong>${escapeHtml(info?.label || shape)}</strong><p>${escapeHtml(info?.description || "暂无中文说明")}</p></div>`;
    }).join("");
    const note = shapes.length > 1 ? "该记录覆盖的年份含多种车形" : "车罩外形分类";
    return `<div class="size-reference-meta">车形 SHAPE</div>${items}<div class="shape-reference-note">${note}</div>`;
  }

  function sizeRefAttributes(record, value) {
    const key = cleanField(value).toUpperCase();
    const sourceName = recordSourceName(record);
    const exact = exactSizeRule(record);
    if (key && exact) {
      return {
        attr: ` data-size-ref="${escapeHtml(key)}" data-size-source="${escapeHtml(sourceName)}" data-size-rule-id="${escapeHtml(exact.ruleId)}" data-size-match="${escapeHtml(exact.matchSize)}"`,
        className: " size-cell-has-ref"
      };
    }
    // 该国别有规则时只用规则；没有规则数据（如规则文件缺失）才退回旧 size-ref 参考
    if (!key || !(sizeRuleFor(key, sourceName) || (!sizeRuleScope(sourceName).index && sizeReferenceFor(key)))) {
      return { attr: "", className: "" };
    }
    return { attr: ` data-size-ref="${escapeHtml(key)}" data-size-source="${escapeHtml(sourceName)}"`, className: " size-cell-has-ref" };
  }

  function recordSourceName(record) {
    return cleanField(topSource(record?.directory)) || cleanField(searchState.selectedSource);
  }

  function sizeRuleScope(sourceName) {
    return sizeRules.scope(sourceName);
  }

  function sizeRuleFor(value, sourceName) {
    return sizeRules.ruleFor(value, sourceName);
  }

  // 表格数据所依据的 A0 版本（压缩表清单的 a0_version）与尺码规则同版本时才按规则ID 精确解释（版本混用不作为有效匹配解释）；
  // 可视化历史（A0 全量分片）与压缩表同 A0 版本由站点校验保证
  function sizeRuleVersionsConsistent() {
    const origin = matchDataOrigins.get(configuredMatchPath());
    const versions = [origin?.a0_version || origin?.version, sizeRulesOrigin?.version];
    return versions.every(Boolean) && versions[0] === versions[1];
  }

  function exactSizeRule(record) {
    if (!cleanField(record?.values?.["规则ID"]) || !sizeRuleVersionsConsistent()) return null;
    return sizeRules.exactForRecord(record, recordSourceName(record));
  }

  function exactSizeRuleFor(ruleId, sourceName, size, matchSize) {
    return sizeRules.exactFor(ruleId, sourceName, size, matchSize);
  }

  function sizeRuleMarkup(rule) {
    return window.SizeViewerRules.ruleMarkup(rule, dimensionFormat());
  }

  // 长度显示单位随页面切换（mm/cm/in），每次渲染时取当前值
  function dimensionFormat() {
    return { measurement: measurementDisplay, unit: searchState.dimensionUnit };
  }

  function ensureSizeReferenceFloating() {
    let floating = document.querySelector(".size-reference-floating");
    if (!floating) {
      floating = document.createElement("div");
      floating.className = "size-reference-floating";
      document.body.appendChild(floating);
    }
    return floating;
  }

  function positionSizeReferenceFloating(floating, rect) {
    const gap = 10;
    const width = floating.offsetWidth || 210;
    const left = Math.min(window.innerWidth - width - gap, Math.max(gap, rect.left + rect.width / 2 - width / 2));
    const top = Math.max(gap, rect.top - floating.offsetHeight - gap);
    floating.style.left = `${left}px`;
    floating.style.top = `${top}px`;
  }

  function sizeReferenceMarkup(size, ref) {
    const model = cleanField(ref["型号"]) || cleanField(size);
    const commonSize = cleanField(ref["通用尺码"]);
    return `
      <div class="size-reference-title">${escapeHtml(model)}</div>
      <div class="size-reference-common">${escapeHtml(commonSize ? `通用尺码 ${commonSize}` : `匹配 ${cleanField(size)}`)}</div>
      <div class="size-reference-dims">
        ${sizeReferenceDimension("长", ref["长_mm"])}
        ${sizeReferenceDimension("宽", ref["宽_mm"])}
        ${sizeReferenceDimension("高", ref["高_mm"])}
      </div>
    `;
  }

  function sizeReferenceDimension(label, value) {
    return window.SizeViewerRules.dimensionMarkup(label, value, dimensionFormat());
  }

  function sizeBackground(value) {
    const pickupSizes = ["PK-S", "PK-M", "PK-L", "PK-XL", "PK-XXL-645", "PK-XXL-680"];
    const pickupRank = pickupSizes.indexOf(cleanField(value).toUpperCase());
    if (pickupRank >= 0) return darkenHex("#4775a4", pickupRank * 0.095);
    const ref = sizeReferenceFor(value);
    const commonSize = cleanField(ref?.["通用尺码"]).toUpperCase();
    const colorKey = commonSize || cleanField(value).toUpperCase();
    const categoryFamilies = {
      "三厢车": "a",
      "跑车": "c",
      "两厢车": "h",
      "越野车": "s"
    };
    const keyedFamily = ["A", "C", "H", "S"].includes(colorKey[0]) ? colorKey[0].toLowerCase() : "";
    const family = keyedFamily || categoryFamilies[cleanField(ref?.["分类"])] || "other";
    const base = viewConfig.size_colors?.[family] || defaultViewConfig.size_colors[family];
    const commonLevel = Number((commonSize.match(/\d+/) || [""])[0]);
    const order = Number(ref?.["档位序号"]);
    const level = Number.isFinite(commonLevel) && commonSize
      ? commonLevel
      : (Number.isFinite(order) ? order % 10 : 0);
    return darkenHex(base, Math.min(0.34, Math.max(0, (level - 1) * 0.055)));
  }

  function sizeTextColor() {
    return viewConfig.size_colors?.text || defaultViewConfig.size_colors.text;
  }

  function darkenHex(hex, amount) {
    const normalized = cleanField(hex).replace(/^#/, "");
    if (!/^[0-9a-f]{6}$/i.test(normalized)) return hex;
    const value = Number.parseInt(normalized, 16);
    const ratio = 1 - Math.max(0, Math.min(1, amount));
    const red = Math.round(((value >> 16) & 255) * ratio);
    const green = Math.round(((value >> 8) & 255) * ratio);
    const blue = Math.round((value & 255) * ratio);
    return `rgb(${red}, ${green}, ${blue})`;
  }

  function lengthMarginStyle(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "";
    if (number >= 127 && number <= 381) {
      return "--dimension-bg: #e6f6ec; --dimension-fg: #137333;";
    }
    const distance = number < 127 ? 127 - number : number - 381;
    const intensity = Math.min(1, distance / 381);
    const red = Math.round(244 - intensity * 80);
    const green = Math.round(226 - intensity * 150);
    const blue = Math.round(226 - intensity * 150);
    return `--dimension-bg: rgb(${red}, ${green}, ${blue}); --dimension-fg: #8a1f1f;`;
  }

  function lengthMarginDisplay(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return value;
    }
    return measurementDisplay(number);
  }

  function dimensionDisplay(column, value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return value;
    return isDimensionColumn(column) ? measurementDisplay(number) : value;
  }

  function measurementDisplay(millimetres) {
    const factors = { mm: 1, cm: 0.1, in: 1 / 25.4 };
    return String(Math.round(millimetres * (factors[searchState.dimensionUnit] || 1)));
  }

  function resultColumnValue(record, column) {
    if (sameColumn(column, "SHAPE")) return cleanField(record.values.SHAPE) || unique(recordSources(record).map(source => cleanField(source.SHAPE)).filter(Boolean)).join(" / ");
    if (sameColumn(column, "MODEL")) return record.values[column] || record.model || "";
    if (sameColumn(column, "MAKE")) return record.make || "";
    if (sameColumn(column, "CONST")) return configuredRecordValue(record, "const") || record.construct || record.values.CONST || record.values.CONSTRUCT || "";
    if (sameColumn(column, "CAB")) return configuredRecordValue(record, "cab") || record.values[column] || "";
    if (sameColumn(column, "BED")) return configuredRecordValue(record, "bed") || record.values[column] || "";
    if (sameColumn(column, "TYPE")) return record.values[column] || record.type || "";
    if (isDimensionColumn(column)) return dimensionSourceValue(record, column);
    if (isLengthMarginColumn(column)) return sourceValue(record, column) || record.values[column] || "";
    return record.values[column] || "";
  }

  function copyTextForRecord(record) {
    const year = cleanField(resultColumnValue(record, "YEAR") || record.year);
    const make = cleanField(record.make);
    const model = cleanField(resultColumnValue(record, "MODEL") || record.model);
    const type = cleanField(resultColumnValue(record, "TYPE") || record.type || record.construct);
    return [year, make, model, type].filter(Boolean).join(" ");
  }

  function copyDimensionsForRecord(record) {
    return activeDimensionColumns().map((column) => dimensionDisplay(column, resultColumnValue(record, column))).join("\t");
  }

  function salesTotalNumber(value) {
    const text = cleanField(value).replace(/,/g, "");
    if (!text) return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  }

  function indexModelMetrics(full, compressed) {
    const keyFor = record => JSON.stringify([recordKind(record), record.make, record.model]);
    const totals = new Map();
    for (const record of full) {
      if (!record.model) continue;
      const key = keyFor(record);
      const total = totals.get(key) || {};
      for (const column of modelMetricColumns) {
        const amount = salesTotalNumber(resultColumnValue(record, column));
        if (amount !== null) total[column] = (total[column] ?? 0) + amount;
      }
      totals.set(key, total);
      modelMetricsByRecord.set(record, total);
    }
    for (const record of compressed) {
      modelMetricsByRecord.set(record, totals.get(keyFor(record)));
    }
  }

  function modelMetricText(record, column, format = isSalesTotalColumn(column) ? formatSalesTotal : formatPotential) {
    const current = format(resultColumnValue(record, column));
    const total = format(modelMetricsByRecord.get(record)?.[column]);
    return current === "—" && total === "—" ? "—" : `${current}/${total}`;
  }

  function metricMarkup(text, column) {
    const [current, total] = text.split("/");
    if (!total) return escapeHtml(current);
    const kind = isSalesTotalColumn(column) ? "sales" : "potential";
    return `<span class="metric-pair metric-${kind}" aria-label="当前记录 ${escapeHtml(current)}，车型合计 ${escapeHtml(total)}"><b>${escapeHtml(current)}</b><span class="metric-divider">/</span><span class="metric-total">${escapeHtml(total)}</span></span>`;
  }

  function formatPotential(value) {
    const number = salesTotalNumber(value);
    return number === null ? "—" : Math.round(number).toLocaleString("en-US");
  }

  function formatVehicleCount(value) {
    const number = salesTotalNumber(value);
    return number === null ? "—" : number.toLocaleString("en-US");
  }

  function formatSalesTotal(value) {
    const number = salesTotalNumber(value);
    return number === null ? "—" : formatCount(Math.round(number / 1000));
  }

  function renderSearchSummary(element, message, records) {
    element.textContent = "";
    const messageNode = document.createElement("span");
    messageNode.textContent = message;
    element.appendChild(messageNode);
    const salesValues = records.map((record) => salesTotalNumber(resultColumnValue(record, "销量合计"))).filter((value) => value !== null);
    const potentialValues = records.map((record) => salesTotalNumber(resultColumnValue(record, "市场潜力"))).filter((value) => value !== null);
    if (potentialValues.length) {
      const node = document.createElement("strong");
      node.className = "potential-total-summary";
      node.textContent = `市场潜力合计：${formatPotential(potentialValues.reduce((sum, value) => sum + value, 0))}`;
      element.appendChild(node);
    }
    if (!salesValues.length) return;
    const salesNode = document.createElement("strong");
    salesNode.className = "sales-total-summary";
    salesNode.textContent = `销量合计（千辆）：${formatSalesTotal(salesValues.reduce((total, value) => total + value, 0))}`;
    element.appendChild(salesNode);
  }

  function sizeDisplayFields() {
    return allSizeDisplayFields().filter((field) => !hiddenForVehicleKind(field.key));
  }

  function allSizeDisplayFields() {
    const seen = new Set();
    const keys = ["MODEL", ...searchState.columns, ...activeDimensionColumns(), "版本", "TYPE", "YEAR", "CAB", "BED", "SIZE"].filter(Boolean);
    const fields = keys.filter((key) => {
      const normalized = cleanField(key).toUpperCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return !sameColumn(key, "MAKE") && !sameColumn(key, "CODE");
    }).map((key) => ({ key, label: sameColumn(key, "CONST") ? "CONST" : key }));
    return sortSizeFields(fields);
  }

  function ensureSizeFieldState() {
    const fields = allSizeDisplayFields();
    if (!searchState.fieldOrder.length) {
      searchState.fieldOrder = fields.map((field) => field.key);
    } else {
      const ordered = new Set(searchState.fieldOrder.map((field) => cleanField(field).toUpperCase()));
      fields.forEach((field) => {
        if (!ordered.has(cleanField(field.key).toUpperCase())) {
          searchState.fieldOrder.push(field.key);
          ordered.add(cleanField(field.key).toUpperCase());
        }
      });
    }
    if (!searchState.visibleColumns) {
      searchState.visibleColumns = new Set(fields.map((field) => field.key));
    } else {
      const visible = new Set(Array.from(searchState.visibleColumns).map((field) => cleanField(field).toUpperCase()));
      fields.forEach((field) => {
        if (!visible.has(cleanField(field.key).toUpperCase())) {
          searchState.visibleColumns.add(field.key);
          visible.add(cleanField(field.key).toUpperCase());
        }
      });
    }
  }

  function isSizeColumnVisible(key) {
    ensureSizeFieldState();
    return searchState.visibleColumns.has(key);
  }

  function sortSizeFields(fields) {
    const order = new Map(searchState.fieldOrder.map((key, index) => [cleanField(key).toUpperCase(), index]));
    return [...fields].sort((left, right) => {
      const leftIndex = order.has(cleanField(left.key).toUpperCase()) ? order.get(cleanField(left.key).toUpperCase()) : Number.MAX_SAFE_INTEGER;
      const rightIndex = order.has(cleanField(right.key).toUpperCase()) ? order.get(cleanField(right.key).toUpperCase()) : Number.MAX_SAFE_INTEGER;
      return leftIndex - rightIndex;
    });
  }

  function moveSizeField(key, direction) {
    const ordered = sizeDisplayFields().map((field) => field.key);
    const index = ordered.indexOf(key);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= ordered.length) return;
    const [item] = ordered.splice(index, 1);
    ordered.splice(nextIndex, 0, item);
    // 当前类别隐藏的列留在原位，只重排可见列
    const merged = allSizeDisplayFields().map((field) => (hiddenForVehicleKind(field.key) ? field.key : ordered.shift()));
    const mergedSet = new Set(merged);
    searchState.fieldOrder = [...merged, ...searchState.fieldOrder.filter((field) => !mergedSet.has(field))];
  }

  function sortSizeRows(rows) {
    if (!searchState.sortField) return rows;
    const direction = searchState.sortDirection === "desc" ? -1 : 1;
    return [...rows].sort((left, right) => compareSortValues(left, right, searchState.sortField) * direction);
  }

  function compareSortValues(left, right, field) {
    if (field === "版本") return compareValues(tableColumnValue(left, field), tableColumnValue(right, field));
    if (isSizeColumn(field)) {
      return compareSizeValues(resultColumnValue(left, field), resultColumnValue(right, field));
    }
    if (isRangeFilterColumn(field)) {
      return compareValues(sizeColumnFilterValue(left, field), sizeColumnFilterValue(right, field));
    }
    return compareValues(resultColumnValue(left, field), resultColumnValue(right, field));
  }

  function compareSizeValues(left, right) {
    const leftRank = sizeReferenceRank(left);
    const rightRank = sizeReferenceRank(right);
    if (leftRank !== rightRank) {
      return leftRank - rightRank;
    }
    return compareValues(left, right);
  }

  function sizeReferenceRank(value) {
    const key = cleanField(value).toUpperCase();
    return sizeReferenceOrder.has(key) ? sizeReferenceOrder.get(key) : Number.MAX_SAFE_INTEGER;
  }

  function formatCount(value) {
    return new Intl.NumberFormat("en-US").format(value);
  }

  function recordFilterValue(record, column) {
    return cleanField(resultColumnValue(record, column));
  }

  function constructAtoms(record) {
    return filterAtoms(record, "construct");
  }

  function filterAtoms(record, key) {
    const value = configuredRecordValue(record, key);
    return filterConfig(key).atomize === false ? [cleanField(value)].filter(Boolean) : fieldAtoms(value);
  }

  function configuredRecordValue(record, key) {
    const source = filterConfig(key).source || tableFieldConfig(key).source;
    if (key === "construct") {
      return record.construct || sourceValue(record, source) || record.values.CONSTRUCT;
    }
    if (key === "const") {
      return record.construct || sourceValue(record, source) || record.values.CONSTRUCT;
    }
    if (key === "cab") {
      return record.cab || (source && !sameColumn(source, "CAB") ? sourceValue(record, source) : "");
    }
    if (key === "bed") {
      return record.bed || sourceValue(record, source);
    }
    return sourceValue(record, source);
  }

  function sourceValue(record, source) {
    return cleanField(record.values[source] || record.values[cleanField(source).toUpperCase()] || record.values[cleanField(source).toLowerCase()]);
  }

  function dimensionSourceValue(record, column) {
    const candidates = dimensionSourceColumns(column);
    for (const candidate of candidates) {
      const value = sourceValue(record, candidate) || record.values[candidate];
      if (cleanField(value)) return cleanField(value);
    }
    return "";
  }

  function dimensionSourceColumns(column) {
    if (["L-MM", "L-CM", "L-IN", "长_mm", "长_cm", "长_in"].some((item) => sameColumn(column, item))) {
      return ["L-MM", "长_mm"];
    }
    if (["W-MM", "W-CM", "W-IN", "宽_mm", "宽_cm", "宽_in"].some((item) => sameColumn(column, item))) {
      return ["W-MM", "宽_mm"];
    }
    if (["H-MM", "H-CM", "H-IN", "高_mm", "高_cm", "高_in"].some((item) => sameColumn(column, item))) {
      return ["H-MM", "高_mm"];
    }
    return [column];
  }

  function numericDisplayValue(value) {
    const number = Number(value);
    return Number.isFinite(number) ? String(Math.round(number)) : "";
  }

  function filterConfig(key) {
    return { ...(defaultViewConfig.filters[key] || {}), ...(viewConfig.filters?.[key] || {}) };
  }

  function tableFieldConfig(key) {
    return { ...(defaultViewConfig.table_fields[key] || {}), ...(viewConfig.table_fields?.[key] || {}) };
  }

  async function loadViewConfig() {
    if (!config.viewConfigPath) {
      return;
    }
    try {
      const response = await fetch(config.viewConfigPath, { cache: "no-cache" });
      if (response.ok) {
        viewConfig = mergeViewConfig(defaultViewConfig, parseSizeViewYaml(await response.text()));
      }
    } catch (error) {
      viewConfig = defaultViewConfig;
    }
    applyPageMatchConfig();
    searchState.selectedSource = defaultSourceFilter();
  }

  function defaultSourceFilter() {
    return cleanField(viewConfig.match_sources?.[0]?.name);
  }

  async function loadSizeReferences() {
    const path = viewConfig.size_reference?.data_path || config.sizeRefPath;
    if (!path) return;
    try {
      const response = await fetch(path, { cache: "no-cache" });
      if (!response.ok) return;
      const text = await response.text();
      const rows = path.endsWith(".json") ? (JSON.parse(text).rows || []) : parseTsv(text);
      const matchField = viewConfig.size_reference?.match_field || "通用尺码";
      sizeReferenceIndex.clear();
      sizeReferenceOrder.clear();
      rows.forEach((row, index) => {
        [row[matchField], row["型号"], row["内部尺码"], row["通用尺码"]].forEach((value) => {
          const key = cleanField(value).toUpperCase();
          if (key && !sizeReferenceIndex.has(key)) {
            sizeReferenceIndex.set(key, row);
          }
          if (key && !sizeReferenceOrder.has(key)) {
            sizeReferenceOrder.set(key, index);
          }
        });
      });
    } catch (error) {
      sizeReferenceIndex.clear();
      sizeReferenceOrder.clear();
    }
  }

  async function loadSizeRules() {
    const readJson = async (path) => {
      try {
        const response = await fetch(path, { cache: "no-cache" });
        return response.ok ? await response.json() : null;
      } catch (error) {
        return null;
      }
    };
    const [rules, groups] = await Promise.all([
      readJson(config.sizeRulesPath || "data/generated/size-rules.json"),
      readJson(config.storeGroupsPath || "data/generated/store-groups.json")
    ]);
    sizeRulesOrigin = rules?.source || null;
    storeGroupsOrigin = groups?.source || null;
    sizeRules.load(rules, groups);
  }

  function resultHeaderClass(column) {
    if (column.dimension) return "measure-heading";
    if (isLengthMarginColumn(column.key)) return `dimension-heading size-sticky-heading ${sizeStickyClass(column.key)}`;
    if (column.size) return "size-heading size-sticky-heading size-sticky-size";
    return "";
  }

  function resultTableWidth(columns) {
    return columns.reduce((total, column) => {
      const width = searchState.columnWidths[column.key] || column.width || defaultResultColumnWidth(column.key);
      const number = Number.parseFloat(width);
      return total + (Number.isFinite(number) ? number : 118);
    }, 0);
  }

  function defaultResultColumnWidth(column) {
    return autoColumnWidth(column, column);
  }

  // 自动列宽：不小于表头（小字列名 + 排序箭头 + 筛选按钮）所需宽度；内容取当前页最宽值。
  // 可换行的文本列先按内容完整宽度排，放不下时才由 fitColumnsToContainer 压缩（才会换行）。
  const textWidthCache = new Map();
  let measureContext;

  function tableFontPixels() {
    return { sm: 15, md: 17, lg: 19 }[searchState.tableFontSize] || 17;
  }

  function measureTextWidth(text, weight, scale = 1) {
    const size = tableFontPixels() * scale;
    const cacheKey = `${weight}|${size}|${text}`;
    if (textWidthCache.has(cacheKey)) return textWidthCache.get(cacheKey);
    if (measureContext === undefined) measureContext = document.createElement("canvas").getContext("2d");
    let width;
    if (measureContext) {
      measureContext.font = `${weight} ${size}px ${getComputedStyle(app).fontFamily || "sans-serif"}`;
      width = measureContext.measureText(text).width;
    } else {
      width = Array.from(text).reduce((total, char) => total + (char.charCodeAt(0) > 255 ? size : size * 0.6), 0);
    }
    textWidthCache.set(cacheKey, width);
    return width;
  }

  function columnWidthCap(column) {
    return ({ MAKE: 120, MODEL: 195, "版本": 160, SHAPE: 170, TYPE: 105, CAB: 100, BED: 60 })[column] || 138;
  }

  function tableColumnValue(record, column) {
    if (column === "MAKE") return record.make || "";
    if (column === "版本" && record.tableVersion !== undefined) return record.tableVersion;
    return resultColumnValue(record, column);
  }

  function cellDisplayText(record, column) {
    const value = tableColumnValue(record, column);
    if (isSalesTotalColumn(column) || sameColumn(column, "市场潜力")) return modelMetricText(record, column);
    if (isLengthMarginColumn(column)) return lengthMarginDisplay(value) || "-";
    if (isDimensionColumn(column)) return dimensionDisplay(column, value) || "-";
    if (isSizeColumn(column)) return value || "NULL";
    return value || "";
  }

  // quantile < 1 时取该分位行的内容宽度（如 0.95：95% 的行放得下），用作压缩下限
  function contentColumnWidth(column, records, quantile = 1) {
    const widths = records.map((record) => {
      const text = cellDisplayText(record, column);
      return text ? measureTextWidth(text, 700) : 0;
    });
    if (!widths.length) return 18;
    widths.sort((a, b) => a - b);
    return widths[Math.ceil(quantile * widths.length) - 1] + 18;  // 单元格左右内边距 7px×2 + 余量
  }

  function isWrappableColumn(column) {
    return ["MODEL", "版本", "TYPE", "CONST", "CAB"].some((key) => sameColumn(column, key));
  }

  // 总宽超出可视区时，先把可换行的文本列压缩；下限为表头宽度与 95% 行内容宽度的较大者，
  // 只有少数超长值换行，再放不下就横向滚动（尽量不出现多行）。
  // 有富余时只把富余分给可换行的文本列，数字列保持紧凑（否则 table-layout: fixed 会按比例撑宽所有列）
  function fitColumnsToContainer(columns, records) {
    // 以表格容器外宽减去滚动条预留为准：渲染时容器和页面可能都还没有纵向滚动条（宽度偏大），
    // 渲染后出现会挤出横向滚动，所以两条都预留；首次渲染时容器尚不存在，用结果区宽度
    const wrap = app.querySelector(".size-results-wrap");
    const available = (wrap ? wrap.offsetWidth : app.querySelector(".search-results")?.clientWidth || 0) - 36;
    if (available <= 0) return;
    const pixels = (column) => Number.parseFloat(searchState.columnWidths[column.key] || column.width) || 0;
    const excess = columns.reduce((total, column) => total + pixels(column), 0) - available;
    const flexible = columns.filter((column) => !searchState.columnWidths[column.key] && !column.evolution && !column.dimension);
    if (excess <= 0) {
      const fitment = flexible.find(column => column.size);
      if (fitment) fitment.width = `${Math.floor(pixels(fitment) - excess)}px`;
      return;
    }
    const pickup = columns.some(column => sameColumn(column.key, "BED-TYPE"));
    const minimums = { MAKE: pickup ? 112 : 128, MODEL: pickup ? 96 : 115, CAB: pickup ? 70 : 85, BED: 52 };
    const floor = (column) => {
      if (column.size) return pickup ? 145 : 168;
      return minimums[column.key] ?? Math.max(60, Math.min(100, headerColumnWidth(column.label)));
    };
    const room = flexible.map((column) => Math.max(0, pixels(column) - floor(column)));
    const totalRoom = room.reduce((total, value) => total + value, 0);
    if (!totalRoom) return;
    const ratio = Math.min(1, excess / totalRoom);
    flexible.forEach((column, index) => {
      column.width = `${Math.floor(pixels(column) - room[index] * ratio)}px`;
    });
  }

  // 表头列名比单元格小一号（viewer.css .size-results-table th 0.8em），避免短内容列被列名撑宽
  const HEADER_FONT_SCALE = 0.8;

  function headerColumnWidth(label) {
    // 左右内边距 5+4 + 文字 + 间距 2 + 箭头 7 + 间距 2 + 筛选按钮 14 + 余量 2
    return measureTextWidth(String(label), 800, HEADER_FONT_SCALE) + 36;
  }

  function autoColumnWidth(column, label, records = [], hasToggle = false) {
    if (isSalesTotalColumn(column)) return "116px";
    if (sameColumn(column,"市场潜力")) return "104px";
    const identityWidth = {MAKE:150, MODEL:142, "版本":108}[column];
    if (identityWidth) return identityWidth + "px";
    if (sameColumn(column, "SHAPE")) return "108px";
    if (isSizeColumn(column)) return "228px";
    const header = headerColumnWidth(label);
    // 展开开关列（MAKE）带三角 + 来源条数（两位数徽标）+ 900 粗体，多留位置，避免徽标被挤到第二行
    const toggle = hasToggle ? 48 : 0;
    // SHAPE 以小字显示（viewer.css .shape-cell 0.78em），按缩小后的宽度留位置
    const scale = sameColumn(column, "SHAPE") ? 0.8 : 1;
    const content = Math.min(contentColumnWidth(column, records) * scale, columnWidthCap(column)) + toggle;
    return `${Math.ceil(Math.max(header, content, 56))}px`;
  }

  function bindResultColumnResizers() {
    const table = app.querySelector(".size-results-table");
    if (!table) return;
    const columns = [...table.querySelectorAll("col[data-col-key]")];
    table.querySelectorAll(".col-resizer").forEach((handle) => {
      handle.addEventListener("pointerdown", (event) => {
        const key = handle.dataset.colKey;
        const col = table.querySelector(`col[data-col-key="${cssEscape(key)}"]`);
        if (!col) return;
        event.preventDefault();
        const startX = event.clientX;
        const startWidth = col.getBoundingClientRect().width || 96;
        document.body.classList.add("is-resizing-column");

        const onPointerMove = (moveEvent) => {
          const width = Math.max(isSizeColumn(key) ? 144 : 56, Math.round(startWidth + moveEvent.clientX - startX));
          searchState.columnWidths[key] = `${width}px`;
          col.style.width = searchState.columnWidths[key];
          const tableWidth = columns.reduce((sum, column) => sum + Number.parseFloat(column.style.width), 0);
          table.style.setProperty("--result-table-width", `${tableWidth}px`);
        };

        const stopResize = () => {
          document.body.classList.remove("is-resizing-column");
          document.removeEventListener("pointermove", onPointerMove);
          document.removeEventListener("pointerup", stopResize);
          document.removeEventListener("pointercancel", stopResize);
        };

        document.addEventListener("pointermove", onPointerMove);
        document.addEventListener("pointerup", stopResize);
        document.addEventListener("pointercancel", stopResize);
      });
    });
  }

  function isSizeColumn(column) {
    return sameColumn(column, "SIZE");
  }

  function isDimensionColumn(column) {
    return ["L-MM", "W-MM", "H-MM", "L-CM", "W-CM", "H-CM", "L-IN", "W-IN", "H-IN", "长_mm", "宽_mm", "高_mm", "长_cm", "宽_cm", "高_cm", "长_in", "宽_in", "高_in"].some((item) => sameColumn(column, item));
  }

  function isLengthMarginColumn(column) {
    return sameColumn(column, "长度余量");
  }

  function isSalesTotalColumn(column) {
    return sameColumn(column, "销量合计");
  }

  function isRangeFilterColumn(column) {
    return isDimensionColumn(column) || isLengthMarginColumn(column) || isSalesTotalColumn(column) || sameColumn(column, "市场潜力");
  }

  function sizeStickyClass(column) {
    if (["L-MM", "L-CM", "L-IN", "长_mm", "长_cm", "长_in"].some((item) => sameColumn(column, item))) return "size-sticky-l";
    if (["W-MM", "W-CM", "W-IN", "宽_mm", "宽_cm", "宽_in"].some((item) => sameColumn(column, item))) return "size-sticky-w";
    if (["H-MM", "H-CM", "H-IN", "高_mm", "高_cm", "高_in"].some((item) => sameColumn(column, item))) return "size-sticky-h";
    if (isLengthMarginColumn(column)) return "size-sticky-margin";
    if (sameColumn(column, "SIZE")) return "size-sticky-size";
    return "";
  }

  function activeDimensionColumns() {
    const suffix = searchState.dimensionUnit.toUpperCase();
    return [`L-${suffix}`, `W-${suffix}`, `H-${suffix}`];
  }

  function sameColumn(left, right) {
    return cleanField(left).toUpperCase() === cleanField(right).toUpperCase();
  }

  function pagePathByName(directoryName, file) {
    const directory = directories.find((item) => item.name === directoryName) || chartDirectories()[0] || directories[0];
    return directory ? pagePath(directory, file) : "#";
  }

  function topSource(directoryName) {
    return String(directoryName || "").split(/[\\/]/)[0] || directoryName;
  }

  function fillSelect(select, label, options, selectedValue) {
    select.innerHTML = `<option value="">${label}</option>${options.map((option) => (
      `<option value="${escapeHtml(option)}"${option === selectedValue ? " selected" : ""}>${escapeHtml(option)}</option>`
    )).join("")}`;
  }

  function recordMatchesToken(record, token) {
    const sourceOnlyTokens = ["pick", "nonpick", "tm", "宏能图"];
    if (sourceOnlyTokens.includes(token) && record.sourceTags.includes(token)) {
      return true;
    }
    if (sourceOnlyTokens.includes(token)) {
      return false;
    }
    if (record.sourceTags.some((tag) => tag === token || tag.replace(/[-_/]+/g, "") === token)) {
      return true;
    }
    const vehicleCode = decodeVehicleCode(token);
    if (vehicleCode && recordMatchesVehicleCode(record, vehicleCode)) {
      return true;
    }
    // 按字段语义匹配（viewer-data.js recordMatchesSearchToken）：数字只比年份、CODE、车型/版本单词，不再整行子串匹配
    return recordMatchesSearchToken(record, token, shapeLabels);
  }

  // 8 位车型代码 = MAKE_CODE(2) + MODEL_CODE(2) + 起始年(2) + 结束年(2)，如 01039426 = Ford Mustang 1994-2026。
  // 前四位查 vehicle-codes.json；两位年份不晚于明年按 20xx，否则按 19xx
  function decodeVehicleCode(token) {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(token);
    const entry = match && vehicleCodes?.[match[1]];
    if (!entry) return null;
    const pivot = (new Date().getFullYear() + 1) % 100;
    const fullYear = (value) => (Number(value) <= pivot ? 2000 : 1900) + Number(value);
    const start = fullYear(match[2]);
    const end = fullYear(match[3]);
    if (start > end) return null;
    return { code: token, make: entry.make, model: entry.model, kinds: entry.kinds || [], start, end };
  }

  function queryVehicleCodes() {
    return parseGlobalSearch(searchState.query).branches.flat().map(decodeVehicleCode).filter(Boolean);
  }

  function vehicleCodeHint() {
    return queryVehicleCodes()
      .map((code) => `车型代码 ${code.code} = ${code.make} ${code.model} ${code.start}-${code.end}；`)
      .join("");
  }

  function loadVehicleCodes() {
    if (!vehicleCodesPromise) {
      vehicleCodesPromise = fetchJsonWithRetry(config.vehicleCodesPath || "data/generated/vehicle-codes.json", 3, { cache: "no-cache" })
        .then((payload) => {
          vehicleCodes = payload.codes || {};
          makeAliases = payload.make_aliases || {};
          modelGroups = payload.model_groups || [];
        })
        .catch(() => { vehicleCodes = {}; });  // 代码表缺失时退回普通文本检索（压缩代号页仍可按 CODE 列精确匹配）
    }
    return vehicleCodesPromise;
  }

  // 有搜索词时先加载代码表，按查询识别车型所在类别（皮卡/非皮卡）并切换：8 位代码按代码车型的类别（当前类别已包含时不动），
  // 否则按查询提到的 MAKE/MODEL（viewer-data.js queryVehicleKind）。识别为皮卡时同时切到全量表（keepView：首屏 URL 指定了视图）。
  // 识别结果与上次相同则不再切换，用户切换后继续输入不会被拉回。
  async function applyQueryVehicleKind({ keepView = false } = {}) {
    const query = searchState.query;
    const {branches} = parseGlobalSearch(query);
    if (branches.length) await loadVehicleCodes();
    if (query !== searchState.query) return;
    const kinds = [...new Set(branches.map(tokens => {
      const codeKinds = tokens.flatMap(token => decodeVehicleCode(token)?.kinds || []);
      if (codeKinds.length) return codeKinds.includes(searchState.vehicleKind) ? searchState.vehicleKind : codeKinds[0];
      return queryVehicleKind(tokens, vehicleCodes, makeAliases, modelGroups);
    }))];
    const mixed = branches.length > 1 && (kinds.length !== 1 || !kinds[0]);
    const kind = mixed ? "all" : kinds[0] || (searchState.vehicleKind === "all" ? "nonpick" : "");
    if (kind === lastAutoKind) return;
    lastAutoKind = kind;
    if (!kind) return;
    const mode = kind === "pick" && !keepView && tableModes().some((item) => item.key === "full") ? "full" : searchState.tableMode;
    if (kind === searchState.vehicleKind && mode === searchState.tableMode) return;
    searchState.vehicleKind = kind;
    searchState.availableMakes = [];
    searchState.scopeKey = "";
    if (mode !== searchState.tableMode) {
      searchState.tableMode = mode;
      searchState.columnFilters = {};
      searchState.openFilter = "";
      searchState.sortField = "";
      searchState.sortDirection = "asc";
      searchState.resultPage = 1;
      searchState.resetResultScroll = true;
      syncTableModeUrl();
    }
    const toggle = (selector, key, value) => app.querySelectorAll(selector).forEach((button) => {
      const active = button.dataset[key] === value || (key === "vehicleKind" && value === "all");
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    toggle("[data-vehicle-kind]", "vehicleKind", searchState.vehicleKind);
    toggle("[data-table-mode]", "tableMode", searchState.tableMode);
  }

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/"/g, '\\"');
  }

  function measureFrame(frame) {
    try {
      const doc = frame.contentDocument;
      const rootStyle = doc.defaultView.getComputedStyle(doc.documentElement);
      const bodyStyle = doc.defaultView.getComputedStyle(doc.body);
      const cssWidth = parseFloat(rootStyle.getPropertyValue("--page-width"));
      const cssHeight = parseFloat(rootStyle.getPropertyValue("--page-height"));
      const measuredWidth = Math.max(doc.documentElement.scrollWidth, doc.body.scrollWidth);
      const measuredHeight = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight);

      frameStates.set(frame, {
        width: cssWidth || parseFloat(bodyStyle.minWidth) || measuredWidth || 2000,
        height: cssHeight || measuredHeight || 1800
      });
    } catch (error) {
      frameStates.set(frame, { width: 2000, height: 1800 });
    }
  }

  function resizeFrames() {
    app.querySelectorAll(".page-frame").forEach((frame) => {
      const shell = frame.closest(".frame-shell");
      const state = frameStates.get(frame) || { width: 2000, height: 1800 };
      const availableWidth = shell.clientWidth;
      const original = chartOriginalSize && shell.closest(".size-charts-panel");
      const scale = original ? 1 : Math.min(1, availableWidth / state.width);
      shell.classList.toggle("chart-native", Boolean(original));

      frame.style.width = `${state.width}px`;
      frame.style.height = `${state.height}px`;
      frame.style.transform = `scale(${scale})`;
      shell.style.height = `${Math.ceil(state.height * scale) + (original && state.width > availableWidth ? 18 : 0)}px`;
    });
  }

  window.addEventListener("resize", resizeFrames);
  let tableRefitTimer = 0;
  window.addEventListener("resize", () => {
    if (!app.querySelector(".size-results-table")) return;
    window.clearTimeout(tableRefitTimer);
    tableRefitTimer = window.setTimeout(updateSearchResults, 150);  // 窗口宽度变化后重新适配列宽
  });
  document.addEventListener("pointerdown", (event) => {
    if (!searchState.openFilter) return;
    if (event.target.closest?.(".header-filter-popover, [data-size-open-filter]")) return;
    closeHeaderFilter();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && searchState.openFilter) closeHeaderFilter(true);
  });
  document.fonts?.ready.then(() => {
    textWidthCache.clear();
    if (app.querySelector(".size-results-table")) updateSearchResults();
  });
  // Only the ECS site shares an origin with the delivery service.
  if (location.pathname === "/car/size-match.html") {
    deliveryReady = loadDelivery().then(() => {
      if (app.querySelector(".size-results-table")) updateSearchResults();
    }).catch(error => console.warn("车型图片索引暂不可用", error));
  }
  loadViewConfig().then(() => Promise.all([loadSizeReferences(), loadSizeRules()])).then(() => {
    if (config.comparisonPage || config.dashboardPage) {
      if (window === window.top) {
        const url = new URL(location.href);
        url.pathname = url.pathname.replace(/[^/]+$/, "size-match.html");
        url.searchParams.set("analysis",config.dashboardPage ? "dashboard" : "compare");
        location.replace(url);
        return;
      }
      const closeDrawer = () => parent.postMessage("close-match-analysis",location.origin);
      document.addEventListener("keydown",event=>{
        if (event.key === "Escape" && !document.querySelector("dialog[open]")) closeDrawer();
      });
      document.addEventListener("click",event=>{
        const link = event.target.closest("a[href]");
        if (link && new URL(link.href).pathname.endsWith("/size-match.html")) {
          event.preventDefault();closeDrawer();
        }
      });
    } else if (location.pathname.endsWith("/size-match.html")) mountAnalysisDrawer();
    if (config.comparisonPage) return startComparison();
    if (config.dashboardPage) return startDashboard();
    restoreDashboardReturn();
    render();
  });
})();
