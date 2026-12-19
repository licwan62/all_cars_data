/* One mobile shell for the three live car tools. Reuse the original controls and
   data requests so the same filters, permissions and edits work on desktop. */
(() => {
  "use strict";
  const tabs = {
    vehicle:["size-match.html","查车型","car"],
    pattern:["custom-analysis.html","版型","layers"],
    fit:["custom-analysis.html","套车效果","box"]
  };
  const extra = document.currentScript?.dataset.tool;
  const page = extra || Object.keys(tabs).find(k => location.pathname.endsWith("/"+tabs[k][0]));
  if (!page || self!==top || location.protocol==="file:") return;
  const narrow = matchMedia("(max-width:760px)");
  const $ = (selector,root=document) => root.querySelector(selector);
  const icon = (name,size=22)=>SiteUI.icon(name,size);
  function node(tag,cls,text) {
    const el=document.createElement(tag);
    el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function button(label,svg,run) {
    const b=node("button","mw-button");
    b.type="button";
    b.setAttribute("aria-label",label);
    b.innerHTML=svg;
    b.onclick=run;
    return b;
  }
  const menuIcon='<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8h16M4 16h10"/></svg>';
  const prefix="car:mobile:v1:";
  function read(key) {
    try {return JSON.parse(sessionStorage.getItem(prefix+key))} catch {return null}
  }
  function store(key,value) {
    try {sessionStorage.setItem(prefix+key,JSON.stringify(value))} catch { /* Storage is optional in webviews. */ }
  }
  const address=()=>location.pathname+location.search+location.hash;
  const pending=read("next");
  const incoming=pending?.url===address() ? pending : null;
  store("next",null);
  const resume=incoming?.resume;
  let state, shell, restoreMatch, matchState, filterCount=0, count="", previous=0, distance=0;
  const urlFor=(key,params={})=>tabs[key][0]+"?"+FitLinks.qs(params)+(key==="fit"?"#fits":"");
  const carURL=(query)=>query?urlFor("vehicle",{view:"full",layout:"cards",q:query}):null;
  const patternURL=id=>id?urlFor("pattern",{pattern_id:id}):null;

  function remember(title,url) {
    if(!narrow.matches)return;
    const entries=recentEntries().filter(entry=>entry.url!==url);
    store("recent",[{title,url},...entries].slice(0,4));
  }
  function savePosition(){
    const url=new URL(location.href);
    const fit=url.searchParams.get("fit_id");
    if(page==="fit")url.searchParams.delete("fit_id");
    if(page==="pattern"){
      url.searchParams.delete("pattern_id");
      url.searchParams.delete("project");
    }
    if(extra)return;
    if(page==="vehicle" && restoreMatch){
      const token=new URL(restoreMatch(url.href)).searchParams.get("return");
      const last=read(page);
      if(last?.token)try{sessionStorage.removeItem("model-dashboard-return:"+last.token)}catch{}
      if(token)url.searchParams.set("restore",token);
    }
    store(page,{url:url.href,token:url.searchParams.get("restore"),fit,y:scrollY,...state?.save?.()});
  }
  function navigate(key,links) {
    if(typeof links[key]==="function")return links[key]();
    savePosition();
    const last=read(key);
    const url=new URL(links[key]||last?.url||tabs[key][0],location.href);
    if(key==="fit")url.hash="fits";
    const fit=url.searchParams.get("fit_id");
    const sameFit=key==="fit" && fit && fit===last?.fit;
    const saved=!links[key]||sameFit ? last : null;
    if(sameFit){
      url.search=new URL(last.url).search;
      url.searchParams.set("fit_id",fit);
    }
    if(url.origin!==location.origin||!url.pathname.endsWith("/"+tabs[key][0]))return;
    store("next",{url:url.pathname+url.search+url.hash,resume:saved,links});
    if(history.state?.carSheet && $("dialog.record-sheet[open]"))location.replace(url.href);
    else location.assign(url.href);
  }
  function nav(host,context,back) {
    const bar=node("nav","mw-tabs");
    bar.setAttribute("aria-label","车辆工具");
    for(const [key,[,name,glyph]] of Object.entries(tabs)){
      if(key==="fit"&&(host===document.body||host.id==="sheet"))continue;
      const b=button(name,icon(glyph),()=>{
        if(key==="pattern"&&host.id==="sheet"&&context().pattern)return navigate(key,context());
        if(key!==page)return navigate(key,context());
        back();
      });
      b.append(node("span","",name));
      if(key===page)b.setAttribute("aria-current","page");
      bar.append(b);
    }
    host.append(bar);
    return bar;
  }
  function sheet(title,items=[],actions=[]) {
    const d=node("dialog","mw-panel");
    d.setAttribute("aria-label",title);
    d.append(node("h2","",title));
    for(const text of items.filter(Boolean))d.append(node("p","",text));
    for(const [name,run] of actions){
      const b=node("button","mw-action",name);
      b.type="button";
      b.onclick=()=>{d.close();run()};
      d.append(b);
    }
    d.addEventListener("click",e=>{
      if(e.target===d && e.clientY<d.getBoundingClientRect().top)d.close();
    });
    d.onclose=()=>d.remove();
    document.body.append(d);
    d.showModal();
    return d;
  }
  function recentEntries(){
    const seen=new Set();
    return (read("recent")||[]).filter(item=>{
      if(!item.title || !item.url)return false;
      let url;
      try{url=new URL(item.url,location.href)}catch{return false}
      const tab=Object.keys(tabs).find(key=>url.pathname.endsWith("/"+tabs[key][0]));
      if(url.origin!==location.origin||!tab)return false;
      const key=tab+":"+item.title.toLowerCase().trim();
      if(seen.has(key))return false;
      seen.add(key);return true;
    });
  }
  function directory(){
    if($("dialog[open]"))return;
    const d=node("dialog","mw-panel mw-navigation");
    d.setAttribute("aria-label","站点导航");
    const menu=node("div","ui-directory mw-directory");
    menu.innerHTML=SiteUI.directory();
    d.append(menu);
    const reduce=matchMedia("(prefers-reduced-motion:reduce)");
    let closing=false;
    function dismiss(){
      if(closing)return;
      closing=true;
      if(reduce.matches)return d.close();
      const motion=d.animate([{transform:getComputedStyle(d).transform,opacity:1},{transform:"translateX(-100%)",opacity:.45}],
        {duration:180,easing:"ease-in",fill:"forwards"});
      motion.finished.then(()=>d.close(),()=>d.close());
    }
    d.oncancel=e=>{e.preventDefault();dismiss()};
    d.onclose=()=>d.remove();
    SiteUI.bindDirectory(menu,dismiss);
    const query=$("input",menu);
    const target=menu.querySelector('[data-path="/car/custom-analysis.html"]');
    if(target){
      $("span",target).textContent="定制&通用版型";
      if(page==="pattern"&&location.hash!=="#patterns"){
        target.removeAttribute("aria-current");
        target.href="custom-analysis.html#patterns";
      }
    }
    const rules=menu.querySelector('[data-path="/car/size-ref.html"]');
    if(rules){
      rules.href="custom-analysis.html#sizes";
      rules.removeAttribute("aria-current");
      $("span",rules).textContent="尺码与尺寸";
    }
    // Both tabs are in one workspace. Leave the legacy address searchable.
    if(rules && target){
      rules.hidden=true;
      query.addEventListener("input",()=>{
        rules.hidden=true;
        if(/尺寸|尺码|版型|图纸/.test(query.value)){
          target.hidden=false;
          target.closest(".ui-dir-column").hidden=false;
          $(".ui-dir-empty",menu).hidden=true;
        }
      });
    }
    const group=node("section","mw-recent");
    $(".ui-dir-top",menu).after(group);
    function historyList(){
      const items=recentEntries();
      group.replaceChildren();
      group.hidden=!items.length||!!query.value.trim();
      if(!items.length)return;
      const header=node("div","mw-recent-title");
      const clear=node("button","","清空");
      clear.type="button";
      clear.onclick=()=>{
        store("recent",[]);group.replaceChildren();
        const undo=node("button","","撤销");
        undo.onclick=()=>{store("recent",items);historyList()};
        const bar=node("div","mw-recent-title");
        bar.append(node("span","","已清空最近浏览"),undo);
        group.append(bar);
      };
      header.append(node("h3","","最近浏览"),clear);
      group.append(header);
      for(const item of items){
        const row=node("div","mw-recent-item");
        const link=node("a","",item.title);
        const key=Object.keys(tabs).find(k=>new URL(item.url,location.href).pathname.endsWith("/"+tabs[k][0]));
        link.href=item.url;
        link.prepend(node("small","",tabs[key][1]));
        const remove=button("删除历史记录 "+item.title,icon("close",15),()=>{
          store("recent",items.filter(i=>i!==item));historyList();
        });
        row.append(link,remove);group.append(row);
      }
    }
    historyList();
    query.addEventListener("input",historyList);
    let start;
    d.addEventListener("pointerdown",event=>{
      if(!event.isPrimary||event.target.closest("input"))return;
      start={x:event.clientX,y:event.clientY,id:event.pointerId};
    });
    d.addEventListener("pointermove",event=>{
      if(!start||event.pointerId!==start.id)return;
      const dx=event.clientX-start.x;
      if(dx>=-9||Math.abs(dx)<Math.abs(event.clientY-start.y)*1.3)return;
      d.setPointerCapture(start.id);
      if(!reduce.matches)d.style.transform="translateX("+dx+"px)";
    });
    function end(event){
      if(!start||event.pointerId!==start.id)return;
      const dx=start.x-event.clientX,dy=Math.abs(event.clientY-start.y);
      start=null;
      if(event.type==="pointerup" && dx>50 && dx>dy*1.3)dismiss();
      else d.style.removeProperty("transform");
    }
    d.addEventListener("pointerup",end);
    d.addEventListener("pointercancel",end);
    document.body.append(d);
    d.showModal();
    $(".ui-dir-home",menu).focus({preventScroll:true});
  }
  // Edge gestures leave photo swipes, tables and horizontal scroll areas alone.
  let edge;
  document.addEventListener("touchstart",e=>{
    const x=e.touches[0]?.clientX;
    edge=narrow.matches && e.touches.length===1 && (x<24||x>innerWidth-24) &&
      !e.target.closest("dialog,table,input,select,.gesture,.photo-stack,.size-chart-jumps") && !state?.back ? e.touches[0] : null;
  },{passive:true});
  document.addEventListener("touchend",e=>{
    if(!edge)return;
    const {clientX:x,clientY:y}=e.changedTouches[0];
    const dx=(x-edge.clientX)*(edge.clientX<24?1:-1);
    if(dx>60 && dx>Math.abs(y-edge.clientY)*1.8)directory();
    edge=null;
  },{passive:true});
  function heading(host,left,right,details) {
    const top=node("header","mw-head");
    const title=node("b",""), sub=node("small","");
    const center=button("页面说明","",()=>{
      const data=details();
      sheet(data.title,[data.subtitle,...data.info]);
    });
    center.classList.add("mw-title");
    const labels=node("span","");
    labels.append(title,sub);
    center.append(labels);
    center.insertAdjacentHTML("beforeend",icon("down",15));
    top.append(left,center,right);
    host.prepend(top);
    return data=>{
      title.textContent=data.title;
      sub.textContent=data.subtitle||"";
      sub.hidden=!sub.textContent;
      center.setAttribute("aria-label",[data.title,data.subtitle,"页面说明"].filter(Boolean).join("，"));
    };
  }
  // Move native triggers only while the mobile layout is mounted.
  function relocate(el,cleanup) {
    const marker=document.createComment("desktop control");
    el.before(marker);
    cleanup.push(()=>marker.replaceWith(el));
    return el;
  }
  function showSearch() {
    distance=0;
    shell?.search?.classList.remove("mw-away");
  }
  function follow(y) {
    if(!shell?.search)return;
    const delta=y-previous;
    previous=y;
    if(y<8 || shell.search.contains(document.activeElement))return showSearch();
    distance=distance*delta<0?delta:distance+delta;
    if(distance<=-12)showSearch();
    if(distance>=32 && y>40)shell.search.classList.add("mw-away");
  }
  function searchBar(host,cleanup){
    const row=node("div","mw-search");
    const match=page==="vehicle";
    const input=match?state.search:node("input","");
    const savedLabel=state.filter.getAttribute("aria-label");
    input.type="search";
    input.setAttribute("enterkeyhint","search");
    const filter=relocate(state.filter,cleanup);
    cleanup.push(()=>savedLabel?filter.setAttribute("aria-label",savedLabel):filter.removeAttribute("aria-label"));
    filter.setAttribute("aria-label",extra?"筛选":filter.id==="sizeFilter"?"筛选尺码":page==="pattern"?"筛选版型与目录":match?"筛选":"尺码与筛选");
    if(!match){
      input.placeholder=state.search.placeholder||"搜索车型、尺码或版型";
      input.setAttribute("aria-label",input.placeholder);
      input.oninput=()=>{
        if(input.composing)return;
        state.search.value=input.value;
        state.search.dispatchEvent(new Event("input",{bubbles:true}));
      };
      input.oncompositionstart=()=>input.composing=true;
      input.oncompositionend=()=>{input.composing=false;input.oninput()};
      input.onkeydown=e=>{
        if(e.key==="Enter"&&!e.isComposing){
          if(page==="fit")$("#showResults").click();
          input.blur();
        }
      };
      if(page==="fit"){
        const toggle=relocate($("#toggle"),cleanup);
        toggle.textContent="更多筛选";
        $("#catalog .bar").append(toggle);
        toggle.addEventListener("click",closeCatalog);
        cleanup.push(()=>{toggle.textContent="筛选";toggle.removeEventListener("click",closeCatalog)});
      }
    }
    const action=button("搜索",icon("search"),()=>{
      if(input.value){
        input.value="";
        input.dispatchEvent(new Event("input",{bubbles:true}));
      }
      input.focus({preventScroll:true});
    });
    const refresh=()=>{
      const clear=!!input.value;
      action.innerHTML=icon(clear?"close":"search",20);
      action.setAttribute("aria-label",clear?"清除搜索":"搜索");
    };
    input.addEventListener("input",refresh);
    cleanup.push(()=>input.removeEventListener("input",refresh));
    row.addEventListener("focusin",showSearch);
    row.append(filter,match?relocate(input.closest(".global-search"),cleanup):input,action);
    host.append(row);
    return {search:row,input,refresh};
  }
  function closeCatalog(){$("#catalogMenu").close()}
  function cleanupShell(){
    if(!shell)return;
    for(const restore of shell.cleanup)restore();
    shell.top.remove();
    shell.nav.remove();
    shell.search?.remove();
    shell=null;
  }
  function list(data){
    state=data;
    if(!narrow.matches||!state.more)return;
    const match=page==="vehicle";
    const host=match?$(".match-bar"):document.body;
    if(!shell?.top.isConnected || shell.more!==state.more || shell.filter!==state.filter || !!state.search!==!!shell.search || !!state.back!==shell.back){
      cleanupShell();
      const cleanup=[];
      const left=button(state.back?"返回版型列表":"站点导航",state.back?icon("left"):menuIcon,()=>state.back?state.back():directory());
      const update=heading(host,left,relocate(state.more,cleanup),()=>state);
      const top=$(".mw-head",host);
      const bar=nav(document.body,()=>state.links?.()||{},()=>state.back?state.back():toStart());
      shell={top,nav:bar,cleanup,update,more:state.more,filter:state.filter,back:!!state.back};
      if(state.search)Object.assign(shell,searchBar(host,cleanup));
      if(page==="pattern" && state.back){
        $(".pattern-nav").prepend(relocate($("#openDirectory"),cleanup));
        for(const id of ["pattern-pdf-tab","pattern-full-tab"])$("#drawingActions").prepend(relocate($("#"+id),cleanup));
      }
      if(match){
        const menu=$("[data-pane=more]");
        const theme=node("div","mw-theme");
        theme.innerHTML=SiteUI.modes();
        SiteUI.bindModes(theme);
        menu.append(theme);
        cleanup.push(()=>theme.remove());
      }
      document.documentElement.classList.add("mw");
    }
    document.documentElement.classList.toggle("mw-detail",!!state.back);
    document.documentElement.classList.toggle("mw-no-search",!state.search);
    shell.update(data);
    if(shell.input){
      if(!match && shell.input!==document.activeElement)shell.input.value=state.search.value;
      shell.refresh();
      state.filter.classList.toggle("mw-filtered",!!data.filtered);
    }
  }
  function toStart(){
    const surface=$(".size-results-wrap");
    if(surface)surface.scrollTop=0;
    else scrollTo(0,0);
    showSearch();
  }
  function forFit(f,id){
    return {fit:urlFor("fit",{fit_id:f.id}),pattern:patternURL(id),vehicle:f.suggestion?.href||carURL(FitLinks.vehicleQuery(f))};
  }
  function related(root,pattern,query) {
    const block=$(".fit-links",root);
    const ctx=block?.fitContext;
    const suggestion=pattern && window.FitMatch?.patternLink(FitMatch.pattern(pattern));
    const own={pattern:patternURL(pattern),vehicle:suggestion||carURL(query)};
    const previous=incoming?.links;
    if(!ctx){
      if(pattern && previous?.pattern===own.pattern)return previous;
      if(block?.fitReady){
        const waitFor=key=>async()=>{
          const pending=block.fitReady;
          await pending;
          if(!block.isConnected || pending!==block.fitReady || root.closest("dialog:not([open])"))return;
          if(block.fitContext)navigate(key,related(root,pattern,query));
          else sheet("关联资料暂不可用",[block.textContent],[[tabs[key][1],()=>navigate(key,{})]]);
        };
        return {...own,fit:waitFor("fit"),[pattern?"vehicle":"pattern"]:waitFor(pattern?"vehicle":"pattern")};
      }
      return own;
    }
    const {q,stats,items,vehicle}=ctx;
    const links={...own,fit:urlFor("fit",q)};
    if(vehicle)links.vehicle=carURL([vehicle.year,vehicle.make,vehicle.model].join(" "));
    const precise=items.filter(f=>vehicle?.dimension_id && f.suggestion?.dimension===vehicle.dimension_id);
    const same=items.filter(f=>f.size && f.size===vehicle?.auto_size && (!f.suggestion?.dimension || f.suggestion.dimension===vehicle.dimension_id));
    const prior=items.find(f=>forFit(f).fit===previous?.fit && (!vehicle?.auto_size || f.size===vehicle.auto_size));
    const item=prior || (precise.length===1?precise[0]:stats.fits===1?items[0]:stats.fits===items.length && same.length===1?same[0]:null);
    if(item){
      const targets=forFit(item,item.pattern_id||FitLinks.hailPattern(item));
      links.fit=targets.fit;
      if(!vehicle)links.vehicle=targets.vehicle||links.vehicle;
      if(!pattern)links.pattern=targets.pattern;
    }else if(items.length){
      // A common drawing may cover several models. Ask for the specific case
      // only when the user actually wants to visit another business page.
      const key=pattern?"vehicle":"pattern";
      const choices=new Map();
      for(const f of items){
        const targets=forFit(f,f.pattern_id||FitLinks.hailPattern(f));
        if(!targets[key])continue;
        const label=pattern?FitLinks.vehicleQuery(f):[f.pattern_id||FitLinks.hailPattern(f),SizeCodes.code(f.size,f.market)].filter(Boolean).join(" · ");
        choices.set(targets[key],[label,()=>navigate(key,targets)]);
      }
      if(choices.size)links[key]=()=>sheet(pattern?"选择车型":"选择版型",
        [stats.leads?"包含待核线索，请核对配置。":"请选择相关记录。"],
        [...choices.values(),...(stats.fits>items.length?[["查看全部套车效果",()=>navigate("fit",links)]]:[])]);
    }
    if(vehicle && ctx.drawings?.length && !links.pattern){
      const [first,...others]=ctx.drawings;
      links.pattern=others.length?()=>sheet("图纸建议",["按当前车系和推荐尺码匹配，适配关系待核。"],
        ctx.drawings.map(p=>[[p.id,SizeCodes.code(p.size)].filter(Boolean).join(" · "),()=>navigate("pattern",{...links,pattern:patternURL(p.id)})])):patternURL(first.id);
    }
    return links;
  }
  // Dialog controls must stay inside the browser's modal layer. Restore the
  // original header if the screen crosses the phone breakpoint while open.
  function adaptDialog(dialog,host,head,mount){
    const cleanup=[];
    dialog.mobileLayout=()=>{
      if(narrow.matches){
        mount(el=>relocate(el,cleanup));
        head.hidden=true;
      }else{
        for(const restore of cleanup.splice(0))restore();
        $(":scope > .mw-head",host)?.remove();
        $(":scope > .mw-tabs",host)?.remove();
        head.hidden=false;
      }
    };
    if(narrow.matches)dialog.mobileLayout();
  }
  function fitDetail(dialog,f,title,pattern){
    const host=$("#sheet",dialog);
    const head=$(".head",host);
    const back=$("[data-close]",head);

    const data={title:SizeCodes.label(f.size,f.market)||"套车详情",subtitle:[f.series,pattern&&!f.pattern_id?"版型待核":f.rating].filter(Boolean).join(" · "),
      info:[title,pattern,f.vehicle?.vehicle_id?"已关联车型":"车型待确认","来源为 ECS 套车台账，模拟效果需另做实车验证。"]};
    adaptDialog(dialog,host,head,move=>{
      back.innerHTML=icon("left");
      heading(host,move(back),move($("#caseTools",head)),()=>data)(data);
      nav(host,()=>forFit(f,pattern),()=>back.click());
    });
    remember(title,urlFor("fit",{fit_id:f.id}));
  }
  function vehicleDetail(dialog,handle){
    const isModel=dialog.classList.contains("model-detail-sheet");
    const close=$("[data-close-model],[data-detail-close]",handle);
    const title=[$("p",handle)?.textContent,$("h2",handle)?.textContent].slice(isModel?0:1).join(" ");
    const shortTitle=title.replace(/ Super Duty$/i,"");
    const details=()=>({title:shortTitle,subtitle:isModel && dialog.dataset.level==="dimensions"?"全量尺寸与配置":isModel?(incoming?.links?.fit?"年款与尺码 · 配置待核":"年款与尺码"):$("span",handle)?.textContent,
      info:[title,$("span",handle)?.textContent,$(".match-basis")?.textContent,"请按年款和配置核对尺码，同车系套车线索仅供参考。"]});
    const goTo=selector=>()=>{
      const target=$(selector,dialog);
      target?.scrollIntoView({block:"center"});
      target?.focus({preventScroll:true});
    };
    const actions=isModel?[
      ["选择年款",goTo("[data-card-year]")],["选择配置",goTo("[data-card-config]")],
      ["重置年款和配置",()=>$("[data-card-reset]",dialog).click()]
    ]: [...dialog.querySelectorAll(dialog.classList.contains("insights")?"[data-copy-text]":"[data-detail-tab],[data-copy-text]")].map(b=>[b.textContent.trim(),()=>b.click()]);
    const more=button("更多操作",icon("more"),()=>{
      if(isModel && dialog.dataset.level==="dimensions"){
        return sheet("全量记录",["按原始配置展示长、宽、高。点缩略图可切换对应年款的图片。"],[["返回压缩尺码",()=>close.click()]]);
      }
      sheet("更多操作",[],actions);
    });
    const query=[$("[data-card-year]",dialog)?.value,title].filter(Boolean).join(" ");
    const original=incoming?.links;
    let update;
    function chooseConfiguration(key){
      // Defer the lookup until a single year/configuration has been chosen.
      const rows=dialog.querySelectorAll("[data-year-row]");
      const open=event=>{
        if(!event.target.closest("[data-year-row]"))return;
        dialog.removeEventListener("click",open,true);
        dialog.querySelector(".mw-pick")?.remove();
        requestAnimationFrame(()=>{
          const detail=$(".vehicle-detail-drawer[open]");
          if(detail)navigate(key,related(detail,null,query));
        });
      };
      dialog.cancelPick?.();
      const cancel=()=>{
        dialog.removeEventListener("click",open,true);
        dialog.querySelector(".mw-pick")?.remove();
      };
      dialog.cancelPick=cancel;
      dialog.addEventListener("click",open,true);
      if(rows.length===1)return rows[0].click();
      const groups=dialog.querySelectorAll("[data-size-row]");
      if(groups.length===1)groups[0].click();
      const expanded=dialog.querySelectorAll("[data-year-row]");
      if(expanded.length===1)return expanded[0].click();
      const notice=node("button","mw-pick","请选择一条配置查看"+tabs[key][1]+"　·　取消");
      notice.onclick=cancel;
      $(".model-years",dialog).before(notice);
    }
    function targets(){
      if(!isModel)return related(dialog,null,query);
      const linked=original?.vehicle && matchState?.query===new URL(original.vehicle,location.href).searchParams.get("q");
      if(linked && !dialog.changedSelection)return original;
      return {fit:()=>chooseConfiguration("fit"),pattern:()=>chooseConfiguration("pattern")};
    }
    dialog.addEventListener("change",()=>dialog.changedSelection=true);
    adaptDialog(dialog,dialog,handle,move=>{
      update=heading(dialog,move(close),more,details);
      update(details());
      nav(dialog,targets,()=>close.click());
    });
    if(isModel)dialog.onLevel=full=>update?.(full?{...details(),subtitle:"全量尺寸与配置"}:details());
    if(!isModel){
      for(const tab of dialog.querySelectorAll("[data-detail-tab]"))tab.addEventListener("click",()=>{
        update?.({...details(),subtitle:tab.textContent.trim()});
      });
    }
    remember(title,carURL(query));
  }
  function matchReady(app,save){
    restoreMatch=save;
    const surface=$(".match-workspace",app);
    surface.addEventListener("scroll",event=>{
      if(event.target.matches(".size-results-wrap"))follow(event.target.scrollTop);
    },true);
    syncMatch();
  }
  function syncMatch(){
    if(!restoreMatch)return;
    const input=$(".global-search-input");
    const market=$("[data-market-label]")?.textContent;
    const basis=$(".match-basis")?.textContent;
    const subtitle=[market,count,filterCount?filterCount+" 项筛选":""].filter(Boolean).join(" · ");
    list({title:"查车型",subtitle,info:[basis,matchState?.query, $(".match-applied")?.textContent,
      "按品牌、年款和配置查找车型，点击车型查看年款与对应尺码。"],
      filtered:filterCount,search:input,filter:$('[data-menu="filters"]'),more:$('[data-menu="more"]')});
  }
  function matchScope(data,n){
    matchState=data;
    filterCount=n;
    count="";
    syncMatch();
  }
  let deepLink=!!incoming?.links?.vehicle || new URLSearchParams(location.search).has("model");
  function matchResults(total,cards,results){
    count=total.toLocaleString()+(cards?" 款":" 条");
    syncMatch();
    $(".mw-hint")?.remove();
    const summary=$(".search-summary")?.textContent||"";
    if(narrow.matches && incoming?.links?.vehicle && total!==1 && summary.includes("未匹配的词")){
      const note=node("button","mw-hint",summary.split("；")[0]+"。查看检索范围");
      note.onclick=()=>sheet("车型待核",[matchState.query,summary.split("。")[0],"请核对车型与年款，当前结果可能包含同品牌其他车型。"]);
      results.before(note);
    }
    if(!deepLink||!narrow.matches||!cards||!total)return;
    deepLink=false;
    if(total===1)requestAnimationFrame(()=> $("[data-open-model]",results)?.click());
  }
  function viewport(){
    if(!narrow.matches)return;
    const vv=window.visualViewport;
    const inset=vv?Math.max(0,innerHeight-vv.height-vv.offsetTop):0;
    const typing=inset>90 && document.activeElement?.matches("textarea,input");
    document.documentElement.style.setProperty("--mw-keyboard",typing?inset+"px":"0px");
    document.documentElement.classList.toggle("mw-typing",!!typing);
  }
  window.visualViewport?.addEventListener("resize",viewport);
  window.visualViewport?.addEventListener("scroll",viewport);
  document.addEventListener("focusout",()=>requestAnimationFrame(viewport));
  window.addEventListener("scroll",()=>follow(Math.max(0,scrollY)),{passive:true});
  narrow.addEventListener("change",()=>{
    cleanupShell();
    document.documentElement.classList.remove("mw","mw-no-search","mw-detail","mw-typing");
    if(narrow.matches && state)list(state);
    document.querySelectorAll("dialog[open]").forEach(d=>d.mobileLayout?.());
    if(!narrow.matches)$(".mw-hint")?.remove();
  });
  window.CarMobile={list,sheet,follow,matchReady,matchScope,matchResults,fitDetail,vehicleDetail,related,resume,remember};
})();
