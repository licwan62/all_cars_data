(() => {
  if (window !== window.top || document.querySelector(".car-island")) return;
  const script = new URL(document.currentScript.src);
  const root = new URL("../../", script);
  const page = location.pathname.split("/").pop() || "index.html";
  const nested = new URL(".", location.href).pathname !== root.pathname;
  const pages = [
    ["index.html", "首页"], ["size-charts.html", "尺码表总览"], ["size-ref.html", "尺码参考"],
    ["size-match.html", "尺码配对"], ["custom-analysis.html", "定制&通用版型"],
    ["store-groups.html", "店铺分组"], ["pickup-sales.html", "销量 BI"]
  ];
  const chart = nested || ["size-chart.html","size-charts.html"].includes(page);
  const reference = ["size-ref.html","store-groups.html"].includes(page);
  const custom = page === "custom-analysis.html";
  const match = page === "size-match.html";
  const title = pages.find(([file]) => file === page)?.[1] || "尺码表";
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  let catalogPromise;
  const searchHost = document.querySelector("[data-island-search-host]");
  if (!searchHost) document.documentElement.classList.add("car-glass");
  const bar = el("div", undefined, "car-island");
  bar.setAttribute("role","navigation");
  bar.setAttribute("aria-label","全站导航");
  const panel = el("div", undefined, "ci-pop");
  panel.id = "ci-panel";
  panel.hidden = true;
  const triggers = new Map();
  let open = "", revision = 0;
  const trigger = (key, label, cls) => {
    const btn = el("button", label, cls);
    btn.type = "button";
    btn.setAttribute("aria-expanded","false");
    btn.setAttribute("aria-controls",panel.id);
    btn.dataset.island = key;
    btn.onclick = () => open === key ? close(true) : show(key);
    bar.append(btn);
    triggers.set(key, btn);
  };
  const link = (parent, file, label) => {
    const a = el("a",label);
    a.href = new URL(file,root).href;
    if (file.split(/[?#]/)[0] === page) a.setAttribute("aria-current","page");
    parent.append(a);
    return a;
  };
  if (searchHost) {
    trigger("search","查车型","ci-search");
    bar.append(panel);
    searchHost.append(bar);
  } else {
    trigger("pages","","ci-pages");
    triggers.get("pages").append(el("span","页面","ci-desktop-label"),el("span",title,"ci-mobile-label"));
    triggers.get("pages").setAttribute("aria-label","切换页面 · " + title);
    const primary = el("nav",undefined,"ci-primary");
    primary.setAttribute("aria-label","常用页面");
    pages.slice(1,6).forEach(([file,label]) => link(primary,file,label));
    bar.append(primary);
    trigger("search","搜索","ci-search");
    trigger("tools","快捷操作","ci-tools");
    bar.append(panel);
    if (nested) {
      const sheet = el("div",undefined,"ci-chart-scroll");
      for (const child of [...document.body.children]) {
        if (!["SCRIPT","STYLE","LINK"].includes(child.tagName)) sheet.append(child);
      }
      document.body.append(sheet);
    }
    document.body.prepend(bar);
  }
  function close(focus = false) {
    const old = triggers.get(open);
    revision++;
    open = "";
    panel.hidden = true;
    panel.replaceChildren();
    if (old) {
      old.setAttribute("aria-expanded","false");
      if (focus) old.focus({preventScroll:true});
    }
  }
  function show(key) {
    close();
    open = key;
    panel.dataset.panel = key;
    panel.hidden = false;
    triggers.get(key).setAttribute("aria-expanded","true");
    if (key === "pages") pages.forEach(([file,label]) => link(panel,file,label));
    if (key === "tools") toolsMenu();
    if (key === "search") searchMenu();
    if (key !== "search") panel.querySelector("a,button,select")?.focus({preventScroll:true});
  }
  document.addEventListener("pointerdown", event => { if (open && !bar.contains(event.target) && !event.target.closest?.(".ci-field-picker")) close(); });
  document.addEventListener("focusin", event => { if (open && !bar.contains(event.target) && !event.target.closest?.(".ci-field-picker")) close(); });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && event.target.closest?.("select") && CSS.supports("selector(select:open)") && bar.querySelector("select:open")) return;
    if (event.key === "Escape" && open && !event.defaultPrevented && !event.target.closest?.(".ci-field-picker")) { event.preventDefault(); close(true); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
      event.preventDefault(); show("search");
    }
  });
  function registerPages(entries) {
    for (const item of entries) if (!pages.some(([href]) => href === item.href)) pages.push([item.href,item.label]);
  }
  if (searchHost) return;
  registerPages(window.SiteCommon?.pages || []);
  window.addEventListener("car-site-pages", event => registerPages(event.detail));
  window.addEventListener("hashchange", () => close());

  function action(label, execute) {
    const button = el("button",label);
    button.type = "button";
    button.onclick = async () => {
      close(true);
      try { await execute(); }
      catch (error) {
        show("tools");
        const status = el("p", "操作失败 · " + error.message, "ci-status");
        status.setAttribute("role","alert"); panel.append(status);
      }
    };
    panel.append(button);
  }
  function nativeAction(label, selector) {
    const control = $(selector);
    if (control && !control.disabled) action(label, () => control.click());
  }
  function picker(label, entries, change, selected) {
    if (!entries.length) return;
    const wrapper = el("label",label);
    const select = el("select");
    select.setAttribute("aria-label",label);
    for (const [value,text] of entries) select.add(new Option(text,value));
    if (selected !== undefined) select.value = selected;
    select.onchange = () => { const value = select.value; close(true); change(value); };
    wrapper.append(select); panel.append(wrapper);
  }
  function nativeSelect(label, selector) {
    const node = $(selector);
    if (node && !node.disabled) picker(label, [...node.options].map(o => [o.value,o.text]), value => {
      node.value = value; node.dispatchEvent(new Event("change",{bubbles:true}));
    },node.value);
  }
  function buttonPicker(label, selector, name, active = node => node.getAttribute("aria-pressed") === "true") {
    const nodes = all(selector);
    picker(label,nodes.map((node,i) => [String(i),name(node)]), i => nodes[i].click(),String(nodes.findIndex(active)));
  }
  function toolsMenu() {
    if (chart) {
      nativeSelect("地区","[data-chart-market]");
      nativeSelect("店铺","[data-chart-store]");
      for (const node of all(".size-chart-jumps a")) link(panel,node.href,node.textContent);
      action("导出当前尺码表 CSV",exportCharts);
    } else if (reference) {
      buttonPicker("地区或店铺",".ref-scope", n => n.querySelector("strong").textContent,n => n.classList.contains("is-current"));
      nativeSelect("车型分类","[data-ref-category]"); nativeSelect("排序","[data-ref-order]");
      if ($("[data-ref-category]")) action("导出筛选结果 CSV", () => {
        const {name,rows} = window.SiteCommon.referenceExport();
        const keys = [...new Set(rows.flatMap(row => Object.keys(row)))];
        csv(name,[keys,...rows.map(row => keys.map(key => row[key]))]);
      });
    } else if (custom) {
      link(panel,"custom-analysis.html#patterns","版型一览");
      link(panel,"custom-analysis.html#sizes","适配尺寸");
      link(panel,"#fits","套车管理");
      link(panel,"custom-analysis.html#reports","车型分析报告");
      if (location.hash === "#reports") {
        buttonPicker("车型报告","#directory button",n => n.textContent);
        action("搜索报告全文",() => $("#lookup").focus());
      } else {
        nativeSelect("品牌","#pattern-make");
        buttonPicker("选择版型","#pattern-directory-list button[data-id]",n => n.textContent);
        nativeAction("导出集成 PDF","#reportCurrent");
        nativeAction("批量集成 PDF（ZIP）","#reportBatch");
        if(location.hash!=="#sizes")nativeAction("导出当前 PDF","#pattern-download");
        nativeAction("批量导出 PDF（ZIP）","#pattern-batch");
        nativeAction("导出筛选版型 CSV","#pattern-export");
      }
    } else if (match) {
      buttonPicker("市场","[data-sidebar-source]",n => n.textContent.trim());
      nativeSelect("店铺","[data-lazy-source]"); nativeSelect("品牌","[data-lazy-make]"); nativeSelect("尺码","[data-lazy-size]");
      buttonPicker("类别","[data-vehicle-kind]",n => n.textContent);
      buttonPicker("表格视图","[data-table-mode]",n => n.textContent);
      buttonPicker("尺寸单位","[data-size-unit]",n => n.textContent);
      nativeAction("表格设置","[data-open-settings]"); nativeAction("导出当前视图 CSV","[data-size-match-csv]");
      nativeAction("批量分析","[data-batch-fitment]");
    } else {
      link(panel,"size-match.html?view=full","查询全量表");
      link(panel,"size-match.html?view=compressed","查询压缩表");
      link(panel,"model-compare.html","多车型对比");
    }
  }
  function csv(name, rows) {
    if (!rows.length || !rows.some(row => row.length)) throw new Error("当前没有可导出的数据");
    const contents = rows.map(row => row.map(v => '"' + String(v ?? "").replaceAll('"','""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff",contents],{type:"text/csv;charset=utf-8"}));
    const a = el("a"); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  }
  async function exportCharts() {
    const frames = all(".size-charts-panel iframe");
    const docs = frames.length ? await Promise.all(frames.map(async frame => {
      const response = await fetch(frame.src);
      if (!response.ok) throw new Error("读取尺码表失败");
      return new DOMParser().parseFromString(await response.text(),"text/html");
    })) : [document];
    const rows = [];
    for (const doc of docs) for (const table of doc.querySelectorAll("table")) {
      const title = table.closest(".brand-table")?.querySelector("h2,.brand-title-main")?.textContent.trim();
      if (title) rows.push([title]);
      for (const tr of table.rows) rows.push([...tr.cells].map(td => td.textContent.trim()));
    }
    csv(($("#app [data-chart-store]")?.value || title) + "-尺码表.csv",rows);
  }

  // Browsers without styleable select pickers use the same field values and change events.
  if (page!=="fit-gallery.html" && (!CSS.supports("appearance:base-select") || !CSS.supports("selector(::picker(select))"))) {
    let picker = null;
    function openField(select) {
      if (picker) picker.dismiss();
      const options = [...select.options].filter(option => !option.hidden);
      if (!options.length) return;
      const menu = el("div",undefined,"ci-field-picker");
      menu.tabIndex = -1;
      menu.setAttribute("role","listbox");
      menu.setAttribute("aria-label",select.getAttribute("aria-label") || select.labels?.[0]?.textContent.trim() || "选择字段值");
      const rect = select.getBoundingClientRect();
      const below = innerHeight - rect.bottom - 8;
      const above = below < 160 && rect.top > below;
      const size = Math.min(Math.max(120,rect.width),innerWidth - 16);
      menu.style.width = size + "px";
      menu.style.left = Math.max(8,Math.min(rect.left,innerWidth - size - 8)) + "px";
      menu.style.maxHeight = Math.min(360,Math.max(60,above ? rect.top - 12 : below - 4)) + "px";
      menu.style[above ? "bottom" : "top"] = (above ? innerHeight - rect.top + 3 : rect.bottom + 3) + "px";
      const host = select.closest("dialog[open]") || document.body;
      host.append(menu);
      if (menu.showPopover) { menu.setAttribute("popover","manual"); menu.showPopover(); }
      let active = Math.max(0,options.indexOf(select.selectedOptions[0]));
      function activate(index) {
        active = index;
        [...menu.children].forEach((row,i) => row.setAttribute("aria-selected",String(i === active)));
        menu.setAttribute("aria-activedescendant",menu.children[active].id);
        menu.children[active].scrollIntoView({block:"nearest"});
      }
      function dismiss(focus) {
        picker = null; menu.remove(); window.removeEventListener("resize",resize);
        document.removeEventListener("pointerdown",outside,true);
        if (focus) select.focus({preventScroll:true});
      }
      function commit(index) {
        if (options[index].disabled || options[index].closest("optgroup")?.disabled) return;
        dismiss(true); select.selectedIndex = options[index].index;
        for (const name of ["input","change"]) select.dispatchEvent(new Event(name,{bubbles:true}));
      }
      options.forEach((option,i) => {
        const item = el("div",option.label); item.id = "ci-field-option-" + i; item.setAttribute("role","option");
        if (option.disabled || option.closest("optgroup")?.disabled) item.setAttribute("aria-disabled","true");
        item.onclick = () => commit(i); menu.append(item);
      });
      function outside(e) { if (!menu.contains(e.target)) dismiss(false); }
      const resize = () => dismiss(false);
      picker = {dismiss};
      document.addEventListener("pointerdown",outside,true); window.addEventListener("resize",resize);
      let prefix = "", typedAt = 0;
      menu.onkeydown = e => {
        if (e.key === "Tab") { dismiss(true); return; }
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); dismiss(true); return; }
        if (["Enter"," "].includes(e.key)) { e.preventDefault(); commit(active); return; }
        if (["ArrowDown","ArrowUp","Home","End"].includes(e.key)) {
          e.preventDefault();
          activate(e.key === "Home" ? 0 : e.key === "End" ? options.length-1 : (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
          prefix = (Date.now() - typedAt < 650 ? prefix : "") + e.key.toLowerCase(); typedAt = Date.now();
          const found = options.findIndex(option => option.label.toLowerCase().startsWith(prefix));
          if (found >= 0) activate(found);
        }
      };
      menu.onfocusout = e => { if (picker && !menu.contains(e.relatedTarget)) dismiss(false); };
      menu.focus({preventScroll:true}); activate(active);
    }
    function intercept(event) {
      const select = event.target.closest?.("select:not([multiple],[size],:disabled)");
      if (!select) return;
      if (event.type === "keydown" && !["Enter"," ","ArrowDown","ArrowUp","F4"].includes(event.key)) return;
      if (event.type === "pointerdown" && event.button !== 0) return;
      event.preventDefault(); openField(select);
    }
    document.addEventListener("pointerdown",intercept);
    document.addEventListener("keydown",intercept);
  }

  async function searchCatalog() {
    if (catalogPromise) return catalogPromise;
    const json = async path => { const res = await fetch(new URL("data/generated/" + path,root)); if (!res.ok) throw new Error(path); return res.json(); };
    catalogPromise = (async () => {
      if (!window.SizeViewerData) await new Promise((resolve,reject) => {
        const module = el("script"); module.src = new URL("assets/app/viewer-data.js" + script.search,root);
        module.onload = resolve; module.onerror = reject; document.head.append(module);
      });
      const [manifest,codes] = await Promise.all([json("size-match-data.json"),json("vehicle-codes.json")]);
      const us = manifest.sources.find(source => source.name === "US");
      const shards = await Promise.all(["nonpick","pick"].map(async kind => {
        if (window.DecompressionStream && us.kind_bundles?.[kind]) {
          const res = await fetch(new URL("data/generated/" + us.kind_bundles[kind],root));
          if (!res.ok) throw new Error("读取车型数据失败");
          return new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json();
        }
        return Promise.all(us.make_groups.filter(g => g.kind === kind).map(g => json(g.records_path)));
      }));
      return {records:shards.flat().flatMap(shard => shard.records),codes};
    })().catch(error => { catalogPromise = undefined; throw error; });
    return catalogPromise;
  }
  function searchMenu() {
    const form = el("form"), input = el("input"), submit = el("button","查询"), list = el("div");
    input.type = "search"; input.placeholder = "车型、品牌或尺码，可用逗号多选"; input.autocomplete = "off";
    input.value = match ? $(".global-search-input")?.value || "" : "";
    input.setAttribute("role","combobox"); input.setAttribute("aria-label","全局搜索");
    input.setAttribute("aria-autocomplete","list"); input.setAttribute("aria-expanded","false");
    list.id = "ci-search-hits"; list.setAttribute("role","listbox"); input.setAttribute("aria-controls",list.id);
    form.append(input, submit); panel.append(form,list); input.focus(); input.select();
    let options = [], active = -1, timer;
    function choose(i) {
      input.value = options[i].query;
      if(options[i].field){ input.focus(); suggest(); return; }
      form.requestSubmit();
    }
    async function suggest() {
      clearTimeout(timer); const n = ++revision;
      options = []; active = -1; list.replaceChildren(); input.setAttribute("aria-expanded","false"); input.removeAttribute("aria-activedescendant");
      if (!input.value.trim()) return;
      timer = setTimeout(async () => {
        try {
          if (n !== revision) return;
          if (match && window.SizeMatchSearch) {
            options = window.SizeMatchSearch.suggestions(input.value);
          } else {
            const {records,codes} = await searchCatalog();
            if (n !== revision) return;
            const D = window.SizeViewerData;
            options = D.searchSuggestions(input.value,records,(rows,q) => D.runGlobalSearch(rows,q,D.recordMatchesSearchToken,codes.make_aliases,codes.model_groups));
          }
          options.forEach((option,i) => {
            const item = el("div",option.label); item.id = "ci-hit-" + i; item.setAttribute("role","option");
            if (option.count) item.append(el("small",option.count + " 条"));
            item.onpointerdown = e => e.preventDefault(); item.onclick = () => choose(i); list.append(item);
          });
          input.setAttribute("aria-expanded",String(!!options.length));
        } catch { if (n === revision) list.textContent = "候选暂不可用，可按回车查询"; }
      },130);
    }
    input.oninput = suggest;
    input.onfocus = suggest;
    input.onblur = () => {
      clearTimeout(timer);
      revision++;
      options=[]; active=-1; list.replaceChildren();
      input.setAttribute("aria-expanded","false");
      input.removeAttribute("aria-activedescendant");
    };
    input.onkeydown = e => {
      if (e.isComposing || !options.length) return;
      if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(active); return; }
      if (!["ArrowUp","ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      active = e.key === "ArrowDown" ? (active+1)%options.length : active <= 0 ? options.length-1 : active-1;
      [...list.children].forEach((item,i) => item.setAttribute("aria-selected",String(i === active)));
      input.setAttribute("aria-activedescendant",list.children[active].id);
      list.children[active].scrollIntoView({block:"nearest"});
    };
    form.onsubmit = e => {
      e.preventDefault();
      const query = input.value.trim();
      if (match && window.SizeMatchSearch) {
        close(true);
        window.SizeMatchSearch.apply(query);
        return;
      }
      const url = new URL("size-match.html",root); url.searchParams.set("q",query);
      url.searchParams.set("view","full"); location.assign(url);
    };
    if (input.value) suggest();
  }
})();
