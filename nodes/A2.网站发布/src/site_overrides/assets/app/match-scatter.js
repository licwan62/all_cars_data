// Interactive plot for the size-match workspace. Data coordinates stay independent of viewport size.
(() => {
  "use strict";
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2, useGrouping:false});
  const fmt = value => number.format(value);
  const modelName = r => [r.make,r.model].filter(Boolean).join(" ");

  // Partition the actual source records, never the combined name or maximum of a compressed row.
  function annualSeries(records, sourcesOf, axis, selectedYears=[]) {
    const index = "LWH".indexOf(axis);
    const groups = new Map(), points = [], families = new Map();
    let missing = 0;
    for (const parent of records) {
      for (const {record,dims,intervals} of sourcesOf(parent)) {
        const value = dims[index];
        if (!Number.isFinite(value) || value <= 0 || !intervals.length) { missing++; continue; }
        const v = record.values || {};
        const model = modelName(record);
        const body = [record.type || v.TYPE || v["结构"] || "未标注车身",record.cab,record.bed,v["BED-TYPE"]].filter(Boolean).join(" ");
        const version = String(v["版本"] || "").trim();
        const key = JSON.stringify([record.make,record.model,body,version]);
        if (!families.has(key)) families.set(key,[]);
        const tracks = families.get(key);
        for (const {startYear,endYear} of intervals) {
          // Parallel dimension records in the same year must not be averaged or connected vertically.
          const years = [];
          for (let year=startYear;year<=endYear;year++) {
            if (selectedYears.length && !selectedYears.includes(year)) continue;
            if (!tracks.some(g=>g.years.get(year)?.dims.every((d,i)=>d===dims[i]))) years.push(year);
          }
          if (!years.length) continue;
          let group = tracks.find(g=>years.every(year=>!g.years.has(year)));
          if (!group) {
            const variant = [version,tracks.length ? "记录 "+(tracks.length+1) : ""].filter(Boolean).join(" · ");
            const name = [model,body,variant].filter(Boolean).join(" · ");
            group = {index:groups.size,model,body,version:variant,name,years:new Map(),count:0};
            tracks.push(group);
            groups.set(key+"#"+tracks.length,group);
          }
          for (const px of years) {
            const p = {group,px,py:value,dims,record,name:group.name};
            group.years.set(px,p);
            group.count++;
            points.push(p);
          }
        }
      }
    }
    return {groups,points,missing};
  }

  function extent(rows, key, years = false) {
    let min = Infinity, max = -Infinity;
    for (const p of rows) { min = Math.min(min, p[key]); max = Math.max(max, p[key]); }
    if (!rows.length) { min = 0; max = 1; }
    const pad = (max - min) * .085 || (years ? 2 : Math.max(1, min * .04));
    return {min,max,start:min - pad, span:max - min + pad * 2};
  }

  function ticks(lo, span, slots, years) {
    const rough = span / Math.max(2, slots);
    const base = 10 ** Math.floor(Math.log10(rough));
    const step = Math.max(years ? 1 : .01, [1,2,2.5,5,10].find(x => x*base >= rough)*base);
    const values = [];
    for (let n = Math.ceil(lo/step); n <= (lo+span)/step; n++) {
      if (n >= 0 && (!years || Number.isInteger(n*step))) values.push(n*step);
    }
    return values;
  }

  // Join adjacent years only. Horizontal tangents keep each segment within its two observations.
  function curvePath(points, compact) {
    let prev;
    return points.map(p => {
      const mid = prev && (p.x + prev.x)/2;
      const cmd = prev && prev.px+1 === p.px ? `C${mid} ${prev.y} ${mid} ${p.y} ` : "M";
      prev = p;
      // In a full-market view render isolated years with round path caps instead of thousands of DOM nodes.
      return cmd + p.x + " " + p.y + (compact && cmd==="M" ? "l0.001 0" : "");
    }).join(" ");
  }

  const eye = visible => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0"/>${visible ? "" : '<path d="M3 3l18 18"/>'}</svg>`;

  // A single year cursor drives both the graph and the scrollable list. The list stays
  // available after pointer leave, and a pinned year can be inspected without chasing the mouse.
  function yearReader(panel, options, dx, byIndex) {
    const {groups,points,hidden,colors,unit,axis,escapeHtml:esc,openVehicleDetail,formatCount:count} = options;
    const q = selector=>panel.querySelector(selector);
    const stage=q(".plot-stage"), legend=q(".scatter-legend"), marks=q(".year-marks");
    const head=q(".plot-side-head"), find=q(".plot-find input");
    const selected="LWH".indexOf(axis), names=["长","宽","高"];
    const totals=new Map();
    for (const p of points) totals.set(p.px,(totals.get(p.px)||0)+1);
    let year=dx.max, pinned=false, focus, query="", ordered=[], shown=0, cursor;
    // Start with a year that shows the most configurations, preferring the most recent tie.
    for (const [t,n] of totals) if (n>totals.get(year) || (n===totals.get(year) && t>year)) year=t;
    head.querySelector("strong").outerHTML='<strong class="year-title"></strong>';
    head.insertAdjacentHTML("afterbegin",'<button type="button" data-shift="-1" aria-label="上一年">'+window.SiteUI.icon("left",15)+'</button>');
    q(".year-title").insertAdjacentHTML("afterend",'<button type="button" data-shift="1" aria-label="下一年">'+window.SiteUI.icon("right",15)+'</button>');
    find.placeholder="搜索车型、车身或版本";
    q(".legend-hint").textContent="点名称高亮 · 点尺寸看来源 · 点眼睛隐藏";
    const tip=q(".plot-help");
    q(".plot-foot").insertAdjacentHTML("beforebegin",`<label class="year-scan">
      <output></output><span>${dx.min}</span><input aria-label="扫描年份" type="range" min="${dx.min}" max="${dx.max}" step="1"><span>${dx.max}</span>
    </label>`);
    const slider=q(".year-scan input");
    slider.disabled=dx.min===dx.max;
    q(".year-scan").hidden=!points.length;
    slider.oninput=()=>{
      lock(true);
      set(slider.valueAsNumber);
      options.revealYear(year);
    };
    const sizeText = d=>Number.isFinite(d)&&d>0 ? fmt(d) : "—";
    function row(g) {
      const on=!hidden.has(g.name), p=g.years.get(year);
      const action=(on ? "隐藏 " : "显示 ")+g.name;
      return `<div data-legend="${g.index}" class="year-row${on?"":" disabled"}${(g===focus||focus?.members?.has(g))?" active":""}${p?"":" absent"}" style="--ink:${colors.get(g.name)}">
        <input type="checkbox" data-check-group="${g.index}" aria-label="勾选 ${esc(g.name)}" ${options.checked.has(g)?"checked":""} ${groups.length<=1?"disabled":""}>
        <input type="color" data-group-color="${g.index}" value="${colors.get(g.name)}" aria-label="设置 ${esc(g.name)} 颜色" title="更改颜色">
        <button type="button" data-group-focus="${g.index}" title="高亮 ${esc(g.name)}" aria-pressed="${g===focus||!!focus?.members?.has(g)}">
          <span>${esc(g.model)}</span><small>${esc(g.body)}${g.version?" · "+esc(g.version):""}</small>
        </button>
        <button type="button" data-group-toggle="${g.index}" title="${esc(action)}" aria-label="${esc(action)}" aria-pressed="${on}">${eye(on)}</button>
        ${p && on ? `<button type="button" data-year-detail="${g.index}" title="查看 ${year} 年来源记录">${names.map((n,i)=>`<span class="${i===selected?"chosen":""}"><small>${n}</small>${sizeText(p.dims[i])}</span>`).join("")}</button>` :
          `<small class="no-size">${on?"该年无记录":"已隐藏"}</small>`}
      </div>`;
    }
    function appendRows() {
      const end=Math.min(shown+40,ordered.length);
      if (end>shown) legend.insertAdjacentHTML("beforeend",ordered.slice(shown,end).map(row).join(""));
      shown=end;
    }
    legend.onscroll=()=>{
      if (legend.scrollHeight-legend.scrollTop-legend.clientHeight<160) appendRows();
    };
    function list(reset=true) {
      const atYear=[], other=[];
      for (const g of groups) {
        if (query && !g.name.toLowerCase().includes(query)) continue;
        (g.years.has(year) && !hidden.has(g.name) ? atYear : other).push(g);
      }
      ordered=atYear.concat(other);
      if (focus?.members) ordered.sort((a,b)=>Number(focus.members.has(b))-Number(focus.members.has(a)));
      if (focus && ordered.includes(focus)) {
        ordered.splice(ordered.indexOf(focus),1);
        ordered.unshift(focus);
      }
      q(".year-title").textContent=points.length ? year+" 年" : "年款";
      slider.value=year;
      q(".year-scan output").value=year+" 年";
      head.querySelector("small").textContent=count(atYear.length)+" 条 · "+unit;
      q('[data-shift="-1"]').disabled=year<=dx.min || !points.length;
      q('[data-shift="1"]').disabled=year>=dx.max || !points.length;
      const previous=reset?0:legend.scrollTop;
      legend.replaceChildren();
      shown=0;
      appendRows();
      if (!ordered.length) legend.innerHTML='<p class="legend-none">没有匹配的曲线</p>';
      else if (!atYear.length) legend.insertAdjacentHTML("afterbegin",'<p class="legend-none">该年没有可显示的记录</p>');
      while (shown<ordered.length && previous>legend.scrollHeight-legend.clientHeight) appendRows();
      legend.scrollTop=previous;
    }
    function paint() {
      if (!cursor || !points.length) return;
      const {left,span,w,h}=cursor;
      const x=(year-left)/span*w;
      for (const tick of stage.querySelectorAll(".plot-grid [data-year-tick]")) {
        tick.style.visibility = x>=0 && x<=w && Math.abs(+tick.getAttribute("x")-clamp(x,23,w-23))<43 ? "hidden" : "";
      }
      if (x<0 || x>w) { marks.replaceChildren(); return; }
      const rows=ordered.map(g=>g.years.get(year)).filter(p=>p && !hidden.has(p.group.name) && p.sy>=0 && p.sy<=h);
      const bounds=Array.from(stage.querySelectorAll(".plot-labels g"),node=>{
        const pos=node.transform.baseVal[0].matrix;
        return {x:pos.e,y:pos.f,w:node.querySelector("rect").width.baseVal.value};
      });
      const tx=clamp(x,23,w-23);
      const badges=[];
      const markers=[];
      const dense=rows.length>20;
      for (const p of rows) {
        if (dense && focus && p.group!==focus && !focus?.members?.has(p.group)) continue;
        const y=p.sy, ink=colors.get(p.group.name);
        const radius=(dense && !focus) ? 2.2 : 5;
        markers.push(`<circle style="--ink:${ink}" cx="${x}" cy="${y}" r="${radius}"/>`);
        if ((rows.length>6 && p.group!==focus && !focus?.members?.has(p.group)) || badges.some(b=>Math.abs(b-y)<22) || y<10 || y>h-10) continue;
        badges.push(y);
        const value=fmt(p.py), bw=value.length*7.5+14;
        const bx=[x+10,x-bw-10].find(a=>a>=0 && a+bw<=w &&
          !bounds.some(b=>a<b.x+b.w+2 && a+bw>b.x-2 && y+11>b.y && y-11<b.y+22));
        if (bx==null) continue;
        markers.push(`<g transform="translate(${bx} ${y-10})"><rect width="${bw}" height="20" rx="5" stroke="${ink}"/><text x="${bw/2}" y="14">${value}</text></g>`);
      }
      marks.innerHTML=`<line x1="${x}" x2="${x}" y2="${h}"/>${markers.join("")}
        <g class="year-tag" transform="translate(${tx} ${h+5})"><rect x="-23" width="46" height="21" rx="6"/><text y="15">${year}</text></g>`;
    }
    function lock(value) {
      pinned=value;
      tip.textContent=pinned ? "年份已固定 · 点击空白处解除" : "悬停对比年款 · 点击空白处固定 · 滚轮缩放";
      panel.classList.toggle("year-locked",pinned);
    }
    function set(t) {
      if (!points.length) return;
      const next=clamp(t,dx.min,dx.max);
      if (year===next) return;
      year=next;
      list();
      paint();
    }
    function locate(clientX) {
      if (!cursor) return;
      const box=stage.getBoundingClientRect();
      set(Math.round(cursor.left+(clientX-box.left)/box.width*cursor.span));
    }
    for (const b of head.querySelectorAll("[data-shift]")) b.onclick=()=>{lock(true);set(year+Number(b.dataset.shift));options.revealYear(year);};
    find.oninput=()=>{query=find.value.trim().toLowerCase();list();paint();};
    legend.addEventListener("click",e=>{
      const b=e.target.closest("[data-year-detail]");
      if (!b) return;
      const p=byIndex.get(+b.dataset.yearDetail).years.get(year);
      if (p) openVehicleDetail(p.record,b,"vehicle",year);
    });
    lock(false);
    return {
      refresh(g) {
        if (g && !g.members && g!==focus && !pinned && !g.years.has(year)) {
          year=[...g.years.keys()].sort((a,b)=>Math.abs(a-year)-Math.abs(b-year))[0];
        }
        const changed=focus!==g;
        focus=g;
        list(changed);
      },
      draw(left,span,w,h) {cursor={left,span,w,h};paint();},
      move(e) {if (!pinned) locate(e.clientX);},
      click(e) {if (!pinned) locate(e.clientX);lock(!pinned);},
      reset() {lock(false);},
      choose(t) {lock(false);set(t);}
    };
  }

  let plotNumber=0;
  function mount(panel, options) {
    const {points, groups, colors, hidden, scope, missing, xTitle, yTitle, unit, timeline,
      escapeHtml:esc, detailRecordAttrs, formatCount:count, formatPotential, openVehicleDetail} = options;
    const icon = window.SiteUI.icon;
    const q = selector => panel.querySelector(selector);
    const home = {x:.5,y:.5,z:1};
    const dx = extent(points,"px",timeline), dy = extent(points,"py");
    let width, height, view = home, target = home, focus = null, previousView = home;
    let frame, running = false, active = [], visible = [], nearest = null, lastZoom;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const compact = timeline && points.length>1800;
    const clipId="match-plot-"+(++plotNumber);
    const selected=points.find(p=>p.selected);
    const total = timeline ? groups.length : groups.reduce((n,g) => n + g.count,0);
    const xLabel = timeline ? xTitle : xTitle + " (" + unit + ")";
    const yLabel = yTitle + " (" + unit + ")";
    const range = (values,key) => {
      const {min,max} = extent(values,key);
      return min === max ? fmt(min) : fmt(min) + "–" + fmt(max);
    };
    for (const g of groups) g.points = [];
    points.sort((a,b) => (b.potential||0) - (a.potential||0) || a.px-b.px);
    points.forEach((p,i) => {
      p.index = i;
      p.u = (p.px-dx.start)/dx.span;
      p.v = 1-(p.py-dy.start)/dy.span;
      p.group.points.push(p);
      if (timeline && !compact) p.label = `${p.px} 年 · ${p.name} · ${yTitle} ${fmt(p.py)} ${unit}`;
    });
    panel.classList.toggle("is-timeline", timeline);
    panel.classList.toggle("few-groups", !timeline && groups.length <= 1);
    panel.classList.toggle("dense-lines", compact);
    q(".scatter-controls").insertAdjacentHTML("beforeend", `
      <div class="plot-tools" role="group" aria-label="调整视野">
        <button type="button" data-zoom="out" title="缩小 (−)" aria-label="缩小">−</button>
        <output aria-label="缩放比例">100%</output>
        <button type="button" data-zoom="in" title="放大 (+)" aria-label="放大">+</button>
        <button type="button" data-zoom="fit" title="恢复全景 (Home)" aria-label="恢复全景">${icon("scan",16)}全景</button>
      </div>`);
    panel.insertAdjacentHTML("beforeend", `
      <div class="plot-layout">
        <section class="plot-main">
          <div class="plot-info">
            <p class="scatter-status" role="status"></p>
            <button type="button" class="plot-unfocus" hidden>${icon("close",14)}取消高亮</button>
          </div>
          <div data-scatter-plot>
            <strong class="plot-y">${esc(yLabel)}</strong>
            <svg class="plot-stage" role="group" tabindex="0" aria-label="${scope}${timeline?"年度尺寸曲线":"尺寸分布"}，拖动或方向键平移，滚轮或加减键缩放，Home 恢复全景">
              <defs><clipPath id="${clipId}"><rect width="100%" height="100%"/></clipPath></defs>
              <g class="plot-grid" aria-hidden="true"></g>
              <g clip-path="url(#${clipId})"><g class="plot-data">${groups.map(g => `
                <g data-series="${g.index}" style="--ink:${colors.get(g.name)}">
                  ${timeline ? '<path class="annual-curve"/>' : ""}
                  ${compact ? "" : g.points.map(p => `<circle data-scatter-series="${g.index}" data-point="${p.index}" role="button" tabindex="-1" aria-label="${esc(p.label)}" ${timeline ? "" : detailRecordAttrs(p.record)} class="${p.potential === null ? "missing":""}"/>`).join("")}
                </g>`).join("")}</g></g>
              <g class="plot-labels" aria-hidden="true"></g>
              ${timeline ? '<g class="year-marks" aria-hidden="true"></g>' : ""}
            </svg>
            <span class="plot-x">${esc(xLabel)}</span>
            <div class="scatter-tip" hidden></div>
            <div class="plot-empty" hidden></div>
          </div>
          <footer class="plot-foot"><span class="plot-count"></span><span class="plot-help">拖动平移 · 滚轮缩放 · 点击${timeline?"节点看来源":"气泡看详情"}</span></footer>
        </section>
        <aside class="plot-side">
          <div class="plot-side-head"><strong>图例</strong><small>${groups.length} 组</small>
            ${!timeline && q("[data-scatter-group-by]").value!=="model" ? '<button type="button" data-model-groups>按车型</button>':""}
            <button type="button" data-show-all>全部显示</button>
          </div>
          <label class="plot-find">${icon("search",15)}<input type="search" aria-label="搜索图例" placeholder="搜索图例" autocomplete="off"></label>
          <div class="legend-bulk" ${groups.length<=1?"hidden":""}>
            <label><input type="checkbox" data-check-results><span data-result-total>全选结果</span></label>
            <button type="button" data-uncheck>清空</button>
            <button type="button" data-highlight-checked>高亮</button>
            <button type="button" data-only-checked>只看所选</button>
          </div>
          <div class="scatter-legend" role="group" aria-label="图例">${timeline ? "" : groups.map(g=>`
            <div data-legend="${g.index}">
              ${groups.length>1?`<input type="checkbox" data-check-group="${g.index}" aria-label="勾选 ${esc(g.name)}">`:""}
              <input type="color" data-group-color="${g.index}" value="${colors.get(g.name)}" aria-label="设置 ${esc(g.name)} 颜色" title="更改颜色">
              <button type="button" data-group-focus="${g.index}" title="高亮 ${esc(g.name)}"><span>${esc(g.name)}</span><small>${count(g.count)}</small></button>
              <button type="button" data-group-toggle="${g.index}"></button>
            </div>`).join("")}
            <p class="legend-none" hidden>没有匹配的分组</p>
          </div>
          <small class="legend-hint">点名称高亮 · 点眼睛隐藏</small>
        </aside>
      </div>`);

    const stage = q(".plot-stage"), layer = q(".plot-data"), grid = q(".plot-grid");
    const labels = q(".plot-labels"), tip = q(".scatter-tip"), empty = q(".plot-empty");
    const status = q(".scatter-status"), zoom = q(".plot-tools output"), legend = q(".scatter-legend");
    const foot = q(".plot-count"), restore = q("[data-show-all]"), clear = q(".plot-unfocus");
    function hideTip() { tip.hidden = true; }
    const dots = [...stage.querySelectorAll("circle")];
    for (const dot of dots) points[+dot.dataset.point].dot = dot;
    if (options.quick) {
      const info = q(".plot-info");
      if (selected) {
        selected.dot.classList.add("selected-point");
        selected.dot.setAttribute("aria-label","所选记录 · "+selected.label);
        selected.dot.parentNode.append(selected.dot);
        info.insertAdjacentHTML("afterbegin",`<button type="button" data-locate-point title="恢复全景并定位所选记录">定位 · ${fmt(selected.px)} × ${fmt(selected.py)} ${unit}</button>`);
        q("[data-locate-point]").onclick=()=>{
          if (focus?.only) hidden.clear();
          hidden.delete(selected.group.name);
          focus=null;
          syncGroups();
          moveTo(home,false);
          selected.dot.focus({preventScroll:true});
        };
      } else info.insertAdjacentHTML("afterbegin","<b>所选记录缺少坐标尺寸</b>");
    }
    const byIndex = new Map(groups.map(g => [g.index,g]));
    for (const row of legend.querySelectorAll("[data-legend]")) byIndex.get(+row.dataset.legend).row = row;
    for (const node of layer.children) byIndex.get(+node.dataset.series).node = node;
    const labeler = createLabels(labels,esc,timeline);
    const checked = new Set();
    const checkAll = q("[data-check-results]");
    const highlight = q("[data-highlight-checked]");
    const isolate = q("[data-only-checked]");
    const uncheck = q("[data-uncheck]");
    const metric = q("[data-bubble-metric]");
    const isFocused = g=>focus===g || !!focus?.members?.has(g);
    function updateMetric() {
      if (!metric) return;
      let max=0;
      for (const p of points) {
        if (!hidden.has(p.group.name)) max=Math.max(max,p[metric.value]||0);
      }
      for (const p of points) {
        const value=p[metric.value];
        p.weight=value;
        p.radius=value>0 && max>0 ? Math.sqrt(9+315*Math.min(1,value/max)) : 2.8;
        p.dot.classList.toggle("missing",value===null);
      }
      lastZoom=null;
    }
    if (metric) {
      metric.value=options.bubbleMetric || (points.some(p=>p.potential!=null)?"potential":"sales");
      metric.onchange=()=>{
        options.setMetric(metric.value);
        syncGroups();
      };
    }
    function matchingGroups() {
      const text=q(".plot-find input").value.trim().toLowerCase();
      return groups.filter(g=>g.name.toLowerCase().includes(text));
    }
    function syncChecked() {
      const matched=matchingGroups(), n=matched.filter(g=>checked.has(g)).length;
      checkAll.checked=!!matched.length && n===matched.length;
      checkAll.indeterminate=!!n && n<matched.length;
      checkAll.disabled=!matched.length;
      q("[data-result-total]").textContent="全选结果 "+count(matched.length);
      uncheck.textContent=checked.size ? "清空 "+checked.size : "清空";
      highlight.disabled=isolate.disabled=uncheck.disabled=!checked.size;
      for (const box of legend.querySelectorAll("[data-check-group]")) {
        box.checked=checked.has(byIndex.get(+box.dataset.checkGroup));
      }
    }
    checkAll.onchange=()=>{
      for (const g of matchingGroups()) {
        if (checkAll.checked) checked.add(g); else checked.delete(g);
      }
      syncChecked();
    };
    legend.onchange=e=>{
      const g=byIndex.get(+e.target.dataset.checkGroup);
      if (!g) return;
      if (e.target.checked) checked.add(g); else checked.delete(g);
      syncChecked();
    };
    q(".plot-find input").addEventListener("input",syncChecked);
    q("[data-model-groups]")?.addEventListener("click",()=>{
      const select=q("[data-scatter-group-by]");
      const term=q(".plot-find input").value;
      const root=panel.parentElement;
      select.value="model";
      select.dispatchEvent(new Event("change"));
      const input=root.querySelector(".plot-find input");
      input.value=term;
      input.dispatchEvent(new Event("input"));
      input.focus();
    });
    function applyChecked(only) {
      if (!checked.size) return;
      const members=new Set(checked);
      hidden.clear();
      if (only) for (const g of groups) if (!members.has(g)) hidden.add(g.name);
      const chosen=[...members];
      const rows=chosen.flatMap(g=>g.points);
      const name=chosen.length===1?chosen[0].name:count(chosen.length)+(timeline?" 条曲线":" 组");
      changeFocus({members,points:rows,count:rows.length,name,only});
    }
    highlight.onclick=()=>applyChecked(false);
    isolate.onclick=()=>applyChecked(true);
    uncheck.onclick=()=>{
      checked.clear();
      if (focus?.members) changeFocus(null);
      else syncChecked();
    };
    const reader = timeline ? yearReader(panel,{...options,checked,revealYear(year){
      const u=(year-dx.start)/dx.span;
      if(Math.abs(u-view.x)*view.z>.45)moveTo({...view,x:u},false);
    }},dx,byIndex) : null;
    function syncGroups() {
      let enabled = 0;
      hideTip();
      for (const g of groups) {
        const on = !hidden.has(g.name);

        g.node.style.display = on ? "" : "none";
        g.node.classList.toggle("muted", !!focus && !isFocused(g));
        g.node.classList.toggle("highlight", isFocused(g));
        if (timeline) { if (on) enabled++; continue; }
        const toggle = g.row.querySelector("[data-group-toggle]");
        g.row.classList.toggle("disabled", !on);
        g.row.classList.toggle("active", isFocused(g));
        g.row.querySelector("[data-group-focus]").setAttribute("aria-pressed",String(isFocused(g)));
        toggle.title = (on ? "隐藏 " : "显示 ") + g.name;
        toggle.setAttribute("aria-label", toggle.title);
        toggle.setAttribute("aria-pressed", String(on));
        toggle.innerHTML = eye(on);
        if (on) enabled += g.count;
      }
      updateMetric();
      reader?.refresh(focus);
      syncChecked();
      restore.disabled = enabled === total;
      lastZoom = null;
      active = points.filter(p => !hidden.has(p.group.name));
      if (metric) active.sort((a,b)=>(b.weight||0)-(a.weight||0));
      clear.hidden = !focus;
      if (focus) {
        if (focus.members) {
          for (const g of focus.members) layer.append(g.node);
        } else layer.append(focus.node);
        clear.textContent=focus.only?"解除限定":"取消高亮";
        const items = focus.points;
        const measured = items.filter(p=>p.weight != null);
        const sum=measured.reduce((total,p)=>total+p.weight,0);
        status.innerHTML = `<b>${focus.only?"只看 ":""}${esc(focus.name)}</b> · ${count(focus.count)} ${timeline?"个年款":"条"} · ${xTitle} ${range(items,"px")}${timeline ? " 年" : " "+unit} · ${yTitle} ${range(items,"py")} ${unit}` +
          (measured.length ? (metric.value==="sales"?" · 销量 "+count(sum)+" 辆":" · 市场潜力 "+formatPotential(sum)) : "");
      } else {
        if (selected) layer.append(selected.group.node);
        status.textContent = `${scope} · 显示 ${count(enabled)} / ${count(total)} ${timeline?"条曲线":"条"}` +
          (missing ? " · " + count(missing) + " 条缺少" + (timeline ? "年款或尺寸" : "尺寸") : "");
      }
      empty.hidden = !!active.length;
      empty.textContent = total ? "全部分组已隐藏" : "没有可展示的" + (timeline ? "年款与尺寸" : "车型尺寸");
      if (total && !active.length) {
        const show = document.createElement("button");
        show.type = "button"; show.textContent = "全部显示"; show.onclick = () => restore.click();
        empty.append(show);
      }
      draw();
    }
    function changeFocus(g) {
      if (focus?.only && !g?.only) hidden.clear();
      if (!focus) previousView = view;
      focus = g;
      let dest = previousView;
      if (focus) {
        hidden.delete(g.name);
        const a = extent(g.points,"u"), b = extent(g.points,"v");
        dest = {x:(a.min+a.max)/2, y:(b.min+b.max)/2,
          z:clamp(.8 / Math.max(a.max-a.min,b.max-b.min),1,8)};
        if (g.points.length === points.length) dest = home;
      }
      syncGroups();
      moveTo(dest);
    }
    clear.onclick = () => changeFocus(null);
    restore.onclick = () => {
      hidden.clear();
      checked.clear();
      if (focus) changeFocus(null); else syncGroups();
    };
    legend.onclick = event => {
      const button = event.target.closest("button");
      if (!button || button.hasAttribute("data-year-detail")) return;
      const g = byIndex.get(+button.closest("[data-legend]").dataset.legend);
      if (button.hasAttribute("data-group-focus")) return changeFocus(g === focus ? null : g);
      if (focus?.members) {
        focus=null;
        moveTo(home);
      }
      if (hidden.has(g.name)) hidden.delete(g.name);
      else hidden.add(g.name);
      if (g === focus) changeFocus(null);
      else syncGroups();
    };
    legend.oninput = event => {
      const g = byIndex.get(+event.target.dataset.groupColor);
      if (!g) return;
      colors.set(g.name,event.target.value);
      g.node.style.setProperty("--ink",event.target.value);
      event.target.closest("[data-legend]").style.setProperty("--ink",event.target.value);
      draw();
    };
    if (!timeline) q(".plot-find input").oninput = event => {
      const query = event.target.value.trim().toLowerCase();
      let found = 0;
      for (const g of groups) {
        g.row.hidden = !g.name.toLowerCase().includes(query);
        if (!g.row.hidden) found++;
      }
      q(".legend-none").hidden = !!found;
      legend.scrollTop = 0;
    };

    function draw() {
      if (!width || !height) return;
      const {x,y,z} = view;
      const tx = width*(.5-x*z), ty = height*(.5-y*z);
      layer.setAttribute("transform",`translate(${tx} ${ty}) scale(${z})`);
      // The axes track the same transform as the bubbles, with steps chosen in screen pixels.
      const left = dx.start + dx.span*(x-.5/z), bottom = dy.start + dy.span*(1-y-.5/z);
      const stepX = dx.span/z, stepY = dy.span/z;
      const xs = ticks(left,stepX,width/90,timeline), ys = ticks(bottom,stepY,height/64,false);
      grid.innerHTML = xs.map(t => {
        const a = (t-left)/stepX*width;
        return `<line x1="${a}" x2="${a}" y2="100%"/><text data-year-tick x="${a}" y="100%" dy="20" text-anchor="middle">${fmt(t)}</text>`;
      }).join("") + ys.map(t => {
        const b = height*(1-(t-bottom)/stepY);
        return `<line x2="100%" y1="${b}" y2="${b}"/><text y="${b}" x="-10" dy="4" text-anchor="end">${fmt(t)}</text>`;
      }).join("");
      const size = 1 + Math.log2(z) * .27;
      if (lastZoom !== z) {
        zoom.value = Math.round(z*100) + "%";
        for (const p of points) {
          const radius = timeline ? (groups.length < 12 || isFocused(p.group) ? 4 : 1.45) : p.radius;
          p.r = Math.min(timeline ? 7 : 22, radius * size);
          if (p.dot) p.dot.setAttribute("r",p.r/z);
        }
        lastZoom = z;
      }
      visible = [];
      nearest = null;
      let distance = Infinity;
      for (const p of active) {
        p.sx = p.x*z+tx; p.sy = p.y*z+ty;
        if (p.sx>=0 && p.sx<=width && p.sy>=0 && p.sy<=height) visible.push(p);
        if (focus && !isFocused(p.group)) continue;
        const d = (p.sx-width/2)**2 + (p.sy-height/2)**2;
        if (d<distance) { nearest=p; distance=d; }
      }
      const featured = focus ? visible.filter(p=>isFocused(p.group)) : visible;
      const pool = focus ? featured : visible;
      const selectedIndex=selected ? pool.indexOf(selected) : -1;
      if (selectedIndex>0) {
        pool.splice(selectedIndex,1);
        pool.unshift(selected);
      }
      labeler(pool,width,height,z,colors);
      reader?.draw(left,stepX,width,height);
      if (nearest && !pool.length) {
        empty.hidden = false;
        empty.innerHTML = `<button type="button">定位最近车型 · ${esc(nearest.name)}</button>`;
        empty.firstChild.onclick = () => moveTo({x:nearest.u,y:nearest.v,z:view.z});
      } else if (active.length) empty.hidden = true;
      foot.textContent = (focus ? "视野内高亮 " : "视野内 ") + count(pool.length) + (timeline?" 个年款记录":" 个气泡");
      if (tabPoint) tabPoint.dot.setAttribute("tabindex","-1");
      tabPoint = compact ? null : pool[0];
      if (tabPoint) tabPoint.dot.setAttribute("tabindex","0");
    }

    let tabPoint;
    function resize() {
      width = stage.clientWidth; height = stage.clientHeight;
      for (const p of points) {
        p.x = p.u*width; p.y = p.v*height;
        if (!p.dot) continue;
        p.dot.setAttribute("cx",p.x);
        p.dot.setAttribute("cy",p.y);
      }
      if (timeline) {
        for (const g of groups) g.node.querySelector("path").setAttribute("d",curvePath(g.points,compact));
      }
      hideTip();
      draw();
    }

    // Camera center is normalized; wheel and pinch leave the data under the pointer stationary.
    function stop() {
      cancelAnimationFrame(frame);
      target = view;
      running = false;
    }
    function moveTo(dest,animate = true) {
      hideTip();
      target = {x:clamp(dest.x,0,1),y:clamp(dest.y,0,1),z:clamp(dest.z,1,64)};
      if (!animate || reducedMotion.matches) {
        view = target;
        stop();
        draw();
        return;
      }
      if (running) return;
      running = true;
      let last = performance.now();
      function tick(now) {
        const t = 1 - Math.exp(-clamp(now-last,8,66)/54);
        last = now;
        // Interpolate inverse scale to keep zoom anchors fixed during motion.
        const delta = Math.max(Math.abs(view.x-target.x),Math.abs(view.y-target.y),Math.abs(1/view.z-1/target.z));
        if (delta*target.z*Math.max(width,height) < .45) { view=target; running=false; }
        else {
          view = {x:view.x+(target.x-view.x)*t, y:view.y+(target.y-view.y)*t,
            z:1/((1-t)/view.z+t/target.z)};
          frame=requestAnimationFrame(tick);
        }
        draw();
      }
      frame=requestAnimationFrame(tick);
    }
    function zoomAt(factor, u=.5, v=.5, animate=true) {
      const z=clamp(target.z*factor,1,64);
      if (z===1 && factor<1) return moveTo(home,animate);
      const shift=1/target.z-1/z;
      moveTo({x:target.x+(u-.5)*shift,y:target.y+(v-.5)*shift,z},animate);
    }
    const reset = () => { reader?.reset(); if (focus) { if (focus.only) hidden.clear(); focus=null; syncGroups(); } moveTo(home); };
    q('[data-zoom="fit"]').onclick=reset;
    q('[data-zoom="in"]').onclick=()=>zoomAt(1.6);
    q('[data-zoom="out"]').onclick=()=>zoomAt(1/1.6);
    stage.addEventListener("wheel", event => {
      event.preventDefault();
      const box=stage.getBoundingClientRect();
      const units=event.deltaMode===1 ? 16 : event.deltaMode===2 ? height : 1;
      const speed=event.ctrlKey ? .009 : .0025;
      zoomAt(Math.exp(clamp(-event.deltaY*units*speed,-1,1)),(event.clientX-box.left)/width,(event.clientY-box.top)/height);
    },{passive:false});

    const pointers=new Map();
    let dragged=false, anchor;
    function gesture() {
      const [a,b]=pointers.values();
      if (!b) return {x:a.clientX,y:a.clientY};
      return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
        span:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
    }
    stage.onpointerdown=e=>{
      if (e.button!==0 && e.button!==1) return;
      if (e.pointerType==="mouse" && e.button===0 && !e.target.closest("circle")) stage.focus({preventScroll:true});
      if (e.button===1) e.preventDefault();
      stop();
      pointers.set(e.pointerId,e);
      dragged=pointers.size>1;
      anchor=gesture();
      // Preserve the original click target until the pointer crosses the drag threshold.
      if (dragged) for (const id of pointers.keys()) stage.setPointerCapture(id);
      hideTip();
    };
    stage.onpointermove=e=>{
      if (!pointers.has(e.pointerId)) {
        if (!running && !pointers.size) reader?.move(e);
        return;
      }
      pointers.set(e.pointerId,e);
      const current=gesture();
      const ax=current.x-anchor.x, ay=current.y-anchor.y;
      if (!dragged && Math.hypot(ax,ay)<4) return;
      if (!dragged) stage.setPointerCapture(e.pointerId);
      dragged=true;
      stage.classList.add("is-panning");
      const pinch=current.span && anchor.span;
      if (pinch || (e.ctrlKey && e.buttons===4)) {
        const box=stage.getBoundingClientRect();
        const factor=pinch ? current.span/anchor.span : Math.exp(-ay*.012);
        zoomAt(factor,(anchor.x-box.left)/width,(anchor.y-box.top)/height,false);
      }
      if (pinch || !(e.ctrlKey && e.buttons===4)) {
        moveTo({x:view.x-ax/width/view.z,y:view.y-ay/height/view.z,z:view.z},false);
      }
      anchor=current;
    };
    stage.onpointerleave=e=>{
      if (!stage.hasPointerCapture(e.pointerId)) pointers.delete(e.pointerId);
    };
    stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) anchor=gesture();
      else stage.classList.remove("is-panning");
    };
    stage.addEventListener("click",e=>{
      if (dragged && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      const p=points[e.target.dataset.point];
      if (timeline && p) openVehicleDetail(p.record,p.dot,"vehicle",p.px);
      else if (timeline) reader.click(e);
    },true);
    stage.ondblclick=e=>{
      if (e.target.closest("circle")) return;
      reader?.reset();
      const box=stage.getBoundingClientRect();
      zoomAt(2,(e.clientX-box.left)/width,(e.clientY-box.top)/height);
    };
    stage.onkeydown=e=>{
      if (e.key==="Escape") { reader?.reset(); hideTip(); if (focus) changeFocus(null); return; }
      if (timeline && (e.key==="Enter" || e.key===" ") && e.target.dataset.point) {
        e.preventDefault();
        const p=points[e.target.dataset.point];
        openVehicleDetail(p.record,p.dot,"vehicle",p.px);
        return;
      }
      const dirs={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]};
      if (e.key==="Home" || e.key==="0") reset();
      else if (e.key==="+" || e.key==="=") zoomAt(1.5);
      else if (e.key==="-") zoomAt(1/1.5);
      else if (dirs[e.key]) {
        const [x,y]=dirs[e.key];
        moveTo({x:target.x+x*.12/target.z, y:target.y+y*.12/target.z, z:target.z});
      } else return;
      e.preventDefault();
    };
    function showTip(e) {
      const p=points[e.target.dataset.point];
      if (!p || running || pointers.size) return;
      if (timeline) {
        if (e.type==="focusin" && p.dot.matches(":focus-visible")) reader.choose(p.px);
        return;
      }
      tip.textContent=p.label;
      tip.hidden=false;
      const box=stage.getBoundingClientRect(), parent=tip.offsetParent.getBoundingClientRect();
      const left=box.left-parent.left+p.sx, top=box.top-parent.top+p.sy;
      tip.style.left=clamp(left-tip.offsetWidth/2,0,parent.width-tip.offsetWidth)+"px";
      tip.style.top=(top > tip.offsetHeight+p.r+8 ? top-tip.offsetHeight-p.r-8 : top+p.r+8)+"px";
    }
    stage.onpointerover=stage.onfocusin=showTip;
    stage.onpointerout=stage.onfocusout=()=>{hideTip();};
    syncGroups();
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(stage);
    return ()=>{ if (focus?.only) hidden.clear(); stop(); observer.disconnect(); };
  }

  // Prioritize high-potential bubbles across the viewport, then try several label positions.
  function createLabels(container,esc,timeline) {
    const ctx=document.createElement("canvas").getContext("2d");
    ctx.font="600 12px system-ui";
    const cache=new Map();
    function measure(s) {
      if (!cache.has(s)) cache.set(s,Math.ceil(ctx.measureText(s).width));
      return cache.get(s);
    }
    const nodes=new Map();
    return (rows,w,h,z,colors)=>{
      const limit=clamp(Math.floor(w*h/52000+Math.log2(z)*1.5),2,timeline && rows.length>500 ? 5 : 22);
      const taken=[], used=new Set(), cells=new Set(), names=new Set(), labeledGroups=new Set();
      const buckets=[], rest=[];
      for (const p of rows) {
        const key=Math.floor(p.sx/135)+":"+Math.floor(p.sy/90);
        if (!cells.has(key)) { buckets.push(p); cells.add(key); }
        else rest.push(p);
      }
      // Start with the most recent endpoint in each region for annual curves.
      if (timeline) buckets.reverse();
      const candidates=buckets.concat(rest);
      for (const p of candidates) {
        if (used.size>=limit) break;
        if (timeline && labeledGroups.has(p.group)) continue;
        const base=p.name;
        let text=base;
        if (names.has(base)) {
          if (timeline || rows.length>24 || !p.record.year) continue;
          text+=" · "+p.record.year;
          if (names.has(text)) continue;
        }
        const maxWidth=Math.min(timeline && w>500 ? 215 : 168,w-30);
        if (measure(text)>maxWidth) {
          let cut=text;
          while (cut.length>1 && measure(cut+"…")>maxWidth) cut=cut.slice(0,-1);
          text=cut+"…";
        }
        const bw=measure(text)+16,bh=22;
        const x=p.sx, y=p.sy, gap=p.r+8;
        if (taken.some(b=>x>b.l-7 && x<b.r+7 && y>b.t-7 && y<b.b+7)) continue;
        const right=x+gap,left=x-gap-bw,above=y-gap-bh,below=y+gap;
        const sides=x<w/2?[left,right]:[right,left];
        const trial=sides.flatMap(a=>[[a,above],[a,below],[a,y-bh/2]]);
        trial.push([x-bw/2,above],[x-bw/2,below]);
        let best=null, score=Infinity;
        for (const [a,b] of trial) {
          if (a<1 || b<1 || a+bw>w-1 || b+bh>h-1) continue;
          if (taken.some(t=>a<t.r+10 && a+bw>t.l-10 && b<t.b+7 && b+bh>t.t-7)) continue;
          let overlap=0;
          for (let i=0;i<Math.min(150,rows.length);i++) {
            const q=rows[i];
            if (q.sx+q.r>a && q.sx-q.r<a+bw && q.sy+q.r>b && q.sy-q.r<b+bh) overlap++;
          }
          if (overlap<score) { score=overlap; best=[a,b]; }
          if (!score) break;
        }
        if (!best && taken.length) continue;
        const [a,b]=best || [clamp(right,1,w-bw-1),clamp(above,1,h-bh-1)];
        taken.push({l:a,r:a+bw,t:b,b:b+bh});
        used.add(p);
        names.add(text);
        labeledGroups.add(p.group);
        let node=nodes.get(p);
        if (!node) {
          node=document.createElementNS("http://www.w3.org/2000/svg","g");
          nodes.set(p,node);
          container.append(node);
        }
        if (node.dataset.label!==text) {
          node.dataset.label=text;
          if(p.selected)node.classList.add("selected-label");
          node.innerHTML=`<path/><rect width="${bw}" height="${bh}" rx="6"/><text x="8" y="15">${esc(text)}</text>`;
        }
        node.style.setProperty("--ink",colors.get(p.group.name));
        node.setAttribute("transform",`translate(${a} ${b})`);
        const tx=clamp(x-a,4,bw-4), ty=clamp(y-b,3,bh-3);
        const vx=tx+a-x,vy=ty+b-y, start=p.r/Math.max(1,Math.hypot(vx,vy));
        node.firstChild.setAttribute("d",`M${x-a+vx*start} ${y-b+vy*start}L${tx} ${ty}`);
      }
      for (const [p,node] of nodes) if (!used.has(p)) {node.remove();nodes.delete(p);}
    };
  }

  window.MatchScatter={mount,annualSeries};
})();

