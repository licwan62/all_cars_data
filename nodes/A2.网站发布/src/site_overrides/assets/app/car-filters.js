/* Search and the advanced panel share the existing market switch. */
(() => {
  const markets={US:"美国",RU:"俄罗斯",EU:"欧洲"};
  const split=value=>{
    const match=/(?:^|\s)(?:(?:市场|market)\s*[:=：]\s*)?(us|ru|eu|美国|俄罗斯|欧洲)(?=\s|$)/i.exec(value);
    if(!match||value.slice(0,match.index).split('"').length%2===0)return {query:value};
    const token=match[1].toUpperCase();
    return {market:markets[token]?token:Object.keys(markets).find(k=>markets[k]===token),
      query:(value.slice(0,match.index)+" "+value.slice(match.index+match[0].length)).trim()};
  };
  const query=new URLSearchParams(location.search);
  const initial=split(query.get("q")||"");
  const requested=initial.market||query.get("market")?.toUpperCase();
  const market=Object.hasOwn(markets,requested)?requested:"";
  let sync=()=>{};
  function bind(app,state,update){
    const $=s=>app.querySelector(s);
    const input=$(".global-search-input");
    const filters=$('[data-pane=filters]'),more=$('[data-pane=more]');
    input.placeholder="车型、尺码、尺码代码或市场";
    const selectMarket=(code,keepFocus)=>{
      const button=$('[data-sidebar-source="'+code+'"]');
      if(!button)return;
      const url=new URL(location.href);
      for(const key of ["kind","make","model","dimension","pattern"])url.searchParams.delete(key);
      url.searchParams.set("market",code);
      if(state.query)url.searchParams.set("q",state.query);
      else url.searchParams.delete("q");
      history.replaceState(history.state,"",url);
      button.click();
      if(keepFocus)$(".global-search-input").focus({preventScroll:true});
    };
    function picker(){
      const box=document.createElement("div");
      box.className="market-options";
      box.setAttribute("role","group");
      box.setAttribute("aria-label","国家与市场");
      for(const [code,name] of Object.entries(markets)){
        const b=document.createElement("button");
        b.type="button";
        b.textContent=code+" "+name;
        b.dataset.marketCode=code;
        b.setAttribute("aria-pressed",String(code===$("[data-sidebar-source].is-active")?.dataset.sidebarSource));
        b.onpointerdown=event=>event.preventDefault();
        b.onclick=()=>selectMarket(code,!more.contains(b));
        box.append(b);
      }
      return box;
    }
    const title=more.querySelector("h2");
    title.textContent="高级操作";
    title.insertAdjacentHTML("afterend","<h3>国家与市场</h3>");
    title.nextElementSibling.after(picker());
    more.querySelector('[data-shortcut=market] span').textContent="切换批次";
    const searchMarkets=picker();
    input.closest(".global-search").append(searchMarkets);
    const updatePicker=()=>{searchMarkets.hidden=!!input.value.trim()};
    input.addEventListener("input",updatePicker);
    input.addEventListener("focus",updatePicker);
    updatePicker();
    let timer;
    input.addEventListener("input",event=>{
      clearTimeout(timer);
      if(event.isComposing)return;
      if(split(input.value).market)timer=setTimeout(()=>{
        if(input.isConnected && document.activeElement===input)useMarket(event);
      },380);
    },true);
    // Leave other terms for the existing model and year parser.
    function useMarket(event){
      if(event.isComposing||input.closest(".lens-on"))return;
      const {market,query}=split(input.value);
      if(!market)return;
      event.stopImmediatePropagation();
      event.preventDefault();
      input.value=query;
      state.query=query;
      selectMarket(market,true);
      const next=$(".global-search-input");
      if(next!==input)next.dispatchEvent(new Event("input",{bubbles:true}));
    }
    input.addEventListener("input",e=>{
      if(/\s$/.test(input.value)||e.inputType==="insertFromPaste"||e.data?.length>2)useMarket(e);
    },true);
    input.addEventListener("keydown",e=>{
      if(e.key!=="Enter"||e.isComposing||e.keyCode===229)return;
      // Let a complete query reach the AI handler even before the market debounce.
      if(split(input.value).market&&window.SizeCodes?.isQuery(split(input.value).query)){
        useMarket(e);
        return;
      }
      if(split(input.value).query.trim()&&$("[data-smart-car]"))return;
      useMarket(e);
    },true);
    const quick=filters.querySelector(".quick-filters");
    const extras=document.createElement("details");
    extras.className="car-spec-filter";
    extras.innerHTML=`<summary>车身、尺寸与排序</summary>
      <div class="quick-filters">${[["TYPE","车身"],["SHAPE","车形"],["版本","版本"],["CAB","驾驶室"],["BED","货箱"]].map(([key,name])=>
      `<label><span>${name}</span><select class="search-select" data-quick-field="${key}" aria-label="${name}"></select></label>`).join("")}</div>
      <div class="car-ranges"></div>
      <label class="car-sort">排序<select class="search-select" data-car-order>
        <option value="">默认顺序</option><option value="销量合计">销量从高到低</option>
        <option value="市场潜力">市场潜力从高到低</option><option value="short">车长从短到长</option>
        <option value="long">车长从长到短</option></select></label>`;
    quick.after(extras);
    extras.append(filters.querySelector("[data-research]").closest("label"));
    const output=document.createElement("details");
    output.className="car-extra-actions";
    output.innerHTML="<summary>导出与表格设置</summary>";
    more.querySelector(".match-shortcuts").after(output);
    for(const sel of ["[data-shortcut=csv]","[data-export-results]","[data-open-settings]"]){
      const button=more.querySelector(sel);
      if(button)output.append(button);
    }
    const ranges=extras.querySelector(".car-ranges");
    const order=extras.querySelector("[data-car-order]");
    function refresh(){
      state.resultPage=1;
      state.resetResultScroll=true;
      state.openFilter="";
      update();
    }
    order.onchange=()=>{
      const v=order.value;
      state.sortField=["short","long"].includes(v)?"L-"+state.dimensionUnit.toUpperCase():v;
      state.sortDirection=v==="short"||!v?"asc":"desc";
      refresh();
    };
    const foot=document.createElement("div");
    foot.className="car-filter-actions";
    const clear=filters.querySelector(".search-reset");
    clear.textContent="重置";
    const done=document.createElement("button");
    done.type="button";
    done.onclick=()=>MatchUI.close(true);
    foot.append(clear,done);
    filters.append(foot);
    const count=app.querySelector(".search-summary");
    const showCount=()=>{done.textContent="查看结果"+(count.dataset.count?" · "+count.dataset.count:"")};
    new MutationObserver(showCount).observe(count,{attributes:true,attributeFilter:["data-count"]});
    sync=()=>{
      const code=["US","RU","EU"].includes(state.selectedSource)?state.selectedSource:"US";
      for(const b of app.querySelectorAll("[data-market-code]"))b.setAttribute("aria-pressed",String(code===b.dataset.marketCode));
      const unit=state.dimensionUnit.toUpperCase();
      if(ranges.dataset.unit!==unit){
        ranges.dataset.unit=unit;
        ranges.replaceChildren();
        for(const [axis,label] of [["L","车长"],["W","车宽"],["H","车高"],["长度余量","长度余量"]]){
          const key=axis.length===1?axis+"-"+unit:axis;
          const line=document.createElement("div");
          line.innerHTML=`<span>${label} · ${unit}</span>`;
          for(const [id,name] of [["min","最小"],["max","最大"]]){
            const n=document.createElement("input");
            n.type="number";n.step="any";n.inputMode="decimal";n.placeholder=name;
            n.setAttribute("aria-label",label+name+"值");
            n.dataset.rangeKey=key;
            n.dataset.bound=id;
            n.onchange=()=>{
              const range={...state.columnFilters[key],[id]:n.value};
              if(range.min && range.max && +range.min>+range.max){
                [range.min,range.max]=[range.max,range.min];
              }
              if(range.min||range.max)state.columnFilters[key]=range;
              else delete state.columnFilters[key];
              refresh();
            };
            line.append(n);
          }
          ranges.append(line);
        }
      }
      for(const n of ranges.querySelectorAll("input"))n.value=state.columnFilters[n.dataset.rangeKey]?.[n.dataset.bound]||"";
      for(const select of extras.querySelectorAll("select[data-quick-field]")){
        select.closest("label").hidden=["CAB","BED"].includes(select.dataset.quickField)&&state.vehicleKind==="nonpick";
      }
      order.value=state.sortField==="L-"+unit?(state.sortDirection==="desc"?"long":"short"):state.sortField;
      showCount();
    };
    sync();
  }
  function kind(value){
    if(value===initial.query && ["pick","nonpick"].includes(query.get("kind")) && new URLSearchParams(location.search).has("kind"))return query.get("kind");
    const term=value.trim().replace(/^SIZE="?([^"]+)"?$/i,"$1");
    const size=window.FitMatch?.size(term);
    if(size)return size.startsWith("PK-")?"pick":"nonpick";
    return "";
  }
  function restrict(records,state){
    if(state.selectedSource!=="US"||state.query!==initial.query||!query.has("model")||!query.has("make"))return records;
    const item=window.FitMatch?.pattern(query.get("pattern"));
    const selected=records.filter(r=>r.model===query.get("model") && r.make===query.get("make") &&
      (!item?.years.length||item.years.some(y=>r.years.some(year=>year>=+y.start&&year<=+y.end))));
    return selected.length?selected:records;
  }
  window.CarFilters={bind,initial,market,kind,restrict,refresh:()=>sync()};
})();
