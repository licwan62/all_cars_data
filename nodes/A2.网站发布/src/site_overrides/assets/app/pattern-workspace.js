(async () => {
  const get = id => document.getElementById(id);
  const registry=await FitMapping.ready;
  const records=registry.active;
  const metadata = JSON.parse(get("pattern-fitment-data").textContent);
  const search = get("pattern-search"), brand = get("pattern-make");
  const list = get("pattern-directory-list"), menu = get("patternMenu");
  const dialog = get("pattern-dialog"), viewport = get("pattern-viewport"), full = get("pattern-dialog-body");
  const params = new URLSearchParams(location.search);
  if(location.hash==="#fits"&&!params.has("pattern_id"))params.delete("size");
  const initial = params.get("pattern_id");
  const isGeneral = r => r.fitment.year_status === "通用版型";
  const code = r => r.web?.edited?r.web.label:(r.fitment.version || r.fitment.pattern_code || r.id);
  const dims = r => [r.fitment.side_panel_length,r.fitment.side_panel_height].join(" × ")+" "+(r.fitment.dimension_unit||"cm");
  const years = f => f.year_ranges.map(y=>y.start+"–"+y.end).join("、");
  const label = r => isGeneral(r) ? drawingLabel(r) : r.vehicle;
  const brief = r => [isGeneral(r) ? "" : r.fitment.version, years(r.fitment), dims(r)].filter(Boolean).join(" · ");
  function element(tag, text, cls="") {
    const item = document.createElement(tag);
    item.textContent = text;
    item.className = cls;
    return item;
  }
  const normalize = text => text.toLowerCase().replace(/[-_\s]/g,"");
  const index = new Map(records.map(r=>[r.id, normalize([r.id, r.vehicle, r.actual_label, code(r), years(r.fitment),
    dims(r), r.pdf_file, r.fitment.pattern_code].join(" "))]));
  const ui = window.FitUI;
  const buttons = [...document.querySelectorAll("[data-pattern-scope]")];
  let scoped = records, visible = [], selected, pdf = false, zoom = 1, cardMode = false, rendered = 0;
  const mobile=window.CarMobile, saved=mobile?.resume;
  let listY=saved?.y||0, lastCard, pushed=false;
  cardMode=!!mobile && ui.mobile.matches && !initial;
  SiteUI.installSwitcher();
  const header = get("patternHeader");
  get("site-switcher")?.querySelector(".ui-switch").after(header);
  get("optionsButton").innerHTML = SiteUI.icon("more",23);
  get("prevPattern").innerHTML = SiteUI.icon("left");
  get("nextPattern").innerHTML = SiteUI.icon("right");
  menu.insertAdjacentHTML("beforeend",SiteUI.modes());
  SiteUI.bindModes(menu);
  ui.attachMenu(get("optionsButton"),menu);
  ui.mobileDirectory(get("openDirectory"),get("directoryMenu"),document.querySelector(".pattern-directory"));
  menu.addEventListener("click",event=>{
    if (event.target.closest("button,a")) menu.close();
  });
  const library=get("sizeLibrary"),sizeQuery=get("sizeSearch"),market=get("sizeMarket"),category=get("sizeCategory");
  const sizeMode=()=>location.hash==="#sizes";
  const catalog=new Map((window.FitCatalog?.patterns||[]).map(p=>[p.id,p]));
  for(const r of records)if(!catalog.has(r.id)&&r.web)
    catalog.set(r.id,{id:r.id,size:r.fitment.version,code:r.fitment.version,title:r.vehicle,references:[]});
  const byId=new Map(records.map(r=>[r.id,r]));
  const codeList=SizeCodes.patternSizes;
  const sizeLabel=size=>SizeCodes.label(size);
  function drawingLabel(record){
    const codes=codeList(catalog.get(record.id)).map(size=>SizeCodes.code(size)).filter(Boolean);
    return [code(record),...codes].join(" · ");
  }
  const tagged=records.map(r=>({record:r,item:catalog.get(r.id)})).filter(x=>x.item);
  let ruleData,shipments=[],sizeError=false,focusCodes=[],sizeScroll=0,ruleCount=0;
  let preferLinked=!initial&&!saved&&!params.get("project")&&!location.hash,restoreList=saved&&!sizeMode();
  const overview=PatternOverview({records,catalog,codeList,element,get,
    onRefresh(){
      const first=preferLinked&&visible.find(r=>overview.cases(r).length);
      preferLinked=false;
      if(first)selected=first;
      const y=restoreList?saved.y:scrollY,count=restoreList?saved.count:rendered;
      restoreList=false;
      const opened=[...get("sizeRows").children].map(row=>row.open);
      filter();
      renderSizes();
      [...get("sizeRows").children].forEach((row,i)=>{if(i<opened.length)row.open=opened[i]});
      if(cardMode){
        while(rendered<Math.min(count,visible.length))appendCards();
        if(lastCard)lastCard=get("pattern-grid").querySelector('[data-record="'+lastCard.dataset.record+'"]');
      }
      if(ui.mobile.matches)window.scrollTo(0,y);
    },
    showRecord(record,fromCase){
      if(fromCase){
        if(sizeMode()||location.hash==="#fits")history.pushState({fromSizes:true},"","#patterns");
        if(cardMode&&ui.mobile.matches&&!history.state?.fromSizes){
          listY=scrollY;pushed=true;
          history.pushState({...history.state,patternDetail:true},"");
        }
        cardMode=false;
        pdf=false;
        window.scrollTo(0,0);
      }
      selected=record;
      if(!visible.includes(record)||fromCase&&search.value){
        overview.reset();search.value="";chooseScope("all");
      }else select(record);
    }
  });
  for(const type of ["pointerdown","keydown","input","wheel"])document.addEventListener(type,()=>{preferLinked=false;restoreList=false},{once:true,capture:true});
  for(const control of overview.filters)control.onchange=filter;
  const scopeName=()=>market.selectedOptions[0].textContent;
  ui.mobileDirectory(get("sizeFilter"),get("sizeFilterMenu"),get("sizeOptions"));
  function summary(rule,key){
    if(key==="RU")return [rule["长_mm"],rule["宽_mm"],rule["高_mm"]].map(FitLinks.cm).join(" × ")+" cm";
    if(key==="TM")return "发货 "+rule["发货尺码"];
    const n=Number(rule["长上限"]);
    return n>0 && n<99999?"车长上限 "+FitLinks.cm(n)+" cm":"按规则匹配";
  }
  function getSizes(key=market.value){
    if(!ruleData)return [];
    return (key==="TM"?shipments:ruleData[key].rows).map(rule=>{
      const size=rule["尺码"]||rule["亚马逊尺码"]||rule["匹配尺码"];
      const links=key==="US"||key==="TM"?tagged.filter(({item})=>codeList(item).includes(size)):[];
      return {rule,size,links};
    });
  }
  function linkDrawing(record,near){
    const a=element("button","","size-drawing");
    a.type="button";
    const title=near?"相近 · 待核":record.project==="hail"?"防冰雹 · 暂定":isGeneral(record)?"通用":"车系参考";
    const name=element("span","");
    name.append(element("b",isGeneral(record)?drawingLabel(record):label(record)),element("small",title+" · "+dims(record)));
    a.append(image(record),name);
    overview.decorate(a,record);
    a.onclick=()=>{
      const url="custom-analysis.html?pattern_id="+encodeURIComponent(record.id);
      if(window.CarSheet?.enabled() && CarSheet.drawing(a,catalog.get(record.id),url))return;
      sizeScroll=window.scrollY;
      history.pushState({fromSizes:true},"","#patterns");
      search.value="";brand.value="";overview.reset();selected=record;
      cardMode=false;pdf=false;
      chooseScope(record.project==="hail"?"hail":"all");
      scrollTo(0,0);
      viewport.focus({preventScroll:true});
    };
    return a;
  }
  function writeRules(rows,result,key,embedded){
    for(const {rule,size,links} of result){
      const row=element("details","","size-row");
      const title=element("summary","");
      const names=element("span","");
      names.append(element("b",SizeCodes.label(size,key)),element("small",[rule["分类"],rule["模式"],rule["版本"]].filter(Boolean).join(" · ")||(embedded?"美国 US":scopeName())));
      const info=element("span","");
      info.append(element("b",summary(rule,key)),element("small",links.length?links.length+" 张相关图纸":"查看规则"));
      title.append(names,info);
      row.append(title);
      row.insertAdjacentHTML("beforeend",FitLinks.resources(size,key==="TM"?"US":key));
      if(links.length){
        const choices=element("div","","size-drawings");
        for(const {record,item} of links)choices.append(linkDrawing(record,item.basis==="相近"));
        row.append(choices);
      }
      const dl=element("dl","");
      for(const [field,value] of Object.entries(rule)){
        if(value===""||value==null)continue;
        const metric=field.endsWith("_mm")||field==="长上限";
        dl.append(element("dt",field.replace(/_mm$/,"")),element("dd",metric?FitLinks.cm(value)+" cm":value));
      }
      row.append(dl);
      row.open=embedded||!!focusCodes.length||result.length===1;
      rows.append(row);
    }
  }
  function showLinkedSizes(trigger,item){
    if(!window.CarSheet?.enabled())return showSizes(item);
    const codes=codeList(item);
    const layer=CarSheet.open({trigger,title:"尺码与尺寸",subtitle:[SizeCodes.label(item.code||item.title),
      item.basis==="相近"?"相近尺码 · 待核":item.size?"美国 US":"车系参考"].join(" · ")});
    if(!layer)return;
    const matches=getSizes("US").filter(row=>codes.includes(row.size));
    writeRules(layer.body,matches,"US",true);
    if(!matches.length)layer.body.append(element("p",sizeError?"尺码规则暂不可用":"暂无对应尺码规则"));
    const link=element("a","进入尺码与尺寸 ↗","record-module");
    link.href="custom-analysis.html?store=US&size="+encodeURIComponent(codes.length===1?codes[0]:item.title)+"#sizes";
    layer.body.append(link);
  }
  let sizeDrawings=[], exporting=false;
  function renderSizes(){
    const key=market.value;
    const exactCode=SizeCodes.isCode(sizeQuery.value)?sizeQuery.value.trim().toUpperCase():"";
    const terms=sizeQuery.value.trim().split(/\s+/).map(normalize);
    const result=getSizes().filter(({size,rule,links})=>{
      const hay=normalize([size,SizeCodes.code(size,key),...Object.values(rule),...links.flatMap(({record})=>[record.vehicle,record.id,record.actual_label,dims(record)])].join(" "));
      return (!focusCodes.length||focusCodes.includes(size))&&(!category.value||category.value===rule["分类"])&&(exactCode?SizeCodes.code(size,key)===exactCode:terms.every(q=>hay.includes(q)));
    });
    ruleCount=result.length;
    sizeDrawings=[...new Set(result.flatMap(row=>row.links.map(link=>link.record)))];
    const head=get("sizeResults");
    head.replaceChildren(element("span",sizeError?"尺码资料读取失败":!ruleData?"正在载入尺码规则…":scopeName()+" · "+result.length+" 条规则"));
    if(focusCodes.length){
      const reset=element("button","查看全部");
      reset.onclick=resetSizes;
      head.append(reset);
    }
    const rows=get("sizeRows");
    rows.replaceChildren();
    writeRules(rows,result,key,false);
    if(ruleData&&!result.length)rows.append(element("p","没有匹配的尺码，请调整搜索或筛选条件。","pattern-empty"));
    get("sizeReference").href="size-ref.html?"+new URLSearchParams({store:key,q:sizeQuery.value});
    get("sizeChart").href="size-chart.html?store="+key;
    if(sizeMode())syncView();
  }
  function categories(){
    const values=[...new Set(getSizes().map(x=>x.rule["分类"]).filter(Boolean))];
    category.replaceChildren(new Option("全部分类",""),...values.map(v=>new Option(v,v)));
    category.parentElement.hidden=!values.length;
  }
  function resetSizes(){
    sizeQuery.value="";category.value="";focusCodes=[];
    renderSizes();scrollTo(0,0);
  }
  market.onchange=()=>{categories();resetSizes()};
  category.onchange=sizeQuery.oninput=()=>{focusCodes=[];renderSizes();scrollTo(0,0)};
  get("resetSizes").onclick=resetSizes;
  function showSizes(item){
    focusCodes=codeList(item);
    if(item){
      market.value="US";categories();
      sizeQuery.value="";
    }
    if(!sizeMode())location.hash="sizes";
    renderSizes();scrollTo(0,0);
  }
  get("sizesTab").onclick=()=>{
    if(!sizeMode()){
      focusCodes=[];
      location.hash="sizes";
      renderSizes();scrollTo(0,0);
    }
  };
  get("drawingsTab").onclick=()=>{
    if(sizeMode()||["#fits","#changes"].includes(location.hash)){location.hash="patterns";scrollTo(0,0)}
  };
  function ruleLink(record){
    const item=catalog.get(record.id),codes=codeList(item);
    if(!item)return;
    const line=element("div","","linked-rule");
    if(codes.length){
      const summaryButton=element("button","","linked-sizes");
      const title=item.basis==="相近"?"相近尺码 · 待核":item.size?"美国尺码":"车系参考尺码";
      summaryButton.append(element("small",title),element("b",codes.map(sizeLabel).join(" / ")));
      const rules=(ruleData?.US.rows||[]).filter(r=>codes.includes(r["尺码"]));
      if(rules.length===1)summaryButton.append(element("span",rules[0]["分类"]+" · "+summary(rules[0],"US")));
      if(rules.length>1)summaryButton.append(element("span",rules.map(r=>sizeLabel(r["尺码"])+" ≤ "+FitLinks.cm(r["长上限"])).join("　")+" cm"));
      summaryButton.onclick=()=>showLinkedSizes(summaryButton,item);
      summaryButton.disabled=!ruleData&&!sizeError;
      line.append(summaryButton);
    }else{
      line.append(element("span","暂无可用参考尺码"));
    }
    const a=element("a","查车型 ↗","pattern-candidate");
    a.href=window.FitMatch.patternLink(item);
    line.append(a);
    for(const size of codes){
      const links=element("span","");
      if(codes.length>1)links.append(element("small",sizeLabel(size)));
      links.insertAdjacentHTML("beforeend",FitLinks.resources(size,"US","patterns"));
      line.append(links);
    }
    return line;
  }
  async function loadRules(){
    const read=async name=>{
      const response=await fetch("data/generated/"+name+".json");
      if(!response.ok)throw Error(name);
      return response.json();
    };
    try{
      const [rules,stores]=await Promise.all([read("size-rules"),read("store-groups")]);
      ruleData=rules.regions;shipments=stores.stores.TM||[];
      const requested=(sizeMode()&&params.get("store"))||saved?.market;
      if(["US","EU","RU","TM"].includes(requested))market.value=requested;
      categories();
      if(saved?.category)category.value=saved.category;
      sizeQuery.value=saved?.sizeQuery||(sizeMode()&&params.get("size"))||sizeQuery.value;
      const present=document.querySelector(".linked-rule");
      if(present&&selected)present.replaceWith(ruleLink(selected));
    }catch{sizeError=true;document.querySelector(".linked-sizes")?.removeAttribute("disabled")}
    renderSizes();
    updateExports();
    if(saved && sizeMode())window.scrollTo(0,saved.y||0);
  }
  const changeSearch=get("changeSearch"),entries=get("changeEntries");
  let offset=0,changeRequest,changeDelay;
  async function readChanges(query,signal){
    const response=await fetch("/home-changes?"+new URLSearchParams(query),{cache:"no-store",signal});
    if(!response.ok)throw Error("日志读取失败");
    return response.json();
  }
  function changeRow(row,term,signal){
    const item=element("details",""),summary=element("summary","");
    const date=new Date(row.published).toLocaleString("sv-SE",{timeZone:"Asia/Shanghai"}).slice(0,16);
    summary.append(element("time",date),element("small",row.category),element("b",row.title),element("small",row.mark));
    const body=element("div","");
    item.append(summary,body);
    item.ontoggle=async()=>{
      if(!item.open||body.childNodes.length)return;
      body.textContent="正在读取…";
      try{
        const detail=await readChanges({id:row.id},signal);
        body.replaceChildren(element("p",detail.body||""));
        if(detail.version)body.append(element("small",[detail.previous,detail.version].filter(Boolean).join(" → ")));
        if(!detail.evidence)return;
        const lines=detail.evidence.split("\n");
        const filtered=term?lines.filter(x=>x.toLowerCase().includes(term.toLowerCase())):lines;
        const evidence=element("div","");
        function display(list){
          let i=0;
          const more=element("button","更多明细");
          evidence.replaceChildren(more);
          more.onclick=()=>{
            for(const line of list.slice(i,i+50))more.before(element("p",line));
            i+=50;
            more.hidden=i>=list.length;
          };
          more.click();
        }
        if(filtered.length&&filtered.length<lines.length){
          const all=element("button","查看全部 "+lines.length+" 条明细");
          all.onclick=()=>{all.remove();display(lines)};
          body.append(all);
        }
        display(filtered.length?filtered:lines);
        body.append(evidence);
      }catch{
        const retry=element("button","明细暂不可用，重试");
        retry.onclick=()=>{body.replaceChildren();item.ontoggle()};
        body.replaceChildren(retry);
      }
    };
    return item;
  }
  async function loadChanges(start=0){
    clearTimeout(changeDelay);
    changeRequest?.abort();
    const {signal}=changeRequest=new AbortController();
    const q=SizeCodes.raw(changeSearch.value)||changeSearch.value.trim();
    entries.textContent="正在同步主页日志…";
    get("prevChanges").disabled=get("nextChanges").disabled=true;
    get("changeCount").textContent="";
    try{
      const data=await readChanges({q,offset:start},signal);
      if(signal.aborted)return;
      if(start&&!data.rows.length)return loadChanges();
      offset=start;
      entries.replaceChildren(...data.rows.map(row=>changeRow(row,q,signal)));
      if(!data.total)entries.textContent=q?"没有包含「"+q+"」的日志":"暂无更改日志";
      get("changeCount").textContent=data.total? (start/5+1)+" / "+Math.ceil(data.total/5)+" · "+data.total+" 条":"";
      get("prevChanges").disabled=!start;
      get("nextChanges").disabled=start+5>=data.total;
    }catch{
      if(signal.aborted)return;
      const retry=element("button","主页日志暂不可用，点击重试");
      retry.onclick=()=>loadChanges(start);
      entries.replaceChildren(retry);
    }
  }
  function showChanges(){
    changeSearch.value=new URLSearchParams(location.search).get("size")||"";
    loadChanges();
  }
  get("changesTab").onclick=()=>{if(location.hash==="#changes")loadChanges();else location.hash="changes"};
  get("prevChanges").onclick=()=>loadChanges(offset-5);
  get("nextChanges").onclick=()=>loadChanges(offset+5);
  get("clearChanges").onclick=()=>{changeSearch.value="";loadChanges()};
  changeSearch.oninput=()=>{clearTimeout(changeDelay);changeDelay=setTimeout(()=>loadChanges(),200)};
  window.addEventListener("pageshow",event=>{if(event.persisted&&location.hash==="#changes")loadChanges(offset)});
  function syncView() {
    const reports = location.hash==="#reports";
    const sizes=sizeMode();
    const changes=location.hash==="#changes";
    const managing=location.hash==="#fits"||changes;
    get("changesTab").setAttribute("aria-pressed",String(changes));
    if(changes&&get("patternChanges").hidden)showChanges();
    get("patternChanges").hidden=!changes;
    document.querySelector(".board-notices").hidden=changes;
    get("pdfActions").hidden=reports||managing;
    updateExports();
    get("patternViews").hidden=reports;
    get("sizesTab").setAttribute("aria-pressed",String(sizes));
    get("drawingsTab").setAttribute("aria-pressed",String(!sizes&&!managing));
    get("pattern-board").hidden=sizes||managing;
    get("sizeActions").hidden=!sizes;
    library.hidden=!sizes;
    get("drawingActions").hidden = reports||sizes||managing;
    if(managing){
      for(const id of ["openDirectory","pattern-pdf-tab","pattern-full-tab"])get(id).hidden=true;
      if(changes){
        header.querySelector("h1").textContent="更改日志";
        mobile?.list({title:"更改日志",subtitle:"与主页同步",more:get("optionsButton"),info:[]});
        return;
      }
      header.querySelector("h1").textContent="套车管理";
      mobile?.list({title:"套车管理",subtitle:"版型与车型关联",more:get("optionsButton"),info:[]});
      return;
    }
    if(sizes){
      for(const id of ["openDirectory","pattern-pdf-tab","pattern-full-tab"])get(id).hidden=true;
      header.querySelector("h1").textContent="定制&通用版型";
      mobile?.list({title:"尺码与尺寸",subtitle:scopeName()+" · "+ruleCount+" 条",
        info:["侧片长高、车长上限和车身三维默认以厘米展示。","同码和车系提供选图线索，实车适配仍需核验。"],
        search:sizeQuery,filter:get("sizeFilter"),more:get("optionsButton"),
        filtered:!!(category.value||focusCodes.length||market.value!=="US"),
        save:()=>({sizeQuery:sizeQuery.value,market:market.value,category:category.value,y:scrollY})});
      return;
    }
    get("openDirectory").hidden = reports;
    get("pattern-pdf-tab").hidden = reports || pdf || !selected || cardMode;
    get("pattern-full-tab").hidden = reports || !pdf || !selected || cardMode;
    get("pattern-enlarge").disabled = !selected || cardMode;
    get("pattern-gallery-toggle").textContent = cardMode ? "返回图纸" : "卡片浏览";
    get("pattern-workbench").hidden = cardMode || !selected;
    get("pattern-gallery").hidden = !cardMode || !selected;
    get("pattern-empty").hidden = !!selected;
    const detail=!reports && !cardMode && !!selected;
    const active=buttons.find(b=>b.getAttribute("aria-pressed")==="true");
    const project=active?.textContent||"全部";
    const range=[project,brand.value,search.value].filter(Boolean).join(" · ");
    const name=detail?label(selected):reports?"车型分析报告":"版型";
    mobile?.list({
      title:name,subtitle:reports?"定制与通用版型":detail?[selected.project==="hail"?"防冰雹通用":"版型图纸",get("position").textContent].join(" · "):project+" · "+visible.length+" 个版型",
      info:[range,detail?brief(selected):get("pattern-count").textContent,
        "数据来自版型图纸与原始 PDF。防冰雹通用版型暂定，适配关系以核验结果为准。"],
      search:detail||reports?null:search,filter:get("openDirectory"),more:get("optionsButton"),
      back:detail?toList:null,filtered:project!=="全部"||brand.value||overview.filters.some(c=>c.value),
      links:()=>detail?mobile.related(get("pattern-parameters"),selected.id,isGeneral(selected)?"":selected.vehicle):{},
      save:()=>({scope:active?.dataset.patternScope,brand:brand.value,q:search.value,count:rendered,
        sizePivot:get("sizePivot").value,fitPivot:get("fitPivot").value,y:detail?listY:scrollY})
    });
    header.querySelector("h1").textContent = reports ? "车型分析报告" : "定制&通用版型";
  }
  window.addEventListener("hashchange",syncView);
  ui.mobile.addEventListener("change",()=>{
    if(cardMode && !ui.mobile.matches && !viewport.firstChild)select(selected);
    else syncView();
  });
  function chooseScope(scope) {
    scoped = records.filter(r=>scope==="all" || (scope==="hail" ? r.project==="hail" : isGeneral(r)===(scope==="general")));
    for (const b of buttons) b.setAttribute("aria-pressed",String(b.dataset.patternScope===scope));
    const makes = [...new Set(scoped.filter(r=>!isGeneral(r)).map(r=>r.make))].sort();
    brand.replaceChildren(new Option("全部品牌",""),...makes.map(make=>new Option(make,make)));
    brand.hidden = !makes.length;
    filter();
  }
  function filter() {
    const query = normalize(search.value);
    const requested=SizeCodes.raw(search.value);
    visible = scoped.filter(r=>(!brand.value || r.make===brand.value) && overview.matches(r) &&
      (requested?overview.sizes(r).includes(requested)||overview.cases(r).some(f=>f.size===requested):
        index.get(r.id).includes(query)||normalize(overview.extraText(r)).includes(query)));
    if(scoped.length===records.length)visible.sort((a,b)=>Number(!!overview.cases(b).length)-Number(!!overview.cases(a).length));
    if(requested){
      visible.sort((a,b)=>Number(catalog.get(b.id)?.size===requested)-Number(catalog.get(a.id)?.size===requested));
      if(visible.length&&catalog.get(selected?.id)?.size!==requested)selected=visible[0];
    }
    get("pattern-count").textContent = visible.length+" / "+records.length+" 个版型";
    list.replaceChildren();
    for (const name of new Set(visible.map(r=>r.vehicle))) {
      const group = visible.filter(r=>r.vehicle===name);
      list.append(element("div",name+" ("+group.length+")","pattern-group-label"));
      for (const r of group) {
        const button = element("button","","pattern-choice");
        button.dataset.id = r.id;
        button.append(element("span",drawingLabel(r)),element("small",dims(r)));
        overview.decorate(button,r);
        button.onclick = ()=>openRecord(r);
        list.append(button);
      }
    }
    select(visible.includes(selected) ? selected : visible[0]);
    if (cardMode) {resetCards();if(ui.mobile.matches)window.scrollTo(0,0)}
  }
  function select(record,direction=0) {
    selected = record;
    get("position").textContent=(visible.indexOf(record)+1)+" / "+visible.length;
    syncView();
    for (const b of list.querySelectorAll("button")) b.setAttribute("aria-pressed",String(record?.id===b.dataset.id));
    if(!record || (cardMode && ui.mobile.matches)){viewport.replaceChildren();return}
    const active=list.querySelector("[aria-pressed=true]");
    if(!ui.mobile.matches&&active){
      const delta=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if(delta<0||delta+active.offsetHeight>list.clientHeight)list.scrollTop+=delta-list.clientHeight/2;
    }
    const info=get("currentLabel"),f=record.fitment;
    info.replaceChildren(element("h2",[label(record),isGeneral(record)?"":f.version].filter(Boolean).join(" · ")),
      element("span",[record.vehicle===label(record)?"":record.vehicle,years(f),record.id].filter(Boolean).join(" · ")));
    if(record.project==="hail")info.append(element("span",f.fitment_status,"pattern-warning"));
    if(f.dimension_status.includes("冲突"))info.append(element("span","尺寸冲突待确认","pattern-warning"));
    if(!cardMode && ui.mobile.matches&&!sizeMode()){
      mobile?.remember(label(record)+" · "+dims(record),"custom-analysis.html?pattern_id="+encodeURIComponent(record.id));
    }
    get("prevPattern").disabled=get("nextPattern").disabled=visible.length<2;
    const source=element("details","","pattern-source");
    source.append(element("summary","图纸资料与来源"));
    const entries=[record.id+" · "+record.vehicle,record.actual_label,record.pdf_file,
      "原文件　"+record.source_pdf+" · 第 "+record.actual_page+" 页",f.dimension_basis?.replace("单位待确认","原图未注明单位，默认厘米"),
      "展示单位　"+(f.dimension_unit||"厘米（默认）"),f.pending.join("；")||"未作实车适配核验"];
    for(const text of entries.filter(Boolean))source.append(element("div",text));
    const rule=ruleLink(record);
    get("overviewSizes").replaceChildren(element("h3","适配尺寸"),...(rule?[rule]:[]));
    get("drawingSource").replaceChildren(source);
    const facts=get("drawingFacts");
    facts.replaceChildren();
    for(const [key,value] of [["侧片长",f.side_panel_length],["侧片高",f.side_panel_height],["附加量",f.additional_allowance],["单位",f.dimension_unit||"厘米"]]){
      if(!value)continue;
      const cell=element("span","");
      cell.append(element("small",key),element("b",value));
      facts.append(cell);
    }
    overview.render(record,normalize(search.value));
    draw(direction);
  }
  function next(step) {
    if(visible.length<2)return;
    select(visible[(visible.indexOf(selected)+visible.length+step)%visible.length],step);
  }
  function image(record) {
    const img = new Image();
    img.alt=record.vehicle+" "+record.id;
    img.draggable=false;
    img.src=record.thumbnail.startsWith("#") ? "data:image/webp;base64,"+get(record.thumbnail.slice(1)).textContent : record.thumbnail;
    return img;
  }
  function pdfURL(record=selected){
    if(!record.pdf.startsWith("#"))return record.pdf;
    const raw=atob(get(record.pdf.slice(1)).textContent);
    const url=URL.createObjectURL(new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:"application/pdf"}));
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return url;
  }
  function draw(direction=0) {
    for(const box of [viewport,full]){
      if(box===full&&!dialog.open)continue;
      if(pdf){
        const frame=document.createElement("iframe");
        frame.src=pdfURL();
        frame.title=selected.pdf_file;
        box.replaceChildren(frame);
      }else{
        const img=image(selected);
        img.onload=()=>ui.reveal(img,direction);
        box.replaceChildren(img);
      }
    }
    get("pattern-modal-title").textContent=label(selected);
    get("pattern-zoom-tools").hidden=pdf;
    setZoom(1);
  }
  function setZoom(value){
    zoom=Math.min(5,Math.max(1,value));
    full.classList.toggle("zoomed",zoom>1);
    full.style.setProperty("--scale",zoom);
    get("pattern-zoom-value").textContent=Math.round(zoom*100)+"%";
    full.scrollTo((full.scrollWidth-full.clientWidth)/2,(full.scrollHeight-full.clientHeight)/2);
  }
  function enlarge(){
    dialog.origin=menu.open||menu.contains(document.activeElement)?get("optionsButton"):document.activeElement;
    menu.close();
    if(!pdf&&selected&&window.CarSheet?.enabled()){
      const drawings=visible.includes(selected)?visible:[selected];
      CarSheet.photos(viewport,drawings.map(r=>({
        label:label(r),note:dims(r),
        get preview(){return r.thumbnail.startsWith("#")?"data:image/webp;base64,"+get(r.thumbnail.slice(1)).textContent:r.thumbnail}
      })),drawings.indexOf(selected));
      return;
    }
    dialog.showModal();
    draw();
    full.focus();
  }
  for(const box of [viewport,full])ui.swipe(box,next,()=>!pdf&&(box===viewport||zoom===1));
  viewport.onclick=()=>{if(!pdf&&!(viewport.suppressOpen>performance.now()))enlarge()};
  viewport.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();enlarge()}};
  get("expandPattern").onclick=enlarge;
  full.ondblclick=()=>setZoom(zoom===1?2:1);
  get("prevPattern").onclick=()=>next(-1);
  get("nextPattern").onclick=()=>next(1);
  get("pattern-zoom-in").onclick=()=>setZoom(zoom+.25);
  get("pattern-zoom-out").onclick=()=>setZoom(zoom-.25);
  get("pattern-fit").onclick=()=>setZoom(1);
  get("pattern-enlarge").onclick=enlarge;
  get("pattern-close").onclick=()=>dialog.close();
  dialog.onclose=()=>{full.replaceChildren();(dialog.origin||get("optionsButton")).focus({preventScroll:true})};
  dialog.onclick=event=>{
    const rect=dialog.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();
  };
  for (const type of ["pdf","full"])get("pattern-"+type+"-tab").onclick=()=>{
    pdf=type==="pdf";
    syncView();
    draw();
  };
  for (const b of buttons)b.onclick=()=>chooseScope(b.dataset.patternScope);
  search.oninput=brand.onchange=filter;
  get("pattern-reset").onclick=()=>{overview.reset();search.value="";chooseScope("all")};
  const cardObserver=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)&&cardMode)appendCards();
  },{rootMargin:"240px"});
  function appendCards(){
    cardObserver.disconnect();
    const grid=get("pattern-grid");
    const batch=visible.slice(rendered,rendered+8);
    for(const record of batch){
      const card=element("button","","pattern-card");
      card.dataset.record=record.id;
      const images=element("div","","card-images"),preview=overview.preview(record,normalize(search.value));
      images.append(image(record));
      if(preview)images.append(preview);
      card.append(images,element("strong",label(record)),element("span",brief(record)));
      const codes=overview.sizes(record);
      const limit=codes.length===1&&ruleData?.US.rows.find(r=>r["尺码"]===codes[0])?.["长上限"];
      const reference=[codes.map(sizeLabel).join(" / "),limit?"车长 ≤ "+FitLinks.cm(limit)+" cm":""].filter(Boolean).join(" · ");
      card.append(element("small",reference,"card-sizes"));
      overview.decorate(card,record);
      if(record.project==="hail")card.append(element("small","暂定","pattern-warning"));
      if(record.fitment.dimension_status.includes("冲突"))card.append(element("small","尺寸冲突待确认","pattern-warning"));
      card.onclick=()=>openRecord(record,card);
      grid.append(card);
    }
    rendered+=batch.length;
    if(rendered<visible.length)cardObserver.observe(get("pattern-more"));
  }
  function openRecord(record,card){
    if(ui.mobile.matches && cardMode){
      lastCard=card;
      pushed=true;
      listY=scrollY;
      history.pushState({...history.state,patternDetail:true},"");
    }
    cardMode=false;
    pdf=false;
    select(record);
    if(card||ui.mobile.matches){window.scrollTo(0,0);viewport.focus({preventScroll:true})}
  }
  function toList(){
    if(history.state?.fromSizes)return history.back();
    if(pushed && history.state?.patternDetail)return history.back();
    cardMode=true;
    const url=new URL(location.href);
    url.searchParams.delete("pattern_id");
    url.searchParams.delete("fit_id");
    history.replaceState(history.state,"",url);
    syncView();
    if(!lastCard?.isConnected)resetCards();
    window.scrollTo(0,listY);
    lastCard?.focus({preventScroll:true});
  }
  window.addEventListener("popstate",()=>{
    if(location.hash==="#fits"||history.state?.inlineFit)return;
    if(sizeMode()){
      syncView();
      requestAnimationFrame(()=>scrollTo(0,sizeScroll));
      return;
    }
    if(!ui.mobile.matches||location.hash==="#reports"||history.state?.fromSizes)return;
    if(!cardMode && !history.state?.patternDetail && pushed)toList();
    else if(cardMode && history.state?.patternDetail && selected){cardMode=false;select(selected);window.scrollTo(0,0)}
  });
  function resetCards(){rendered=0;get("pattern-grid").replaceChildren();appendCards()}
  get("pattern-gallery-toggle").onclick=()=>{
    if(mobile && ui.mobile.matches && !cardMode)return toList();
    if(mobile && ui.mobile.matches && selected)return openRecord(selected);
    cardMode=!cardMode;
    syncView();
    if(cardMode)resetCards();
    else cardObserver.disconnect();
    window.scrollTo(0,0);
  };
  get("pattern-gallery-close").onclick=get("pattern-gallery-toggle").onclick;
  function save(url,name){
    const a=element("a","");
    a.href=url;a.download=name;a.click();
  }
  function updateExports(){
    const count=(sizeMode()?sizeDrawings:visible).length;
    get("pdfCurrent").hidden=sizeMode()||cardMode;
    get("pdfCurrent").disabled=get("pattern-download").disabled=!selected||cardMode||sizeMode();
    for(const id of ["pdfBatch","pattern-batch"]){
      get(id).disabled=exporting||!count;
      get(id).textContent="批量图纸（"+count+"）";
    }
    reportsPDF.update();
  }
  get("pdfCurrent").onclick=get("pattern-download").onclick=get("pattern-modal-download").onclick=()=>{
    if(selected)save(pdfURL(),selected.pdf_file);
  };
  // ZIP32, stored entries. Preserve the original PDF bytes and UTF-8 filenames.
  function pdfArchive(files){
    const parts=[],directory=[],encoder=new TextEncoder();
    const crcTable=Uint32Array.from({length:256},(_,v)=>{
      for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);
      return v;
    });
    const u16=n=>[n&255,(n>>>8)&255],u32=n=>[...u16(n),...u16(n>>>16)];
    let offset=0,dirSize=0;
    for(const {name,bytes} of files){
      let crc=-1;
      for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);
      const path=encoder.encode(name);
      const fields=[...u16(20),...u16(0x800),...u16(0),...u16(0),...u16(33),
        ...u32(~crc),...u32(bytes.length),...u32(bytes.length),...u16(path.length),...u16(0)];
      const local=new Uint8Array([...u32(0x04034b50),...fields,...path]);
      const central=new Uint8Array([...u32(0x02014b50),...u16(20),...fields,
        ...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...path]);
      parts.push(local,bytes);
      directory.push(central);
      offset+=local.length+bytes.length;
      dirSize+=central.length;
    }
    const end=new Uint8Array([...u32(0x06054b50),...u32(0),...u16(files.length),
      ...u16(files.length),...u32(dirSize),...u32(offset),...u16(0)]);
    return new Blob([...parts,...directory,end],{type:"application/zip"});
  }
  get("pdfBatch").onclick=get("pattern-batch").onclick=async()=>{
    const rows=sizeMode()?sizeDrawings:visible;
    if(exporting||!rows.length)return;
    const status=get("pdfStatus"),files=[];
    exporting=true;
    updateExports();
    try{
      for(let i=0;i<rows.length;i+=5){
        status.textContent="正在读取 "+i+" / "+rows.length+" 份图纸";
        files.push(...await Promise.all(rows.slice(i,i+5).map(async record=>{
          try{
            const response=await fetch(pdfURL(record));
            const bytes=new Uint8Array(await response.arrayBuffer());
            if(!response.ok||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error();
            return {name:record.id+"_"+record.pdf_file.replace(/[\\/:*?"<>|]/g,"_"),bytes};
          }catch{throw Error(record.id+" 读取失败，未生成压缩包，请重试");}
        })));
      }
      exportFile(pdfArchive(files),"application/zip","版型图纸-"+files.length+"份.zip");
      status.textContent="已打包 "+files.length+" 份图纸";
    }catch(error){status.textContent=error.message}
    finally{exporting=false;updateExports()}
  };
  function exportFile(data,type,name){
    const url=URL.createObjectURL(new Blob([data],{type}));
    save(url,name);
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  get("pattern-json-export").onclick=()=>exportFile(JSON.stringify({...metadata,pattern_count:visible.length,
    patterns:visible.map(r=>({...r.fitment,dimension_unit:r.fitment.dimension_unit||"厘米"}))},null,2)+"\n","application/json;charset=utf-8","定制版型适配解析.json");
  get("pattern-export").onclick=()=>{
    const rows=[["品牌","车型","版型编号","年份区间","年份状态","版本","门数","侧片长","侧片高","单位","版型标题","PDF文件名","需确认事项"]];
    for(const r of visible){
      const f=r.fitment;
      rows.push([r.make,r.model,r.id,years(f)||(isGeneral(r)?"—":"待确认"),f.year_status,f.version,f.doors,
        f.side_panel_length,f.side_panel_height,f.dimension_unit||"厘米",r.actual_label,r.pdf_file,f.pending.join("；")]);
    }
    const quote=value=>'"'+String(value??"").replaceAll('"','""')+'"';
    exportFile("\uFEFF"+rows.map(row=>row.map(quote).join(",")).join("\r\n"),"text/csv;charset=utf-8","定制版型清单.csv");
  };
  document.addEventListener("keydown",event=>{
    if(event.key!=="/"||event.ctrlKey||event.altKey||event.metaKey||event.target.closest("input,textarea,select")||document.querySelector("dialog[open]"))return;
    event.preventDefault();
    if(location.hash==="#fits")return get("mapFitSearch")?.focus();
    if(location.hash==="#reports")return get("lookup").focus();
    if(sizeMode())return (ui.mobile.matches?document.querySelector(".mw-search input"):sizeQuery)?.focus();
    if(ui.mobile.matches && cardMode)return document.querySelector(".mw-search input")?.focus();
    if(ui.mobile.matches)get("openDirectory").click();
    search.focus();
  });
  const report=get("document");
  new MutationObserver(()=>{report.scrollTop=0}).observe(report,{childList:true});
  const reportsPDF=PatternPDF({get,overview,exportFile,pdfArchive,pdfURL,
    selected:()=>!cardMode&&!sizeMode()?selected:null,scope:()=>sizeMode()?sizeDrawings:visible,
    rules:()=>ruleData?.US.rows,canExport:()=>!exporting,updateExports});
  selected=records.find(r=>r.id===initial);
  search.value=saved?.q||"";
  const requestedSize=location.hash==="#patterns"&&!initial&&params.get("size");
  if(requestedSize){
    const region=params.get("market")||"US";
    const pivot=get("sizePivot");
    const size=SizeCodes.raw(requestedSize,region)||(region==="US"?(FitMatch.size(requestedSize)||requestedSize):requestedSize);
    const matches=region==="US"?records.filter(r=>overview.sizes(r).includes(size)):[];
    search.value="";
    if(matches.length){
      pivot.value=size;
      selected=matches.find(r=>catalog.get(r.id)?.basis==="同码")||matches[0];
      cardMode=false;
    }else{
      const key="missing:"+region+":"+size;
      pivot.add(new Option(region+" · "+size,key));
      pivot.value=key;
      const empty=get("pattern-empty");
      empty.textContent=region+" · "+size+" 暂无关联版型。";
      const reset=element("button","查看全部版型");
      reset.onclick=()=>{pivot.value="";filter()};
      empty.append(reset);
      empty.insertAdjacentHTML("beforeend",FitLinks.resources(size,region,"patterns"));
    }
  }else if(saved?.sizePivot)get("sizePivot").value=saved.sizePivot;
  if(!requestedSize&&saved?.fitPivot)get("fitPivot").value=saved.fitPivot;
  chooseScope(requestedSize?"all":saved?.scope||(params.get("project")==="hail"||selected?.project==="hail"?"hail":"all"));
  if(!requestedSize&&saved?.brand){brand.value=saved.brand;filter()}
  loadRules();
  overview.reload();
  window.addEventListener("fits-changed",overview.reload);
  if(saved && cardMode && !sizeMode()){
    while(rendered<Math.min(saved.count,visible.length))appendCards();
    window.scrollTo(0,listY);
  }
})();
