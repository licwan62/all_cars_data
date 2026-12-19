// Group only after applying the active market, batch, query and filters.
// The compressed label identifies one displayed model. Coverage comes from its actual source intervals.
(function(root,factory){
  const node=typeof module==="object"&&module.exports;
  const api=factory(node?require("./size-evolution-data.js"):null);
  if(node)module.exports=api;
  else root.VehicleCards=api;
})(globalThis,function(data){
  "use strict";
  const text=value=>String(value??"").trim();
  const esc=value=>text(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const unique=values=>[...new Set(values.filter(Boolean))];
  const evolution=()=>data||window.SizeEvolutionData;
  function group(records,filterYears=[],research="",market="US"){
    const groups=new Map();
    for(const record of records){
      const make=text(record.make||record.values.MAKE),model=text(record.model||record.values.MODEL);
      const key=JSON.stringify([record.directory,make,model||record.recordKey||record.values["DIMENSION-ID"]]);
      if(!groups.has(key))groups.set(key,{key,make,model,records:[],filterYears,research,market});
      groups.get(key).records.push(record);
    }
    return [...groups.values()];
  }
  function intervalsFor(raw,years){
    // A raw discontinuous year sequence must not be expanded to its enclosing range.
    if(evolution())return evolution().parseYearIntervals(raw,years).intervals;
    return text(raw).split(/[/;,，、]/).flatMap(part=>{
      const m=part.trim().match(/^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/);
      return m?[{startYear:+m[1],endYear:+(m[2]||m[1])}]:[];
    });
  }
  const range=(a,b)=>a===b?String(a):`${a}–${b}`;
  const lengthText=(mm,unit)=>Number(mm)>0?String(Math.round(Number(mm)*({mm:1,cm:.1,in:1/25.4}[unit]||1)*10)/10):"—";
  function describe(group,unit,filterYears=group.filterYears||[]){
    const rows=[],covered=new Set(),lengths=[];
    const wanted=new Set(filterYears);
    const include=year=>(!wanted.size||wanted.has(year))&&
      (group.research!=="classic"||year<1990)&&(group.research!=="modern"||year>=1990);
    for(const record of group.records){
      const sources=record.sources?.length?record.sources:[null];
      for(const source of sources){
        const v=source||record.values;
        const intervals=intervalsFor(v.YEAR||(!source&&record.year),source?[]:record.years);
        let end=0;
        for(const {startYear,endYear} of intervals){
          for(let year=startYear;year<=endYear;year++){
            if(include(year)){covered.add(year);end=year}
          }
        }
        // A compressed record can cover several different source configurations.
        if(!end&&(wanted.size||["classic","modern"].includes(group.research)))continue;
        const type=text(v.TYPE||v["结构"]||record.type||record.construct);
        const model=text(v.MODEL||record.model);
        const cab=text(v.CAB),bed=text(v.BED);
        const config=unique([model!==group.model?model:"",type,text(v["版本"]),text(v["代际"]),cab,
          bed?`货箱 ${bed}`:"",text(v["BED-TYPE"])]).join(" · ")||"未标注配置";
        const size=text(v.SIZE||record.values.SIZE||record.size)||"未匹配";
        const length=Number(v["L-MM"]);
        if(length>0)lengths.push(length);
        rows.push({record,source,values:v,end,intervals,type,config,size,
          year:intervals.map(i=>range(i.startYear,i.endYear)).join(" / ")||text(v.YEAR)||"年款未标注"});
      }
    }
    // A four-digit search term can also be a model name, e.g. Peugeot 2008.
    if(!rows.length&&wanted.size)return describe(group,unit,[]);
    rows.sort((a,b)=>b.end-a.end || a.config.localeCompare(b.config,"zh-CN",{numeric:true}) ||
      Number(b.values["L-MM"])-Number(a.values["L-MM"]));
    const years=[...covered].sort((a,b)=>b-a);
    const coverage=years.length?range(years.at(-1),years[0]):"—";
    const length=lengths.length?range(lengthText(Math.min(...lengths),unit),lengthText(Math.max(...lengths),unit)):"—";
    return {group,rows,years,coverage,length,types:unique(rows.map(r=>r.type)),
      sizes:unique(rows.map(r=>r.size)),unit};
  }
  function chip(size,market){
    const code=window.SizeCodes?.code(size,market)||window.matchChartCodes?.[size]||size;
    const family=/^PK-/i.test(size)?"pickup":/^[cash]/i.test(code)?code[0].toLowerCase():"other";
    const unavailable=/未匹配|待核|无可用|数据不全|^NULL$/i.test(size);
    return `<span class="model-chip" data-family="${unavailable?'none':family}">${esc(window.SizeCodes?.label(size,market)||size)}</span>`;
  }
  // Body silhouettes indicate shape only. Real photographs require a specific configuration and year.
  const profiles={
    sedan:["Q54 17 69 15Q88 13 101 16L134 30","M43 30Q64 15 80 18L79 30ZM84 18Q101 17 124 29L84 30Z"],
    coupe:["Q61 13 79 15Q108 14 141 31","M45 30Q68 15 88 19L87 30ZM91 19L124 30H91Z"],
    hatch:["Q56 12 73 11Q100 9 127 14L146 29","M43 30Q61 12 80 15L79 30ZM84 15L109 16L117 28L84 30ZM113 16L125 17L136 27L121 28Z"],
    suv:["L60 12Q66 6 89 7L132 9L150 29","M44 30L63 13Q68 10 79 11L78 30ZM83 11L111 12L115 28L83 30ZM115 12L130 13L142 27L119 28Z"],
    pickup:["L57 11Q61 8 74 8H98L101 27H155","M42 29L60 12H71L70 29ZM75 12H94L97 29H75Z"]
  };
  function profile(type){
    const shape=/pickup|truck/i.test(type)?"pickup":/suv|van|wagon/i.test(type)?"suv":
      /hatch/i.test(type)?"hatch":/coupe|convertible/i.test(type)?"coupe":"sedan";
    const [roof,glass]=profiles[shape];
    const wheels=[34,132].map(x=>`<g transform="translate(${x},49)"><circle r="11.7" fill="#24364b"/><circle r="7.4" fill="#dde7f3"/>
      <circle r="5" fill="#758ba6"/><circle r="2" fill="#eef6ff"/></g>`).join("");
    return `<svg viewBox="0 0 168 66" aria-hidden="true">
      <ellipse cx="84" cy="60" rx="78" ry="3.5" fill="currentColor" opacity=".12"/>
      <path d="M4 49L7 38Q11 33 35 30${roof}L158 32L162 47L156 51H10Z" fill="var(--car-metal)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M8 41L156 33L157 41L141 42L119 46H44L24 42Z" fill="currentColor" opacity=".18"/>
      <path d="${glass}" fill="var(--car-window)"/><path d="M49 47L115 44M79 32V46M64 35h7M101 33h7" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".74"/>
      <path d="M7 40L9 37L24 35L18 40Z" fill="#f9fcff"/><path d="M145 33H158L159 37H151Z" fill="#c55452"/>
      ${wheels}</svg>`;
  }
  function distribution(rows,sizes,market){
    const count=new Map(sizes.map(size=>[size,0]));
    for(const row of rows)count.set(row.size,count.get(row.size)+1);
    return `<span class="model-distribution"><b>各尺码对应的配置记录</b>${[...count].sort((a,b)=>b[1]-a[1]).map(([size,n])=>
      `<span class="model-frequency">${chip(size,market)}<span class="model-bar"><i style="width:${100*n/rows.length}%"></i></span><span>${n} 条</span></span>`
    ).join("")}</span>`;
  }
  function yearMatches(group,unit){
    if(!group.yearHits?.length)return "";
    const items=group.yearHits.map(({source,record,years},i)=>{
      const year=window.SizeViewerData.matchedYearLabel(years,source.YEAR);
      const config=unique([source.TYPE,source["版本"],source.CAB,source.BED]).join(" · ");
      const dims=["L","W","H"].map(k=>lengthText(source[k+"-MM"],unit)).join(" × ");
      return `<button type="button" data-year-hit="${i}" title="查看车型演变"><span><mark>${esc(year)}</mark> ${year!==source.YEAR?esc(source.YEAR):""}</span>
        ${chip(record.size||record.values.SIZE,group.market)}<small>${esc(config)} · ${dims} ${esc(unit.toUpperCase())}</small></button>`;
    });
    return `<details open class="card-year-hits"><summary>匹配年款 · ${items.length} 条</summary>${items.join("")}</details>`;
  }
  function markup(groups,unit,allowSelect){
    const {icon}=window.SiteUI;
    const cards=groups.map((group,i)=>{
      const {types,coverage,rows,years,sizes,length}=describe(group,unit);
      const body=groups.length>1&&types.length>2?types.slice(0,2).join(" / ")+" +"+(types.length-2):types.join(" / ");
      const title=esc([group.make,group.displayModel||group.model].join(" "));
      const breakdown=groups.length===1 && sizes.length>1;
      const sizeCount=sizes.some(s=>s.length>8)?2:3;
      return `<article class="model-card" data-model-card="${i}">
        <div class="model-open">
          <span class="model-brand">${esc(group.make)}</span>
          <span class="model-identity">
            <span class="model-name">${esc(group.displayModel||group.model||"未标注车型")}</span>
            <span class="model-body" title="${esc(types.join(" / "))}">${esc(body||"未标注车身")}</span>
          </span>
          <span class="model-art" aria-hidden="true">${profile(rows[0]?.type||"")}</span>
          <span class="model-stats">
            <span title="实际覆盖 ${years.length} 个年款"><small>年款跨度</small><b>${coverage}</b></span>
            <span><small>车长 · ${unit.toUpperCase()}</small><b>${length}</b></span>
            <span><small>配置记录</small><b>${rows.length} 条</b></span>
          </span>
          ${group.yearHits?.length?yearMatches(group,unit):group.sourceGap?'<span class="card-year-hits">压缩范围内未找到对应的来源记录</span>':breakdown?distribution(rows,sizes,group.market):""}
          <span class="model-options"><span class="model-sizes">${breakdown?`<small>${sizes.length} 种配对结果</small>`:
            sizes.slice(0,sizeCount).map(size=>chip(size,group.market)).join("")+(sizes.length>sizeCount?`<small>+${sizes.length-sizeCount}</small>`:"")}</span>
          <button type="button" class="model-more" data-open-model="${i}" aria-label="查看 ${title} 的年款与配对尺码">年款配对${icon("right",15)}</button></span>
        </div>
        ${allowSelect?`<label class="model-check" title="选择该车型当前筛选范围内的全部记录"><input class="evolution-select" type="checkbox" data-card-select="${i}" aria-label="选择 ${title} 的全部匹配记录"></label>`:""}
      </article>`;
    }).join("");
    return `<div class="size-results-wrap card-scroll" aria-label="按车型浏览"><div class="model-grid">${cards}</div></div>`;
  }

  function bindSheet(dialog,handle){
    const close = handle.querySelector("[data-close-model],[data-detail-close]");
    const mobile = matchMedia("(max-width:760px)");
    if (mobile.matches && close) {
      close.innerHTML = window.SiteUI.icon("left", 20);
      close.setAttribute("aria-label","返回");
      handle.prepend(close);
      const key = dialog.className;
      history.pushState({...history.state, vehicleSheet:key}, "");
      const back = () => {
        if (history.state?.vehicleSheet !== key && dialog.open) dialog.close();
      };
      window.addEventListener("popstate",back);
      dialog.addEventListener("close",()=>{
        window.removeEventListener("popstate",back);
        if(history.state?.vehicleSheet===key)history.back();
      },{once:true});
    }
    if(!dialog.classList.contains("insights"))foldSpecs(dialog);
    window.CarMobile?.vehicleDetail(dialog,handle);
  }
  function foldSpecs(dialog){
    const vehicle = dialog.querySelector('[data-detail-panel="vehicle"]');
    const start = vehicle?.querySelector(".detail-history, [data-detail-photos]");
    if (start) {
      const more = document.createElement("details");
      more.className = "vehicle-specs";
      more.innerHTML = "<summary>尺寸历史、车形与完整参数</summary>";
      while(start.nextSibling)more.append(start.nextSibling);
      more.querySelector("summary").after(start);
      vehicle.append(more);
    }

  }
  function presentRecord(dialog,trigger,context){
    const host=trigger?.closest?.(".model-records");
    window.VehicleInsights?.attach(dialog,trigger,context);
    if(!host){
      bindSheet(dialog,dialog.querySelector(".vehicle-detail-head"));
      dialog.showModal();
      return;
    }
    // Keep the entire configuration in the same scrollable sheet, including the
    // original images, comparison, copy actions and analysis handlers.
    const entry=trigger.closest(".year-entry");
    const header=dialog.querySelector(".vehicle-detail-head");
    header.hidden=true;
    if(!window.VehicleInsights)foldSpecs(dialog);
    header.querySelector("[autofocus]")?.removeAttribute("autofocus");
    dialog.classList.add("inline-vehicle");
    // Even a non-modal dialog can receive the browser's top close request.
    // Forward it to the sheet so Escape always goes back to compressed rows.
    dialog.closedBy="closerequest";
    dialog.oncancel=event=>{event.preventDefault();host.close()};
    dialog.onclose=()=>{if(dialog.isConnected)trigger.setAttribute("aria-expanded","false")};
    entry.after(dialog);
    dialog.show();
    trigger.focus({preventScroll:true});
    const list=host.querySelector(".record-content");
    list.scrollTop+=entry.getBoundingClientRect().top-list.getBoundingClientRect().top-parseFloat(getComputedStyle(list).paddingTop);
  }

  // Keep A1 boundaries even when a search or an incoming link opened the A0 table.
  // The same size can recur later with a different body or a gap in model years.
  const byDimension=new WeakMap();
  function indexCompression(full,compressed){
    const links=new Map();
    for(const parent of compressed){
      for(const source of parent.sources||[]){
        const id=source["DIMENSION-ID"];
        if(!id)continue;
        if(!links.has(id))links.set(id,[]);
        links.get(id).push({parent,source});
      }
    }
    for(const record of full){
      const refs=links.get(record.values["DIMENSION-ID"]);
      if(refs?.length)byDimension.set(record.values,refs);
    }
  }
  function coverage(rows){
    const intervals=rows.flatMap(r=>r.intervals).sort((a,b)=>a.startYear-b.startYear);
    const spans=[];
    for(const {startYear,endYear} of intervals){
      const last=spans.at(-1);
      if(last && last[1]+1>=startYear)last[1]=Math.max(last[1],endYear);
      else spans.push([startYear,endYear]);
    }
    return spans.map(span=>range(...span)).join(" / ")||rows[0].year;
  }
  function compressedRows(rows){
    const groups=new Map();
    function add(parent,row){
      if(!groups.has(parent))groups.set(parent,[]);
      groups.get(parent).push(row);
    }
    for(const row of rows){
      if(row.source){add(row.record,row);continue}
      const refs=byDimension.get(row.values)||[];
      const parents=new Set();
      for(const {parent,source} of refs){
        if(parents.has(parent)||text(parent.size)!==row.size)continue;
        const clip=intervalsFor(source.YEAR,[]);
        const part=row.intervals.flatMap(r=>clip.map(i=>({
          startYear:Math.max(r.startYear,i.startYear),endYear:Math.min(r.endYear,i.endYear)
        }))).filter(i=>i.startYear<=i.endYear);
        if(!part.length)continue;
        parents.add(parent);
        const member={...row,intervals:part};
        member.year=coverage([member]);
        add(parent,member);
      }
      if(!parents.size)add(row.record,row);
    }
    return Array.from(groups,([parent,members])=>({
      parent,members,year:coverage(members),size:members[0].size,
      config:unique([parent.values?.TYPE||members[0].type,parent.values?.["版本"],
        parent.values?.CAB,parent.values?.BED && "货箱 "+parent.values.BED]).join(" · ")||members[0].config
    }));
  }
  function open(group,options,trigger){
    const {icon}=window.SiteUI;
    const {unit,openRecord}=options;
    const requestedYear=group.filterYears.length===1?group.filterYears[0]:null;
    const {rows,years}=describe(group,unit,requestedYear?[]:group.filterYears);
    const panel=document.createElement("dialog");
    panel.className="model-detail-sheet";
    panel.setAttribute("aria-labelledby","card-model-title");
    const requested=new URLSearchParams(location.search);
    const proposed=requested.get("model")===group.model && requested.get("make")===group.make ? requested.get("dimension") : "";
    const pick=(values,placeholder)=>`<option value="">${placeholder}</option>${values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join("")}`;
    panel.innerHTML=`<header class="model-sheet-head">
      <div><p>${esc(group.make)}</p><h2 id="card-model-title">${esc(group.displayModel||group.model||"未标注车型")}</h2>
      <span data-card-summary></span></div>
      <button type="button" data-close-model aria-label="关闭年款配对" autofocus>${icon("close",19)}</button>
    </header>
    <div class="model-filters">
      <select data-card-year aria-label="筛选年款">${pick(years,"全部年款")}</select>
      <select data-card-config aria-label="筛选车辆配置"></select>
      <button type="button" data-card-reset>重置</button>
    </div>
    <div class="model-sheet-caption"><strong>年款与尺码</strong><span role="status"></span></div>
    <div class="model-years"></div>`;
    const year=panel.querySelector("[data-card-year]"),config=panel.querySelector("[data-card-config]");
    const list=panel.querySelector(".model-years"),status=panel.querySelector("[role=status]");
    const covers=(r,value)=>!value||r.intervals.some(i=>i.startYear<=value&&i.endYear>=value);
    if(years.includes(Number(requestedYear)))year.value=String(requestedYear);
    const heading=panel.querySelector(".model-sheet-caption strong");
    const suggested=r=>proposed && r.values["DIMENSION-ID"]===proposed;
    const close=panel.querySelector("[data-close-model]");
    let selected=null,offset=0,activeIndex=0;
    function toSizes(){
      if(!selected)return;
      selected=null;
      render();
      list.scrollTop=offset;
      list.querySelector('[data-size-row="'+activeIndex+'"]')?.focus({preventScroll:true});
    }
    function back(){
      if(!selected)return panel.close();
      toSizes();
    }
    panel.oncancel=e=>{if(e.target===panel&&selected){e.preventDefault();back()}};
    function fillRows(host,entries,full){
      host.innerHTML=entries.map((r,index)=>{
        const recommended=full?suggested(r):r.members.some(suggested);
        const detail=full?["L","W","H"].map(key=>lengthText(r.values[key+"-MM"],unit)).join(" × "):"";
        const attr=full?"data-year-row":"data-size-row";
        return `<div class="year-entry">
          <button type="button" class="model-year" ${recommended?'data-suggested="true"':""} ${attr}="${index}">
            <span class="year-overview"><b>${esc(r.year)}</b>${full?'':chip(r.size,group.market)}</span>
            <span class="year-trim">${recommended?"推荐待核 · ":""}${esc(r.config)}</span>
            ${full?`<span class="year-dimensions">${esc(detail)}</span>`:`<span class="year-count">${r.members.length} 条</span>`}
            ${icon("right",15)}
          </button></div>`;
      }).join("");
      host.scrollTop=0;
      window.VehicleImages?.decorateYears(host,group,entries,year.value);
      host.onclick=event=>{
        if(event.target.matches(".year-entry"))return event.target.querySelector(".model-year").click();
        const row=event.target.closest("[data-year-row]");
        if(row){
          if(host.closest(".model-records")){
            const toggle=row.getAttribute("aria-expanded")==="true";
            const previous=host.querySelector(".vehicle-detail-drawer");
            if(previous){previous.close();previous.remove()}
            host.querySelector('[aria-expanded="true"]')?.setAttribute("aria-expanded","false");
            if(toggle){row.focus({preventScroll:true});return}
            row.setAttribute("aria-expanded","true");
          }
          return openRecord(entries[+row.dataset.yearRow],row,Number(year.value)||null);
        }
        const size=event.target.closest("[data-size-row]");
        if(!size||host!==list)return;
        offset=list.scrollTop;
        activeIndex=+size.dataset.sizeRow;
        const entry=entries[activeIndex];
        if(window.CarSheet?.enabled()){
          const layer=CarSheet.open({
            trigger:size, parent:panel, cls:"model-records is-full-grain",
            title:entry.year+" · "+(window.SizeCodes?.label(entry.size,group.market)||entry.size),
            subtitle:entry.members.length+" 条配置　长 × 宽 × 高（"+unit.toUpperCase()+"）",
            restore:()=>{
              list.scrollTop=offset;
              size.removeAttribute("aria-expanded");
              panel.cancelPick?.();
            }
          });
          if(!layer)return;
          size.setAttribute("aria-expanded","true");
          layer.body.classList.add("model-years");
          fillRows(layer.body,entry.members,true);
          options.addScatter?.(layer.body,entry.parent);
          for(const b of layer.body.querySelectorAll("[data-year-row]"))b.setAttribute("aria-expanded","false");
          return;
        }
        selected=entry;
        render();
        list.querySelector("[data-year-row]")?.focus({preventScroll:true});
      };
    }
    function render(){
      const byYear=rows.filter(r=>covers(r,year.value));
      const applicable=unique(byYear.map(r=>r.config));
      const previous=config.value;
      config.innerHTML=pick(applicable,"全部配置");
      if(applicable.includes(previous))config.value=previous;
      const shown=byYear.filter(r=>!config.value||r.config===config.value);
      if(proposed)shown.sort((a,b)=>Number(!!suggested(b))-Number(!!suggested(a)));
      const summary=compressedRows(shown);
      const yearText=year.value?year.value+" 年款":years.length+" 个年款";
      panel.querySelector("[data-card-summary]").textContent=`${yearText} · ${summary.length} 条压缩记录 · ${shown.length} 条全量记录`;
      const full=!!selected;
      const entries=full?selected.members:summary;
      panel.classList.toggle("is-full-grain",full);
      panel.querySelector(".model-filters").hidden=full;
      heading.textContent=full?selected.year+" · "+(window.SizeCodes?.label(selected.size,group.market)||selected.size):"年款与尺码";
      status.textContent=full?entries.length+" 条 · 长 × 宽 × 高 "+unit.toUpperCase():summary.length+" 条压缩 · "+shown.length+" 条全量";
      if(full){
        const up=document.createElement("button");
        up.className="level-back";up.type="button";up.textContent="‹ 尺码";
        up.onclick=back;heading.prepend(up);
      }
      panel.setAttribute("data-level",full?"dimensions":"sizes");
      panel.onLevel?.(full);
      fillRows(list,entries,full);
      if(full)options.addScatter?.(list,selected.parent);
      panel.querySelector("[data-card-reset]").disabled=!year.value&&!config.value;
    }
    year.onchange=config.onchange=render;
    panel.querySelector("[data-card-reset]").onclick=()=>{year.value=config.value="";render()};
    close.onclick=back;
    panel.onclose=()=>{panel.remove();if(trigger.isConnected)trigger.focus({preventScroll:true})};
    panel.onclick=e=>{
      if(e.target!==panel)return;
      const b=panel.getBoundingClientRect();
      if(e.clientY<b.top||e.clientX<b.left||e.clientX>b.right)panel.close();
    };
    bindSheet(panel,panel.querySelector("header"));
    render();
    document.body.append(panel);
    panel.showModal();
  }
  return {group,describe,markup,open,bindSheet,presentRecord,indexCompression,compressedRows};
});
