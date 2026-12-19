(function () {
  const app = document.getElementById("app");
  const { esc, shell, sourceText, getJson } = window.SiteCommon || {};
  if (!app || !shell) return;

  // Old bookmarks now land on the same reference view with the shop scope selected.
  if (app.hasAttribute("data-default-store")) {
    const previous = new URL(location.href);
    const next = new URL("size-ref.html", previous);
    const selected = previous.hash.slice(1).toUpperCase() || previous.searchParams.get("store")?.toUpperCase();
    next.searchParams.set("store", ["US","EU","RU"].includes(selected) ? selected : "TM");
    if (previous.searchParams.has("q")) next.searchParams.set("q", previous.searchParams.get("q"));
    location.replace(next);
    return;
  }

  const regions = { US: "美国", EU: "欧洲", RU: "俄罗斯" };
  const fields = { 长_mm: "长上限", 宽_mm: "宽上限", 高_mm: "高上限", 余量长上限_mm: "余量长上限" };
  const number = new Intl.NumberFormat("zh-CN");
  const state = { rules: null, groups: null, loading: true, catalog:{groups:[],codes:{},aliases:{}} };
  const groupName=key=>state.catalog.groups.find(([prefix])=>prefix===key)?.[1]||key;
  const badge=item=>item?.code?`<span class="rh-code">${esc(item.code)}</span>`:"";
  const storeKeys = () => ["TM"];
  const storeName = key => ({ US: "US 全量", TM: "US-TM", EU: "EU 全量", RU: "RU 全量" })[key] || key;
  const regionData = (key) => state.rules?.regions?.[key];
  const text = (value) => String(value ?? "").trim();
  const mm = (value) => text(value) ? `${number.format(Number(value))} mm` : "—";
  function href(key, query = "") {
    const page = "size-ref.html";
    return page + "?" + new URLSearchParams({ store: key, ...(query ? { q: query } : {}) });
  }

  function readLocation() {
    const params = new URLSearchParams(location.search);
    let legacy;
    try { legacy = decodeURIComponent(location.hash.slice(1)).toUpperCase(); } catch (_) { legacy = ""; }
    const requested = legacy || (params.get("store") || "").toUpperCase();
    const fallback = "US";
    state.scope = requested === "STORES" || requested === "US-TM" ? "TM"
      : [...Object.keys(regions), ...storeKeys()].includes(requested) ? requested : fallback;
    state.query = params.get("q") || "";
    const canonical = new URL(href(state.scope, state.query), location.href);
    if (location.pathname !== canonical.pathname) location.replace(canonical.href);
    else if (legacy) history.replaceState(null, "", canonical.href);
    state.pool = (params.get("pool")||"").toUpperCase();
    state.overviewScope = null;
    state.category = "";
    state.order = "";
  }

  function categories(row) {
    const values = text(row["分类"]).split("|").map(text).filter(Boolean);
    return values.length ? values : [row["模式"] === "定制" ? "专车定制" : "未分类"];
  }

  function ruleItems(key) {
    return (regionData(key)?.rows || []).map((row, index) => ({
      index, row, size: text(row[key === "RU" ? "亚马逊尺码" : "尺码"]), categories: categories(row),
      length: Number(row[key === "RU" ? "长_mm" : "长上限"]) || 0
    }));
  }

  function storeItems(key) {
    const sameVersion = state.rules?.source?.version && state.rules.source.version === state.groups?.source?.version;
    const rulesBySize = new Map((sameVersion ? ruleItems("US") : []).map((rule) => [rule.size, rule]));
    const byShipment = new Map();
    for (const row of state.groups?.stores?.[key] || []) {
      const size = text(row["发货尺码"]);
      if (!byShipment.has(size)) {
        const rule = rulesBySize.get(size);
        byShipment.set(size, { size, rule, matches: [], categories: rule?.categories || ["未分类"], length: rule?.length || 0 });
      }
      byShipment.get(size).matches.push(text(row["匹配尺码"]));
    }
    return [...byShipment.values()];
  }

  function scopeLink(key, detail) {
    const current = key === state.scope;
    return `<a href="${href(key)}" class="ref-scope${current ? " is-current" : ""}"${current ? ' aria-current="page"' : ""}>
      <strong>${esc(storeName(key))}</strong><span>${esc(detail)}</span></a>`;
  }

  function render() {
    const key = state.scope;
    const isStore = !regions[key];
    const dataset = isStore ? state.groups?.stores?.[key] : regionData(key);
    const items = (isStore ? storeItems(key) : ruleItems(key)).map(item=>describe(item,key));
    const orderByGroup=state.catalog.groups.map(([prefix])=>prefix);
    const rank=item=>orderByGroup.includes(item.pool)?orderByGroup.indexOf(item.pool):orderByGroup.length;
    items.sort((a,b)=>rank(a)-rank(b)||(a.code&&b.code?a.code.localeCompare(b.code,"en",{numeric:true}):a.length-b.length));
    if(dataset&&!items.some(r=>r.pool===state.pool))state.pool="";
    setAxes(items);
    state.items=items;
    const categoryOptions = [...new Set(items.flatMap((item) => item.categories))];
    const origin = isStore ? state.groups?.source : state.rules?.source;
    const sourceFile = isStore ? "" : dataset?.file;
    const message = state.loading ? "正在读取尺码资料…" : "暂时无法读取该入口的数据。";

    app.innerHTML = shell("ref", `
      <section class="reference-workspace" aria-labelledby="ref-title">
        <header class="ref-heading">
          <h1 id="ref-title">尺码参考</h1>
          <button type="button" class="rh-total"></button>
          <button type="button" class="ref-reset rh-export">导出筛选结果</button>
          <a class="ref-match" href="size-match.html">去尺码配对 <span aria-hidden="true">↗</span></a>
        </header>
        <nav class="ref-scopes" aria-label="尺码资料入口">
          <div class="ref-scope-grid">
            ${["US", "TM", "EU", "RU"].map(scope => scopeLink(scope, scope === "TM" ? "店铺发货尺码" : "地区匹配规则")).join("")}
          </div>
        </nav>
        ${dataset ? `
          <section class="ref-results" aria-labelledby="ref-results-title">
            <div class="ref-section-heading"><div>
              <h2 id="ref-results-title">${esc(storeName(key))} ${isStore ? "发货尺码" : "尺码规则"}</h2>
            </div><p class="ref-count" role="status"></p></div>
            <div class="ref-filters">
              <label class="ref-search"><span>搜索</span><input type="search" data-ref-query value="${esc(state.query)}"
                placeholder="${isStore ? "尺码代码、匹配尺码、发货尺码…" : "尺码、代码、分类、车型白名单…"}"></label>
              <label><span>配对规则分类</span><select data-ref-category>
                <option value="">全部分类</option>${categoryOptions.map((name) => `<option value="${esc(name)}"${name === state.category ? " selected" : ""}>${esc(name)}</option>`).join("")}
              </select></label>
              <label><span>排序</span><select data-ref-order>
                <option value="">尺码代码顺序</option><option value="hot">配对记录从多到少</option>
                ${(isStore ? [["count", "匹配数从多到少"]] : [["short", "长上限从小到大"], ["long", "长上限从大到小"]])
                  .map(([value, label]) => `<option value="${value}"${value === state.order ? " selected" : ""}>${label}</option>`).join("")}
              </select></label>
              <button type="button" class="ref-reset" data-ref-reset>清除筛选</button>
            </div>
            <div class="rh-layout"><aside><strong>尺码池</strong><nav class="rh-nav" aria-label="尺码分组"></nav></aside>
              <div class="rh-main"><section class="length-overview" hidden aria-label="车长分布与尺码划分"></section><div class="rh-legend"><span><i></i> 长度范围</span><span>少 <em></em> 多</span>
              <span>每 5 cm 统计配对记录，同组统一刻度${isStore?" · 按发货尺码统计":""}</span></div>
              <div data-ref-cards></div></div>
            </div>
          </section>
          ${origin ? `<footer class="ref-source">${esc(sourceText(origin))}${sourceFile ? ` · ${esc(sourceFile)}` : ""}</footer>` : ""}
        ` : `<p class="ref-empty" role="status">${message}</p>`}
        <dialog class="ref-dialog" aria-labelledby="ref-dialog-title"></dialog>
      </section>`, "", { outline: false });
    if (!dataset) return;

    app.querySelector(".rh-export").onclick=()=>{
      const {name,rows}=window.SiteCommon.referenceExport();
      const keys=Object.keys(rows[0]||{});
      const csv=[keys,...rows.map(row=>keys.map(k=>row[k]))].map(row=>
        row.map(value=>'"'+String(value??"").replaceAll('"','""')+'"').join(",")).join("\r\n");
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
      link.download=name;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
    const query = app.querySelector("[data-ref-query]");
    const category = app.querySelector("[data-ref-category]");
    const order = app.querySelector("[data-ref-order]");
    query.oninput = () => {
      state.query = query.value;
      if(Object.values(state.catalog.codes).includes(state.query.trim().toUpperCase())){
        state.pool="";
        state.overviewScope=null;
        state.category=category.value="";
      }
      update(items, isStore);
    };
    category.onchange = () => { state.overviewScope=null; state.category = category.value; update(items, isStore); };
    order.onchange = () => { state.order = order.value; update(items, isStore); };
    app.querySelector("[data-ref-reset]").onclick = () => {
      state.query = query.value = "";
      state.pool = "";
      state.overviewScope=null;
      state.category = category.value = "";
      state.order = order.value = "";
      update(items, isStore);
      query.focus();
    };
    update(items, isStore);
  }

  const count = items => items.reduce((sum,item)=>sum+item.total,0);
  const cm = value => Number.isFinite(value) ? number.format(value/10) : "—";
  const range = item => item.lower == null ? "≤ "+cm(item.length) : cm(item.lower)+" – "+cm(item.length);
  const step = 50; // 5 cm, left-inclusive
  const binLabel = i => cm(i*step)+"–"+cm((i+1)*step)+" cm";
  const heatColor = n => n>=.75?"#0754b8":n>=.45?"#1684cc":n>=.2?"#20abb4":"#79cecb";
  function describe(item,key){
    const row=item.row||item.rule?.row||{};
    const region=key==="TM"?"US":key;
    const tolerance=Number(row["余量长上限_mm"]||regionData(region)?.length_tolerance);
    const lower=tolerance>0&&item.length>0?Math.max(0,item.length-tolerance):null;
    // Only the display name changes. Keep the exact regional size and rule ID for all queries.
    const generic=state.catalog.aliases[region]?.[item.size]||item.size;
    const code=state.catalog.codes[generic]||"";
    const pool=code[0]||(row["模式"]==="定制"?"专车定制":state.catalog.groups.find(([,name])=>name===row["分类"])?.[0]||item.categories.join(" / "));
    const bins=state.heat?.sources[key]?.[key==="TM"?item.size:row["规则ID"]];
    const values=Object.entries(bins||{}).map(([i,n])=>[+i,n]).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
    const total=values.reduce((sum,[,n])=>sum+n,0);
    return {...item,lower,pool,code,generic,values,total,ready:!!bins,peak:values[0]?.[1]||0};
  }

  function distribution(item,detail=false){
    if(!item.ready)return '<span class="rh-null">暂无同版统计</span>';
    if(!item.total)return '<span class="rh-null">暂无匹配记录</span>';
    const {max}=item.axis;
    const start=detail?Math.floor(Math.min(item.lower??Infinity,...item.values.map(([i])=>i*step))/step)*step:item.axis.start;
    const end=detail?Math.ceil(Math.max(item.length,...item.values.map(([i])=>(i+1)*step))/step)*step:item.axis.end;
    const x=mm=>(mm-start)*100/(end-start);
    const bars=item.values.map(([i,n])=>{
      const h=3+Math.sqrt(n/(detail?item.peak:max))*29;
      return `<rect data-heat-bin="${i}" x="${x(i*step)}%" y="${32-h}" width="${x(start+step)*.93}%" height="${h}" fill="${heatColor(n/max)}"><title>${binLabel(i)} · ${n} 条</title></rect>`;
    }).join("");
    const band=item.lower==null?"":`<rect x="${x(item.lower)}%" width="${x(item.length)-x(item.lower)}%" height="100%" fill="currentColor" opacity=".10"/>
      <line x1="${x(item.lower)}%" x2="${x(item.lower)}%" y2="100%" stroke="currentColor" opacity=".55"/>
      <line x1="${x(item.length)}%" x2="${x(item.length)}%" y2="100%" stroke="currentColor" opacity=".55"/>`;
    return `<svg class="rh-chart" aria-label="最集中 ${binLabel(item.values[0][0])}，${item.peak} 条" role="img" width="100%" height="32">${band}${bars}</svg>${detail?`<div class="rh-scale"><span>${cm(start)} cm</span><span>${cm(end)} cm</span></div>`:""}`;
  }

  function setAxes(items){
    const groups=new Map();
    for(const item of items){
      if(!groups.has(item.pool))groups.set(item.pool,[]);
      groups.get(item.pool).push(item);
    }
    for(const rows of groups.values()){
      const bounds=rows.flatMap(r=>[r.lower,r.length,...r.values.flatMap(([i])=>[i*step,(i+1)*step])]).filter(n=>n>0);
      const start=Math.floor(Math.min(...bounds)/250)*250;
      const end=Math.ceil(Math.max(...bounds)/250)*250;
      const axis={start,end,max:Math.max(1,...rows.map(r=>r.peak))};
      for(const row of rows)row.axis=axis;
    }
  }
  // The chart counts the whole vehicle category, even when a rule or code is filtered.
  function renderOverview(items,shown,isStore){
    const host=app.querySelector(".length-overview");
    const data=state.heat?.distribution?.[state.scope];
    host.hidden=!data;
    if(!data)return;
    const {categories,missing}=data;
    const id=r=>isStore?r.size:r.row["规则ID"];
    const groups=[...new Set(shown.map(r=>r.pool))];
    const pool=state.pool||(groups.length===1?groups[0]:"");
    const focus=shown.length?shown:items;
    const linked=Object.keys(categories).filter(name=>focus.some(r=>categories[name][id(r)]));
    const selected=pool&&categories[groupName(pool)]?[groupName(pool)]:
      state.category&&categories[state.category]?[state.category]:pool?linked:[];
    const scope=state.overviewScope??(selected.length?selected.join("|"):"");
    const names=scope?scope.split("|"):Object.keys(categories);
    const excluded=Object.entries(missing).reduce((sum,[k,n])=>sum+(!scope||names.includes(k)?n:0),0);
    const active=new Set(focus.map(id));
    const series=items.map((item,i)=>({
      item,key:id(item),color:["#0b65c9","#13a999","#7656c7","#3a93db","#bd5189","#3b7b80","#5968b7","#0a9382"][i%8]
    }));
    const colors=["#2573d4","#2d9b96","#635bc3","#da6495","#9f69c1","#1196b3","#497951","#ad7b3b"];
    const groupColors=new Map([...new Set(items.map(r=>r.pool))].map((k,i)=>[k,colors[i%colors.length]]));
    const other="var(--lo-other)",unmatched="#e88a28";
    const ranges=series.filter(s=>active.has(s.key)&&s.item.lower!=null);
    const bins=new Map(),totals=new Map();
    const sum=values=>values.reduce((a,b)=>a+b,0);
    for(const name of names){
      for(const [key,counts] of Object.entries(categories[name])){
        for(const [index,n] of Object.entries(counts)){
          const i=Number(index);
          if(!bins.has(i))bins.set(i,{total:0,counts:{}});
          const bin=bins.get(i);
          bin.total+=n;
          bin.counts[key]=(bin.counts[key]||0)+n;
          totals.set(key,(totals.get(key)||0)+n);
        }
      }
    }
    const total=sum([...totals.values()]),miss=totals.get("unmatched")||0;
    const matched=total-miss,inside=sum([...active].map(k=>totals.get(k)||0));
    const single=!!pool&&!!shown.length&&ranges.length>0;
    const limits=single?ranges.flatMap(s=>[s.item.lower,s.item.length]):[];
    if(!total){host.hidden=true;return}
    const start=Math.floor(Math.min(...[...bins.keys()].map(i=>i*step),...limits)/250)*250;
    const end=Math.ceil(Math.max(...[...bins.keys()].map(i=>(i+1)*step),...limits)/250)*250;
    const pos=mm=>(mm-start)*100/(end-start);
    const nBins=(end-start)/step;
    const bars=Array.from({length:nBins},(_,i)=>bins.get(i+start/step)||{total:0,counts:{}});
    const max=Math.max(...bars.map(b=>b.total));
    const peak=bars.findIndex(b=>b.total===max);
    const color=s=>!active.has(s.key)?other:single?s.color:groupColors.get(s.item.pool);
    const nameOf=s=>[s.item.code,s.item.size].filter(Boolean).join(" · ");
    const swatch=c=>`<i style="--swatch:${c}"></i>`;
    const fmt=n=>number.format(n);
    const mark=(value,c,k)=>value?`<span data-segment="${esc(k)}" style="height:${100*value/max}%;background:${c}"></span>`:"";
    const levels=[];
    const tracks=single?[...ranges].sort((a,b)=>a.item.lower-b.item.lower).map(s=>{
      const r=s.item;
      let level=levels.findIndex(last=>last<r.lower);
      if(level<0)level=levels.length;
      levels[level]=r.length;
      const label=nameOf(s)+" · "+range(r)+" cm";
      return `<button type="button" class="lo-range" data-rule="${esc(s.key)}" title="${esc(label)}" aria-label="${esc(label)}" aria-pressed="false"
        style="left:${pos(r.lower)}%;width:${pos(r.length)-pos(r.lower)}%;top:${level*23}px;--tone:${color(s)}"><b>${esc(r.code||r.size)}</b><span>${esc(r.code?r.size:"")}</span><small>${range(r)}</small></button>`;
    }).join(""):"";
    const title=scope?names.join("、"):"全部车型";
    const order=state.catalog.groups.map(([,label])=>label);
    const byClass=Object.keys(categories).sort((a,b)=>(order.indexOf(a)+1||99)-(order.indexOf(b)+1||99)).map((name,i)=>{
      const key=items.find(r=>groupName(r.pool)===name)?.pool;
      const counts={};
      for(const row of Object.values(categories[name]))for(const [bin,n] of Object.entries(row))counts[bin]=(counts[bin]||0)+n;
      return {name,counts,total:sum(Object.values(counts)),color:groupColors.get(key)||colors[i%colors.length]};
    });
    const classView=!scope&&!pool&&shown.length===items.length;
    const legends=[{name:"",total:sum(byClass.map(c=>c.total)),color:"var(--dim)"},...byClass];
    const legend=legends.map(c=>`<button type="button" data-class="${esc(c.name)}" aria-pressed="${scope===c.name}">
      ${swatch(c.color)}${esc(c.name||"全部车型")} <small>${fmt(c.total)}</small></button>`).join("");
    const inView=r=>r.length>0&&names.includes(r.category);
    const list=(action,label,n,style="")=>`<button type="button" class="lo-link" data-list="${action}" ${!n?"disabled":""}>
      ${style}${esc(label)} <b>${fmt(n)}</b></button>`;
    const partner=pool==="H"?"V":pool==="V"?"H":"";
    const shared=new Set(series.filter(s=>s.item.pool===partner).map(s=>s.key));
    const sharedCount=sum([...shared].map(key=>totals.get(key)||0));
    const rest=matched-inside-sharedCount;
    const cross=partner?`<span class="lo-shared">H ↔ V 共用尺码池
      ${list("shared",pool+" 类转用 "+partner+" 码",sharedCount,swatch("var(--lo-shared)"))}</span>`:"";
    const summary=single?list("active",groupName(pool)+"池命中",inside):"";
    const labelFor=s=>shared.has(s.key)?"共用池 "+s.item.code:nameOf(s);
    const labelColor=s=>shared.has(s.key)?"var(--lo-shared)":color(s);
    const classBars=(i)=>byClass.map(c=>mark(c.counts[i+start/step],c.color,c.name)).join("");
    const tickStep=[100,250,500,1000,1500,2000,2500].find(s=>s>=(end-start)/6)||5000;
    const ticks=[start];
    for(let x=Math.ceil(start/tickStep)*tickStep;x<end;x+=tickStep){
      if(pos(x)>=15&&pos(x)<=82)ticks.push(x);
    }
    ticks.push(end);
    const caption="每 5 cm 一档 · 点柱条、色带或记录数查看车型";
    host.innerHTML=`<div class="lo-head">
      <h2>车长分布与${isStore?"发货":"自动"}尺码</h2>
      <div class="lo-summary">${list("total","有车长记录",total)}${summary}<span>总匹配率 <b>${(100*matched/total).toFixed(1)}%</b></span>
      ${list("miss","未匹配",miss,swatch(unmatched))}${excluded?list("missing","缺车长",excluded):""}</div>
      <button class="lo-fold" type="button" aria-expanded="${!state.folded}">${state.folded?"展开":"收起"}</button>
      </div>
      <div class="lo-body" ${state.folded?"hidden":""}>
      <nav class="lo-legend" aria-label="按车型分类查看">${legend}</nav>
      <div class="lo-context">${cross}${rest?list("other","其他尺码",rest,swatch(other)):""}
      ${scope&&!legends.some(c=>c.name===scope)?`<span>${esc(title)}</span>`:""}<small>${caption}</small></div>
      <div class="lo-plot">
        <div class="lo-axis"><span>${fmt(max)} 条</span><span>${fmt(Math.round(max/2))}</span><span>0</span></div>
        <div class="lo-graph">
          <div class="lo-bars" role="slider" tabindex="0" aria-label="${esc(title)}车长分段记录数" aria-valuemin="0" aria-valuemax="${nBins-1}">
          ${bars.map((bin,i)=>`<div data-index="${i}">${classView?classBars(i):series.map(s=>mark(bin.counts[s.key],labelColor(s),s.key)).join("")+mark(bin.counts.unmatched,unmatched,"unmatched")}</div>`).join("")}
          </div>
          <div class="lo-ticks">${ticks.map(t=>`<span style="left:${pos(t)}%">${cm(t)}${t===end?" cm":""}</span>`).join("")}</div>
          ${single?`<div class="lo-tracks" style="height:${levels.length*23}px">${tracks}</div>`:""}
          <div class="lo-window" hidden></div>
          <div class="lo-cursor"></div>
        </div>
      </div>
      <div class="lo-readout"></div>
      </div>`;
    for(const choice of host.querySelectorAll("[data-class]"))choice.onclick=()=>{
      const value=choice.dataset.class;
      state.overviewScope=value;
      state.pool=items.find(r=>groupName(r.pool)===value)?.pool||"";
      state.category=state.query="";
      app.querySelector("[data-ref-query]").value="";
      app.querySelector("[data-ref-category]").value="";
      update(items,isStore);
      [...host.querySelectorAll("[data-class]")].find(b=>b.dataset.class===value)?.focus({preventScroll:true});
    };
    const actions={
      total:[title,inView,total],
      missing:["缺车长",r=>!r.length&&(!scope||names.includes(r.category)),excluded],
      miss:[title+" · 未匹配",r=>inView(r)&&r.key==="unmatched",miss],
      active:[title+" · 本池命中",r=>inView(r)&&active.has(r.key),inside],
      shared:[title+" · 共用池 "+partner+" 码",r=>inView(r)&&shared.has(r.key),sharedCount],
      other:[title+" · 其他尺码",r=>inView(r)&&r.key!=="unmatched"&&!active.has(r.key)&&!shared.has(r.key),rest]
    };
    host.onclick=e=>{
      const button=e.target.closest("[data-list]");
      if(button)showVehicles(button,...actions[button.dataset.list]);
    };
    const fold=host.querySelector(".lo-fold");
    fold.onclick=()=>{
      state.folded=!state.folded;
      fold.setAttribute("aria-expanded",String(!state.folded));
      fold.textContent=state.folded?"展开":"收起";
      host.querySelector(".lo-body").hidden=state.folded;
    };
    const plot=host.querySelector(".lo-bars"),marker=host.querySelector(".lo-cursor"),output=host.querySelector(".lo-readout");
    const windowBand=host.querySelector(".lo-window");
    let current=peak,pinned=null;
    const inspect=index=>{
      current=Math.max(0,Math.min(bars.length-1,index));
      const bin=bars[current];
      marker.hidden=false;
      marker.style.left=(current+.5)*100/nBins+"%";
      const absolute=current+start/step;
      const inBin=r=>inView(r)&&Math.floor(r.length/step)===absolute;
      const heading=title+" · "+binLabel(absolute);
      actions.bin=[heading,inBin,bin.total];
      const parts=[];
      const add=(label,n,c,filter)=>{
        if(!n)return;
        const key="segment"+parts.length;
        actions[key]=[heading+" · "+label,r=>inBin(r)&&filter(r),n];
        parts.push(list(key,label,n,swatch(c)));
      };
      if(classView){
        for(const c of byClass)add(c.name,c.counts[absolute],c.color,r=>r.category===c.name);
      }else{
        for(const s of series)add(labelFor(s),bin.counts[s.key],labelColor(s),r=>r.key===s.key);
        add("未匹配",bin.counts.unmatched,unmatched,r=>r.key==="unmatched");
      }
      output.innerHTML=list("bin",(current===peak?"峰值 ":"")+binLabel(absolute)+" ·",bin.total)+parts.join("");
      plot.setAttribute("aria-valuenow",current);
      plot.setAttribute("aria-valuetext",output.textContent);
    };
    const point=e=>{
      const rect=plot.getBoundingClientRect();
      inspect(Math.floor((e.clientX-rect.left)*nBins/rect.width));
    };
    plot.onpointermove=e=>{if(e.pointerType==="mouse")point(e)};
    plot.onclick=e=>{
      point(e);
      if(bars[current].total)showVehicles(plot,...actions.bin);
    };
    plot.onpointerleave=e=>{if(e.pointerType==="mouse"&&pinned)highlight(pinned)};
    plot.onkeydown=e=>{
      if(e.key==="Enter"||e.key===" "){
        e.preventDefault();
        inspect(current);
        if(bars[current].total)showVehicles(plot,...actions.bin);
        return;
      }
      const next={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:nBins-1,Escape:peak}[e.key];
      if(next==null)return;
      e.preventDefault();inspect(next);
    };
    function highlight(s){
      for(const part of plot.querySelectorAll("[data-segment]")){
        part.classList.toggle("lo-muted",!!s&&part.dataset.segment!==s.key&&part.dataset.segment!=="unmatched");
      }
      windowBand.hidden=!s;
      marker.hidden=!!s;
      if(!s){inspect(peak);return}
      const r=s.item;
      windowBand.style.cssText=`left:${pos(r.lower)}%;width:${pos(r.length)-pos(r.lower)}%;--tone:${color(s)}`;
      const inRange=type=>sum(names.map(n=>data.within[n]?.[s.key]?.[type]||0));
      const same=inRange("same"),different=inRange("other"),none=inRange("unmatched");
      const outside=(totals.get(s.key)||0)-same;
      const inRangeRows=r0=>inView(r0)&&r0.length>=r.lower&&r0.length<=r.length;
      const heading=nameOf(s)+" · "+range(r)+" cm";
      actions.range=[heading,inRangeRows,same+different+none,s.key];
      actions.same=[heading+" · 本码",r0=>inRangeRows(r0)&&r0.key===s.key,same];
      actions.different=[heading+" · 其他码",r0=>inRangeRows(r0)&&r0.key!==s.key&&r0.key!=="unmatched",different];
      actions.none=[heading+" · 未匹配",r0=>inRangeRows(r0)&&r0.key==="unmatched",none];
      actions.outside=[heading+" · 区间外",r0=>inView(r0)&&r0.key===s.key&&!inRangeRows(r0),outside];
      output.innerHTML=`<strong>${esc(heading)}</strong>
        ${list("range","区间内",same+different+none)}${list("same","本码",same,swatch(color(s)))}
        ${list("different","其他码",different,swatch(other))}${list("none","未匹配",none,swatch(unmatched))}
        ${outside?list("outside","区间外命中本码",outside):""}
        <small>仅按实车长度对照，配对还受车形、插片等条件影响。</small>`;
    }
    for(const button of host.querySelectorAll("[data-rule]")){
      const seriesItem=ranges.find(s=>s.key===button.dataset.rule);
      button.onmouseenter=()=>highlight(seriesItem);
      button.onfocus=()=>highlight(seriesItem);


      button.onclick=()=>{
        pinned=seriesItem;
        for(const b of host.querySelectorAll("[data-rule]"))b.setAttribute("aria-pressed",String(pinned?.key===b.dataset.rule));
        highlight(pinned);
        showVehicles(button,...actions.range);
      };
    }
    inspect(peak);
  }

  function update(items,isStore){
    const normalized=state.scope==="US"||isStore?window.FitMatch?.size(state.query):"";
    const tokens=(normalized||state.query).toLowerCase().split(/\s+/).filter(Boolean);
    const codeQuery=state.query.trim().toUpperCase();
    const byCode=Object.values(state.catalog.codes).includes(codeQuery);
    const filtered=items.filter(item=>{
      if(state.category&&!item.categories.includes(state.category))return false;
      if(byCode)return item.code===codeQuery;
      const values=isStore?[item.size,...item.matches,...Object.values(item.rule?.row||{})]:Object.values(item.row);
      const searchable=[...values,...item.categories,groupName(item.pool),item.code,item.generic].join(" ").toLowerCase();
      return tokens.every(token=>searchable.includes(token));
    });
    if(state.order==="count")filtered.sort((a,b)=>b.matches.length-a.matches.length);
    if(state.order==="short")filtered.sort((a,b)=>a.length-b.length);
    if(state.order==="long")filtered.sort((a,b)=>b.length-a.length);
    if(state.order==="hot")filtered.sort((a,b)=>b.total-a.total);
    const pools=[...new Set(items.map(item=>item.pool))];
    let shown=filtered.filter(item=>!state.pool||item.pool===state.pool);
    const onlyPool=state.pool||(new Set(shown.map(r=>r.pool)).size===1?shown[0].pool:"");
    const vehicleClass=groupName(onlyPool);
    const split=state.heat?.distribution?.[state.scope]?.categories[vehicleClass];
    if(split&&["H","V"].includes(onlyPool)){
      shown=shown.map(item=>{
        const values=Object.entries(split[rowId(item)]||{}).map(([i,n])=>[+i,n]).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
        return {...item,vehicleClass,values,total:values.reduce((n,pair)=>n+pair[1],0),peak:values[0]?.[1]||0};
      });
      if(state.order==="hot")shown.sort((a,b)=>b.total-a.total);
      setAxes(shown);
    }
    state.viewRows=shown;
    app.querySelector(".rh-export").disabled=!shown.length;
    window.SiteCommon.referenceExport=()=>({
      name:state.scope+"-尺码参考.csv",
      rows:shown.flatMap(item=>{
        const extra={"展示分组":groupName(item.pool),"尺码代码":item.code,"新通用尺码":item.code?item.generic:"","长下限(mm)":item.lower??"","长上限(mm)":item.length||"","配对记录数":item.ready?item.total:"","最集中车长":item.total?binLabel(item.values[0][0]):""};
        return isStore?item.matches.map(match=>({"发货尺码":item.size,"匹配尺码":match,...extra})):[{...item.row,...extra}];
      })
    });
    const nav=app.querySelector(".rh-nav");
    nav.innerHTML=["",...pools].map(name=>{
      const rows=name?filtered.filter(r=>r.pool===name):filtered;
      const label=groupName(name);
      return `<button type="button" data-pool="${esc(name)}" aria-pressed="${state.pool===name}">
        <b>${name&&name!==label?`<i>${esc(name)}</i>`:""}${esc(label||"全部分组")}</b><span>${rows.length}</span></button>`;
    }).join("");
    nav.onclick=e=>{
      const button=e.target.closest("[data-pool]");
      if(!button)return;
      state.pool=button.dataset.pool;
      if(!state.pool||!filtered.some(r=>r.pool===state.pool)){
        state.category=state.query="";
        app.querySelector("[data-ref-query]").value="";
        app.querySelector("[data-ref-category]").value="";
      }
      state.overviewScope=null;
      const top=app.querySelector(".rh-layout").getBoundingClientRect().top;
      if(top<70)window.scrollBy({top:top-78,behavior:"instant"});
      update(items,isStore);
      const active=[...nav.children].find(b=>b.dataset.pool===state.pool);
      active.focus({preventScroll:true});
      if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft=active.offsetLeft-nav.offsetLeft-12;
    };
    renderOverview(items,shown,isStore);
    app.querySelector(".ref-count").textContent=`${shown.length} / ${items.length} ${isStore?"个发货尺码":"条规则"}`;
    const openGroup=(trigger,rows,title)=>{
      const keys=new Set(rows.map(rowId));
      showVehicles(trigger,title,r=>keys.has(r.key)&&(!rows[0].vehicleClass||rows[0].vehicleClass===r.category),count(rows));
    };
    const totalButton=app.querySelector(".rh-total");
    totalButton.textContent=state.heat?number.format(count(shown))+" 条配对记录 ↗":"暂无同版配对统计";
    totalButton.disabled=!count(shown);
    totalButton.onclick=()=>openGroup(totalButton,shown,"当前筛选 · 配对记录");
    app.querySelector("[data-ref-cards]").innerHTML=shown.length?[...new Set(shown.map(r=>r.pool))].map(pool=>{
      const rows=shown.filter(r=>r.pool===pool);
      const {start,end}=rows[0].axis;
      return `<section class="rh-pool"><div class="rh-title"><h3>${esc(groupName(pool))}</h3>
        <span>${rows.length} 条规则${state.heat?`　<button type="button" class="lo-link" data-model-group="${esc(pool)}" ${count(rows)?"":"disabled"}>${number.format(count(rows))} 条 ↗</button>`:""}</span></div>
        <div class="rh-columns"><span>${isStore?"发货尺码":"匹配尺码"}</span><span>长下限 – 长上限 (cm)</span>
        <span class="rh-scale"><span>${cm(start)}</span><span>车长热度 · cm</span><span>${cm(end)}</span></span>
        <span>配对记录</span><span>关联资料</span></div>
        ${rows.map(item=>rowMarkup(item,isStore)).join("")}</section>`;
    }).join(""):'<p class="ref-empty">未找到匹配资料，请切换分组或清除筛选。</p>';
    for(const link of app.querySelectorAll("[data-model-group]")){
      const k=link.dataset.modelGroup;
      link.onclick=()=>openGroup(link,shown.filter(item=>item.pool===k),groupName(k)+" · 配对记录");
    }
  }

  function rowMarkup(item,isStore){
    const {size,row,index}=item;
    const region=isStore?"US":state.scope;
    let meta="";
    if(item.generic!==size)meta="通用 "+item.generic;
    else if(!item.code&&row?.["模式"]!=="定制")meta="代码待核";
    else if(region==="RU")meta=`OZON ${row["OZON尺码"]||"—"} · 发货 ${row["发货尺码"]||"—"}`;
    else meta=isStore?"匹配 "+item.matches.join(" / "):[row["版本"],row["车型白名单"]].filter(Boolean).join(" · ");
    const alternatives=isStore?item.matches.filter(match=>match!==size):[];
    return `<article class="rh-row ${isStore?"ref-shipment":"ref-rule"}" data-checked="1">
      <button type="button" class="rh-open" ${isStore&&!item.rule?"disabled":""} data-ref-rule="${region}:${isStore?item.rule?.index:index}" aria-label="查看 ${esc(size)} 的规则">
        <span class="rh-name">${badge(item)}<b>${esc(size)}</b>${meta?`<small title="${esc(meta)}">${esc(meta)}</small>`:""}</span>
        <span class="rh-limits">${item.length?range(item)+" cm":"未登记"}
          ${item.total?`<small>集中在 ${binLabel(item.values[0][0])}</small>`:""}</span>
        <span class="rh-plot">${distribution(item)}</span>
        <span class="rh-count" title="查看对应车型"><b>${item.ready?number.format(item.total):"—"}</b><small> 条</small></span>
      </button>
      ${window.FitLinks?.resources(size,state.scope)||""}
      ${alternatives.length?`<div class="ref-matches"><ul>${alternatives.map(match=>`<li>匹配 ${esc(match)}${window.FitLinks?.resources(match,"US")||""}</li>`).join("")}</ul></div>`:""}
    </article>`;
  }

  function heatDetail(item){
    if(!item?.total)return `<p class="rh-null">${item?.ready?"暂无匹配记录":"暂无同版统计"}</p>`;
    const sorted=[...item.values].sort((a,b)=>a[0]-b[0]);
    return `<section class="rh-detail"><h3>车长分布 <button type="button" data-model-bin="">${number.format(item.total)} 条记录 ↗</button></h3>
      <p>长下限 – 长上限　<b>${range(item)} cm</b></p>
      ${distribution(item,true)}

      <p>最集中　<b>${binLabel(item.values[0][0])}</b> · ${item.peak} 条（${(item.peak/item.total*100).toFixed(1)}%）</p>
      <details><summary>查看各长度段记录数</summary>
      ${sorted.map(([i,n])=>`<button type="button" class="rh-bin" data-model-bin="${i}"><span>${binLabel(i)}</span><i style="width:${100*n/item.peak}%"></i><b>${n}</b></button>`).join("")}
      </details><small>每段含起点、不含终点。长下限按长上限减允许余量计算，实际匹配还受车身、插片等条件影响。</small></section>`;
  }

  const modelCache=new Map();
  function rowId(item){return state.scope==="TM"?item.size:item.row["规则ID"]}
  async function loadVehicles(){
    const data=state.heat.distribution[state.scope];
    const url="data/generated/"+data.models+"?v="+data.sha256.slice(0,12);
    if(!modelCache.has(url)){
      const labels=new Map(state.items.map(r=>[rowId(r),[r.code,r.size].filter(Boolean).join(" · ")]));
      const request=getJson(url).then(({columns,rows})=>{
        const field=Object.fromEntries(columns.map((name,i)=>[name,i]));
        return rows.map(row=>{
          const read=k=>row[field[k]];
          const key=read("分组键"),length=Number(read("L-MM"));
          const name=[read("MAKE"),read("MODEL")].join(" ");
          const config=["结构","版本","CAB","BED"].map(read).filter(Boolean).join(" · ");
          const category=read("展示分类");
          const label=labels.get(key)||read("SIZE")||"未匹配";
          const year=read("YEAR");
          const years=year.replace(/(\d{4})[-–](\d{4})/g,(raw,start,end)=>
            end-start>0&&end-start<150?Array.from({length:end-start+1},(_,i)=>+start+i).join(" "):raw);
          return {name,config,category,label,key,length,year,id:read("DIMENSION-ID"),
            matched:read("匹配尺码"),reason:read("原因"),search:[...row,label,years].join(" ").toLowerCase()};
        });
      }).catch(e=>{modelCache.delete(url);throw e});
      modelCache.set(url,request);
    }
    return modelCache.get(url);
  }

  function showVehicles(trigger,title,test,expected,ruleKey){
    const dialog=app.querySelector(".ref-dialog");
    const nested=dialog.open;
    const content=dialog.querySelector(".ref-dialog-content");
    const savedScroll=dialog.scrollTop;
    const panel=document.createElement("div");
    panel.className="ref-dialog-content mv-list";
    panel.innerHTML=`<div class="ref-dialog-heading"><div><div class="ref-kicker">${esc(storeName(state.scope))} · 车型一览</div>
      <h2 id="models-title">${esc(title)}</h2></div><button type="button" data-mv-dismiss>${nested?"返回规则":"关闭"}</button></div>
      ${ruleKey?'<nav class="mv-filter"><button data-kind="all">区间全部</button><button data-kind="same">本码</button><button data-kind="other">其他码</button><button data-kind="miss">未匹配</button></nav>':""}
      <input type="search" aria-label="筛选车型一览" placeholder="品牌、车型、年份、尺码代码">
      <div class="mv-info" role="status">正在读取车型…</div><div class="mv-results"></div>
      <footer hidden><button type="button">上一页</button><span></span><button type="button">下一页</button></footer>`;
    if(nested)content.hidden=true;
    else dialog.replaceChildren();
    dialog.append(panel);
    dialog.classList.add("mv-open");
    dialog.setAttribute("aria-labelledby","models-title");
    const close=panel.querySelector("[data-mv-dismiss]");
    function cleanup(){
      dialog.classList.remove("mv-open");
      dialog.setAttribute("aria-labelledby","ref-dialog-title");
      panel.remove();
      if(nested)content.hidden=false;
      dialog.removeEventListener("cancel",cancel);
      dialog.removeEventListener("close",cleanup);
    }
    function cancel(e){
      e?.preventDefault();
      cleanup();
      dialog.scrollTop=savedScroll;
      trigger.focus({preventScroll:true});
    }
    dialog.addEventListener("close",cleanup);
    if(nested){
      dialog.addEventListener("cancel",cancel);
      close.onclick=()=>cancel();
      dialog.scrollTop=0;
      close.focus({preventScroll:true});
      enableDrag(dialog,panel.querySelector(".ref-dialog-heading"));
    }else{
      close.onclick=()=>dialog.close();
      openSheet(dialog,trigger);
    }
    const input=panel.querySelector("input"),info=panel.querySelector(".mv-info"),body=panel.querySelector(".mv-results");
    const footer=panel.querySelector("footer"),prev=footer.firstElementChild,next=footer.lastElementChild;
    const limit=20;
    let records=[],page=0,kind="all";
    const matches=(r,key)=>key==="all"||(key==="same"?r.key===ruleKey:key==="miss"?r.key==="unmatched":r.key!==ruleKey&&r.key!=="unmatched");
    const filters=panel.querySelectorAll("[data-kind]");
    for(const b of filters)b.onclick=()=>{kind=b.dataset.kind;page=0;renderList()};
    function renderList(){
      const terms=input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const found=terms.length?records.filter(r=>terms.every(t=>r.search.includes(t))):records;
      for(const b of filters)b.setAttribute("aria-pressed",String(kind===b.dataset.kind));
      const rows=kind==="all"?found:found.filter(r=>matches(r,kind));
      const grouped=new Map();
      for(const r of rows){
        if(!grouped.has(r.name))grouped.set(r.name,[]);
        grouped.get(r.name).push(r);
      }
      const start=page*limit;
      info.textContent=`${number.format(rows.length)} 条尺寸记录 · ${number.format(grouped.size)} 款车型`;
      footer.hidden=grouped.size<=limit;
      prev.disabled=!page;
      next.disabled=start+limit>=grouped.size;
      footer.querySelector("span").textContent=`${page+1} / ${Math.ceil(grouped.size/limit)}`;
      const groups=[...grouped.values()].slice(start,start+limit);
      body.innerHTML=groups.map(group=>{
        const first=group[0],last=group.at(-1);
        const lengths=first.length?cm(first.length)+(last.length!==first.length?"–"+cm(last.length):"")+" cm":"缺车长";
        const labels=[...new Set(group.map(r=>r.label))];
        const years=[...new Set(group.map(r=>r.year))].sort();
        const desc=group.length===1?[first.year,first.config].filter(Boolean).join(" · "):
          group.length+" 条 · "+years.slice(0,2).join("、")+(years.length>2?" 等":"");
        return `<details><summary><span><b>${esc(first.name)}</b><small>${esc(desc)}</small></span>
          <span><b>${lengths}</b><small>${esc(labels[0])}${labels.length>1?" 等 "+labels.length+" 种结果":""}</small></span></summary></details>`;
      }).join("")||"<p>没有符合条件的记录</p>";
      [...body.querySelectorAll("details")].forEach((detail,i)=>{
        detail.ontoggle=()=>{
          if(!detail.open||detail.children.length>1)return;
          detail.insertAdjacentHTML("beforeend",groups[i].map(r=>`<div class="mv-record">
            <b>${esc([r.year,r.config].filter(Boolean).join(" · "))}</b>
            <div>${esc([r.category,r.length?cm(r.length)+" cm":"缺车长",r.label,
              r.matched&&"匹配 "+SizeCodes.label(r.matched),r.reason].filter(Boolean).join(" · "))}</div>
            <small>${esc(r.id)}</small>
            ${r.key!=="unmatched"?FitLinks.resources(state.items.find(item=>rowId(item)===r.key)?.size,state.scope):""}
          </div>`).join(""));
        };
      });
    }
    function change(delta){
      page+=delta;renderList();dialog.scrollTop=0;
      body.querySelector("summary")?.focus({preventScroll:true});
    }
    prev.onclick=()=>change(-1);next.onclick=()=>change(1);
    input.oninput=()=>{page=0;renderList()};
    async function fetchList(){
      try{
        records=(await loadVehicles()).filter(test).sort((a,b)=>a.length-b.length||a.name.localeCompare(b.name));
        if(!panel.isConnected)return;
        if(expected!=null&&records.length!==expected)throw Error("数据版本不一致");
        renderList();
      }catch{
        modelCache.clear();
        info.innerHTML="<button type='button'>车型明细暂不可用，点此重试</button>";
        info.firstChild.onclick=fetchList;
      }
    }
    fetchList();
  }

  function showRuleVehicles(trigger,item,bin){
    const label=[item.code,item.size].filter(Boolean).join(" · ");
    const title=bin==null?label:label+"　"+binLabel(bin);
    showVehicles(trigger,title,r=>r.key===rowId(item)&&(!item.vehicleClass||r.category===item.vehicleClass)&&
      (bin==null||Math.floor(r.length/step)===bin),bin==null?item.total:item.values.find(([i])=>i===bin)?.[1]);
  }

  function enableDrag(dialog,handle){
      let start;
      handle.onpointerdown=e=>{
        if(!e.isPrimary||e.target.closest("button"))return;
        handle.setPointerCapture(e.pointerId);
        start=e.clientY;
      };
      handle.onpointerup=e=>{
        if(start==null)return;
        const delta=e.clientY-start;
        start=null;
        if(delta< -40)dialog.classList.add("rh-tall");
        if(delta>55){
          if(dialog.classList.contains("rh-tall"))dialog.classList.remove("rh-tall");
          else dialog.close();
        }
      };
      handle.onpointercancel=()=>{start=null};
  }

  function openSheet(dialog,trigger){
    trigger?.focus({preventScroll:true});
    dialog.onclose=()=>{
      dialog.classList.remove("rh-tall");
      trigger?.focus({preventScroll:true});
      if(history.state?.refSheet)history.back();
    };
    const y=scrollY;
    dialog.showModal();
    if(scrollY!==y)scrollTo(0,y);
    dialog.scrollTop=0;
    if(matchMedia("(max-width:760px)").matches){
      history.pushState({...history.state,refSheet:true},"");
      enableDrag(dialog,dialog.querySelector(".ref-dialog-heading"));
    }
  }

  function openRule(region, index) {
    const data = regionData(region);
    const item = ruleItems(region)[index];
    const dialog = app.querySelector(".ref-dialog");
    if (!item || !dialog) return;
    const sameVersion = state.rules?.source?.version && state.rules.source.version === state.groups?.source?.version;
    const mappings = state.scope === "US" && region === "US" && sameVersion ? storeKeys().flatMap((store) =>
      (state.groups?.stores?.[store] || []).filter(row => text(row["匹配尺码"]) === item.size)
        .map(row => `<a href="${esc(href(store, item.size))}">${esc(storeName(store))} · ${esc(row["发货尺码"])} <span aria-hidden="true">↗</span></a>`)) : [];
    const shipment=state.scope==="TM";
    const current=state.viewRows.find(r=>shipment?r.size===item.size:r.index===index);
    if(!current)return;
    dialog.innerHTML = `<div class="ref-dialog-content">
      <div class="ref-dialog-heading"><div><div class="ref-kicker">${region} 尺码规则</div>
        <h2 id="ref-dialog-title">${badge(current)} ${esc(item.size || "—")}</h2>
        <small>${esc(groupName(current.pool))}${current.generic!==item.size?" · 新通用尺码 "+esc(current.generic):""}</small></div>
        <form method="dialog"><button type="submit" autofocus>关闭</button></form></div>
      ${window.FitLinks?.resources(item.size,state.scope)||""}
      ${heatDetail(current)}
      ${shipment?`<div class="ref-related ref-matches"><h3>归入此发货尺码的匹配尺码</h3><ul>${current.matches.map(code=>`<li><a href="${esc(href("US",code))}">${esc(code)} ↗</a>${window.FitLinks?.resources(code,"US")||""}</li>`).join("")}</ul></div>`:""}
      <h3>${shipment?"US 发货尺码规则":"规则明细"}</h3>
      <dl>${data.headers.map((field) => {
        const raw = text(item.row[field]);
        let value = raw || "—";
        if (raw && (fields[field] || field === "长上限")) value = mm(raw);
        if (field === "插片指数上限" && raw === "999") value = "不限（999）";
        return `<div><dt>${esc(field==="尺码池"?"配对规则池":fields[field] || field)}</dt><dd>${esc(value)}</dd></div>`;
      }).join("")}</dl>
      ${mappings.length ? `<div class="ref-related"><h3>该匹配尺码的店铺发货去向</h3>${mappings.join("")}</div>` : ""}
    </div>`;
    // Offer a filter only for the same regional SIZE column. A shipment code
    // or an alternate market's similarly named size need not mean the same thing.
    if (item.size && state.scope === region && window.frameElement?.dataset.filterMarket === region) {
      const apply = document.createElement("button");
      apply.type = "button";
      apply.className = "ref-apply";
      apply.dataset.applySize = item.size;
      apply.dataset.applyMarket = region;
      apply.textContent = "在配对结果中筛选 " + item.size;
      dialog.querySelector(".ref-dialog-heading").after(apply);
    }
    openSheet(dialog,document.activeElement);
    for(const b of dialog.querySelectorAll("[data-model-bin]")){
      b.onclick=()=>showRuleVehicles(b,current,b.dataset.modelBin===""?null:Number(b.dataset.modelBin));
    }
    const query=shipment?{market:"US",store:"TM",shipping:item.size}:{market:region,size:item.size};
    window.FitLinks?.mount(dialog.querySelector(".ref-dialog-content"),query);
  }

  window.addEventListener("popstate",()=>app.querySelector(".ref-dialog[open]")?.close());
  app.addEventListener("click", (event) => {
    if(!event.target.closest("a,button,summary,li"))event.target.closest(".rh-row")?.querySelector(".rh-open")?.click();
    const button = event.target.closest("[data-ref-rule]");
    if (button) {
      const [region, index] = button.dataset.refRule.split(":");
      const item=state.viewRows.find(r=>state.scope==="TM"?r.rule?.index===Number(index):r.index===Number(index));
      if(item?.total&&event.target.closest("[data-heat-bin],.rh-count")){
        const bin=event.target.closest("[data-heat-bin]")?.dataset.heatBin;
        showRuleVehicles(button,item,bin==null?null:Number(bin));
        return;
      }
      button.focus({preventScroll:true});
      openRule(region, Number(index));
    }
    if (event.target.matches(".ref-dialog")){
      const r=event.target.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>=r.right||event.clientY<r.top||event.clientY>=r.bottom)event.target.close();
    }
  });
  window.addEventListener("hashchange", () => {
    const focusScope = document.activeElement?.matches(".ref-scope");
    readLocation();
    render();
    if (focusScope) app.querySelector(".ref-scope.is-current")?.focus({ preventScroll: true });
  });
  readLocation();
  render();
  Promise.allSettled([getJson("data/generated/size-rules.json"), getJson("data/generated/store-groups.json"),getJson("data/generated/size-reference-heat.json")])
    .then(([rules, groups, heat]) => {
      state.rules = rules.status === "fulfilled" ? rules.value : null;
      state.groups = groups.status === "fulfilled" ? groups.value : null;
      const stats=heat.value;
      if(stats?.catalog)state.catalog=stats.catalog;
      if(stats?.step_mm===step&&stats.version===state.rules?.source?.version)state.heat=stats;
      state.loading = false;
      readLocation();
      render();
    });
})();
