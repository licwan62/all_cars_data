(() => {
"use strict";
const {api,asset,label,esc:e,qs,spec,base,channel}=FitLinks;
const $=id=>document.getElementById(id), $$=(s,p=document)=>[...p.querySelectorAll(s)];
const manager=$("fitManager"),trigger=$("caseToggle");
const expanded=()=>location.hash==="#fits";
const managerURL=query=>"?"+qs(query)+"#fits";
function announce(){channel?.postMessage("changed");window.dispatchEvent(new Event("fits-changed"))}
const views={gallery:"套车效果",models:"车体模型",upload:"批量上传",pending:"待确认",trash:"回收站"};
const angles={LEFT:"左视",FRONT:"前视",RIGHT:"右视",REAR:"后视",LEFT_FRONT_HIGH:"左前高",RIGHT_REAR_LOW:"右后低",VEHICLE_SIDE:"裸车侧视",VEHICLE_FRONT_3Q:"裸车前侧",ATLAS:"图集"};
const ratings="待评估 合适 偏紧 偏松 过短 过长 局部问题 模拟异常".split(" ");
const fields={market:"市场",make:"品牌",model:"车型",year:"年份",generation:"代际",body_type:"车身",doors:"门数",version:"版本",trim:"TRIM",cab_oem:"CAB",bed_label:"BED",bed_type:"货箱类型"};
const filterNames={market:"市场",series:"系列",category:"版型类别",make:"品牌",year:"年款",rating:"评价",size:"模拟尺码"};
const mobile=window.CarMobile;
let inline=false,healthRequest;
let q=read(),health={},rows=[],page,listing,details,active,focus,angle="LEFT_FRONT_HIGH",scale=1,mode="cards",delay;
const selected=new Set(),drafts=new Map();
let versionTarget=null;
const opts=(arr,cur)=>arr.map(x=>{let [v,t]=Array.isArray(x)?x:[x,x];return `<option value="${e(v)}" ${String(cur)===String(v)?"selected":""}>${e(t)}</option>`}).join("");
const select=(id,arr,cur,placeholder="")=>`<select id="${id}" aria-label="${e(placeholder||id)}">${opts(placeholder?[["",placeholder],...arr]:arr,cur)}</select>`;
const field=(name,html)=>`<label class="field"><small>${name}</small>${html}</label>`;
const input=(id,value="",placeholder="")=>`<input id="${id}" placeholder="${e(placeholder)}" value="${e(value)}">`;
const button=(id,text,primary=false)=>`<button type="button" id="${id}" class="${primary?"primary":""}">${text}</button>`;
const thumb=(r,a=angle)=>asset(r.thumbs[a]||r.thumbs.LEFT||Object.values(r.thumbs)[0]);
const title=r=>FitLinks.standardTitle(r)||window.FitMatch?.primaryYearName(r.model_name)||r.model_name||"未关联车型";
const dimensions=FitLinks.dimensions;
const current=f=>f.versions.find(v=>v.id===f.current);
const patternSelect=(id,value)=>select(id,health.patterns.map(r=>[r.id,r.id+" · "+r.label]),value,"版型待核");
const pattern=id=>({pattern_id:id,edition:health.patterns.find(r=>r.id===id)?.edition||""});
function read(){
  if(!expanded())return {view:"gallery"};
  const query={view:"gallery",...Object.fromEntries(new URLSearchParams(location.search))};
  if(["US","EU","RU"].includes(query.store)){
    query.market ||= query.store;
    delete query.store;
  }
  return query;
}
function error(err){
  if(err.name==="AbortError")return;
  const host=$("pop").open?$("panel"):$("drawer").open?$("sheet"):null;
  const msg=host?.querySelector(".error")||$("message");
  msg.innerHTML=e(err.message||"服务不可用")+' <button type="button">重新读取</button>';
  msg.querySelector("button").onclick=()=>host?msg.textContent="请重试原操作，草稿已保留":init();
  msg.scrollIntoView({block:"nearest"});
}
window.addEventListener("unhandledrejection",ev=>{
  if(expanded()||$("drawer").open||$("pop").open){ev.preventDefault();error(ev.reason)}
});
function go(changes,replace=false){
  q={...q,...changes};
  history[replace?"replaceState":"pushState"]({gallery:true},"",managerURL(q));
  inline=false;
  showManager(true);
  return render();
}
function navigate(view){q={};selected.clear();selecting=false;return go({view})}
function head(text){
  return `<div class="bar head"><button data-close>返回</button><strong id="panel-title">${e(text)}</strong></div><p class="error" role="alert"></p>`;
}
function popup(text,html){
  $("panel").innerHTML=head(text)+html;
  if(!$("pop").open)$("pop").showModal();
  $("pop").scrollTop=0;
}
function leaveDetail() {
  saveDraft();
  details?.abort();
  active=null;
  $("drawer").close();
  $("sheet").replaceChildren();
  if(focus?.isConnected)focus.focus({preventScroll:true});
  else $("actions").focus({preventScroll:true});
  if (refreshPending) {
    refreshPending=false;
    if(expanded())render(true);
  }
}
function dismiss(dialog){
  if(dialog===$("drawer")&&$("exitImage"))return $("exitImage").click();
  if(dialog!==$("drawer"))return dialog.close();
  if(history.state?.fitDetail)return history.back();
  delete q.fit_id;
  history.replaceState({gallery:true},"",managerURL(q));
  leaveDetail();
}
for(const d of [$("drawer"),$("pop")]){
  d.oncancel=event=>{event.preventDefault();dismiss(d)};
  d.onclick=event=>{
    const rect=d.getBoundingClientRect();
    const outside=event.target===d && (event.clientX<rect.left || event.clientX>=rect.right || event.clientY<rect.top || event.clientY>=rect.bottom);
    if(outside||event.target.closest("[data-close]"))dismiss(d);
  };
}
function saveDraft(){
  if(!active||!$("note"))return;
  const values=Object.fromEntries(["note","rating","road","proof","pat","series","system","sim"].map(k=>[k,$(k).value]));
  if ($("editForm").dataset.changed) drafts.set(active.id,{...values,rev:drafts.get(active.id)?.rev??active.rev});
}
window.addEventListener("popstate",()=>{
  if(history.state?.carSheet||document.querySelector("dialog.picture-sheet[open],dialog.record-sheet[open]"))return;
  if(!expanded()){
    if(inline&&history.state?.inlineFit)return;
    if($("drawer").open)leaveDetail();
    inline=false;
    showManager(false);
    return;
  }
  if(manager.hidden)return;
  // Browsers without native fullscreen use the in-page image stage.
  if(ui.mobile.matches && $("exitImage")){
    history.pushState({fitDetail:true},"",managerURL(q));
    $("exitImage").click();
    return;
  }
  saveDraft();
  $("pop").close();
  const before=q;
  q=read();
  const listKey=({fit_id,...rest})=>qs(rest);
  if (listKey(before) === listKey(q) && page) {
    if(q.fit_id)open(q.fit_id,rowFor(q.fit_id),true);
    else leaveDetail();
  } else render();
});
let selecting=false, loading=false, refreshPending=false;
const ui=window.FitUI;
const icon=SiteUI.icon;
const rowFor=id=>document.querySelector('[data-open="'+CSS.escape(id)+'"]');
ui.attachMenu($("toggle"),$("tools"));
ui.attachMenu($("actions"),$("operations"));
ui.mobileDirectory($("catalogToggle"),$("catalogMenu"),$("catalog"));
$("operations").insertAdjacentHTML("beforeend",SiteUI.modes());
SiteUI.bindModes($("operations"));
$("operations").addEventListener("click",event=>{
  if(event.target.closest("button"))$("operations").close();
});
$("upload").onclick=()=>navigate("upload");
$("addCases").onclick=()=>$("upload").click();
$("startPicking").onclick=()=>$("selectMode").click();
$("caseSearch").oninput=()=>{
  if(!$("q"))return;
  $("q").value=$("caseSearch").value;
  $("q").dispatchEvent(new Event("input"));
};
$("group").onchange=()=>{
  $("find").value="";
  go({group:$("group").value,label:"",offset:0});
};
$("find").oninput=()=>$$("button",$("labels")).forEach(b=>b.hidden=!b.textContent.toLowerCase().includes($("find").value.toLowerCase()));
function download(name,content){
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function exportRows(){
  const entries=[];
  const query={...q};
  for(let offset=0;;offset+=500){
    const p=await FitLinks.resolve({...query,offset,limit:500});
    entries.push(...p.items.map(r=>[r.id,title(r),r.links.map(l=>l.vehicle_id).join(" / "),r.links[0]?.type,
      r.vehicle.length_mm?dimensions(r.vehicle):"",r.size,r.system,r.vehicle.auto_size,r.series,r.pattern_id,r.edition,r.rating,r.note,r.hint]));
    if(entries.length>=p.total||!p.items.length)break;
  }
  const csv=[["案例","车型","单年ID","关联类型","长宽高（厘米）","模拟","体系","推荐","系列","版型","版次","评价","备注","待核线索"],...entries].map(row=>row.map(v=>'"'+String(v??"").replace(/^[\s=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
  download("套车效果.csv","\uFEFF"+csv);
}
function setupFilters(){
  $("query").innerHTML=`<input id="q" type="search" placeholder="车型、原始名称、尺码代码或版型" aria-label="搜索图库">${field("预览视角",select("angle",Object.entries(angles).slice(0,6),angle))}`;
  $("q").oninput=()=>{
    clearTimeout(delay);
    delay=setTimeout(()=>go({q:$("q").value,offset:0,label:""},true),260);
  };
  $("q").onkeydown=event=>{
    if (event.key==="Enter"&&!event.isComposing) $("showResults").click();
  };
  $("showResults").onclick=()=>{
    clearTimeout(delay);
    if($("q").value!==(q.q||""))go({q:$("q").value,offset:0,label:""},true);
  };
  $("angle").onchange=()=>{angle=$("angle").value;drawRows()};
  $("mode").onclick=()=>{mode=mode==="cards"?"table":"cards";render()};
  $("selectMode").onclick=()=>{
    selecting=!selecting;
    selected.clear();
    drawStats();
    drawRows();
  };
  $("clear").onclick=()=>{clearTimeout(delay);$("find").value="";navigate(q.view)};
  $("export").onclick=exportRows;
}
function drawStats() {
  const s=page.stats;
  const name=q.label||q.pattern_id||q.shipping||q.size||SizeCodes.raw(q.q,q.market)||q.q||q.series||views[q.view];
  const counts=[page.total+(q.view==="models"?" 个模型":" 个案例")];
  if(s.pending)counts.push(s.pending+" 待核");
  if(s.vehicles)counts.push(s.vehicles+" 个精确配置");
  $("stats").innerHTML=`<strong>${e(SizeCodes.label(name,q.market))}</strong><small>${counts.join(" · ")}</small>`;
  if(q.size)$("stats").insertAdjacentHTML("beforeend",FitLinks.resources(q.size,q.market||"US","fits"));
  $("selectMode").textContent=selecting?"退出选择":"选择案例";
  $("startPicking").textContent=selecting?"退出多选":"对比与多选";
  if(selecting){
    $("stats").insertAdjacentHTML("beforeend",button("compare","对比 ("+selected.size+")")+
      (health.level>=2?button("batch","批量校正"):"")+button("finishSelection","完成"));
    $("compare").disabled=selected.size<2||selected.size>4;
    $("stats").insertAdjacentHTML("beforeend",button("selectedReports","导出所选集成 PDF"));
    $("selectedReports").disabled=!selected.size;
    $("selectedReports").onclick=()=>window.dispatchEvent(new CustomEvent("fit-export",{detail:[...selected]}));
    $("compare").onclick=compare;
    $("finishSelection").onclick=$("selectMode").onclick;
    if($("batch")){
      $("batch").disabled=!selected.size;
      $("batch").onclick=async()=>choose(await Promise.all([...selected].map(id=>api("/"+id))));
    }
  }
}
function markup(r) {
  const model=q.view==="models";
  const check=selecting?`<input type="checkbox" data-pick="${r.id}" aria-label="勾选 ${e(title(r))}" ${selected.has(r.id)?"checked":""}>`:"";
  const image=`<img loading="lazy" draggable="false" src="${thumb(r)}" alt="${e(angles[angle])}">`;
  const mark=r.hint||(r.pending?"待确认":r.rating==="待评估"?"已关联":r.rating);
  const attrs=`tabindex="0" data-open="${r.id}"`;
  const linked=!selecting&&!model&&window.fitOverview?.find(r.id);
  const overview=linked?`<button type="button" data-overview="${e(r.id)}">联动查看</button>`:"";
  if(mode==="table"||model)return `<tr ${attrs}><td>${check}${image}</td><td>${e(title(r))}</td><td>${model?r.count:e(SizeCodes.label(r.size,r.market)+" / "+(SizeCodes.label(r.vehicle.auto_size,r.market)||"—"))}</td><td>${e(model?r.model_name:r.series+" / "+(r.pattern_id||"—"))}</td><td>${e(mark)}</td></tr>`;
  return `<article ${attrs} role="button">${check?'<span class="pick">'+check+'</span>':""}${image}<div><h3>${e(title(r))}</h3>
    <div class="caption"><b>${e(SizeCodes.label(r.size,r.market)||"尺码待核")}</b><small>${e(r.series)}</small><small>${e(mark)}</small>${overview}</div></div></article>`;
}
function drawRows(added) {
  const model=q.view==="models";
  if(!rows.length){
    $("content").innerHTML='<div class="empty"><h2>没有符合条件的案例</h2><button id="resetList">清除筛选</button></div>';
    $("resetList").onclick=()=>navigate("gallery");
    return;
  }
  if(!added){
    $("content").innerHTML=mode==="cards"&&!model?'<div class="cards"></div>':
      `<div class="scroll"><table><thead><tr><th>预览</th><th>车型及年款</th><th>${model?"关联数":"模拟 / 推荐"}</th><th>${model?"原始名称":"系列 / 版型"}</th><th>状态</th></tr></thead><tbody></tbody></table></div>`;
  }
  const target=$("content").querySelector(".cards,tbody");
  target.insertAdjacentHTML("beforeend",(added||rows).map(markup).join(""));
}
$("content").addEventListener("change",event=>{
  const id=event.target.dataset.pick;
  if(!id)return;
  if(event.target.checked)selected.add(id);else selected.delete(id);
  drawStats();
});
function activate(event){
  const jump=event.target.closest("[data-overview]");
  if(jump){
    if(event.type==="keydown")return;
    if(!window.fitOverview?.find(jump.dataset.overview))return;
    $("hideCases").click();
    window.fitOverview?.show(jump.dataset.overview);
    return;
  }
  const row=event.target.closest("[data-open]");
  if(!row||event.target.closest("input,.pick"))return;
  if(event.type==="keydown"){
    if(!["Enter"," "].includes(event.key))return;
    event.preventDefault();
  }
  if(selecting)row.querySelector("input").click();
  else open(row.dataset.open,row);
}
$("content").addEventListener("click",activate);
$("content").addEventListener("keydown",activate);
const more=new IntersectionObserver(entries=>{
  if(entries.some(entry=>entry.isIntersecting))loadMore();
},{rootMargin:"380px"});
function observeMore(){
  more.disconnect();
  $("pages").textContent="";
  if(rows.length<page.total)more.observe($("pages"));
}
async function loadMore(){
  if(loading||!page||rows.length>=page.total||q.view==="upload")return;
  loading=true;
  const {signal}=listing;
  $("pages").textContent="正在加载…";
  try{
    const next=await FitLinks.resolve({...q,offset:rows.length,limit:24},signal);
    if(signal.aborted)return;
    const seen=new Set(rows.map(item=>item.id));
    const added=next.items.filter(item=>!seen.has(item.id));
    page.total=added.length?next.total:rows.length;
    rows.push(...added);
    if(added.length)drawRows(added);
    observeMore();
  } catch(err) {
    if(signal.aborted)return;
    $("pages").innerHTML=button("retryMore","重新加载");
    $("retryMore").onclick=loadMore;
    error(err);
  } finally {if(!signal.aborted)loading=false}
}
const mapping=FitMapping.create({api,asset,label,title,thumb,health:()=>health,open,choose,announce,navigate,pattern,popup,error});
$("backMapping").onclick=()=>navigate("gallery");
async function render(keepPosition=false){
  listing?.abort();
  const {signal}=listing=new AbortController();
  more.disconnect();
  loading=false;
  const previous=keepPosition ? $("layout").scrollTop : 0;
  const oldCount=rows.length;
  $("message").textContent="";
  const desk=q.view==="gallery"&&!Object.keys(q).some(k=>!["view","fit_id"].includes(k)&&q[k]);
  $("mappingDesk").hidden=!desk;
  $("layout").hidden=desk;
  manager.querySelector(".fit-toolbar").hidden=desk;
  if(desk){
    page=null;rows=[];
    if(!q.fit_id&&$("drawer").open)leaveDetail();
    await mapping.load(signal);
    if(q.fit_id&&!signal.aborted&&!$("drawer").open)open(q.fit_id,null,true);
    return;
  }
  const uploading=q.view==="upload";
  if(!q.fit_id&&$("drawer").open){refreshPending=false;leaveDetail()}
  $("tabs").innerHTML=Object.entries(views).filter(([v])=>v!=="upload"&&(health.level||v!=="trash")).map(([v,t])=>`<button data-tab="${v}" aria-pressed="${v===q.view}">${t}</button>`).join("");
  $$("[data-tab]").forEach(b=>b.onclick=()=>navigate(b.dataset.tab));
  $("upload").hidden=!health.level||uploading;
  $("addCases").hidden=!health.level||uploading;
  $("caseSearch").hidden=$("startPicking").hidden=uploading;
  for(const id of ["catalog","catalogToggle","toggle","stats","pages","mode","selectMode","export"])$(id).hidden=uploading;
  $("body").classList.toggle("wide",uploading);
  if(uploading){
    if(!health.level){$("content").textContent="当前账号没有上传权限";return}
    page=null;return uploads()
  }
  if(!$("q"))setupFilters();
  if(document.activeElement!==$("q"))$("q").value=q.q||"";
  if(document.activeElement!==$("caseSearch"))$("caseSearch").value=q.q||"";
  $("mode").textContent=mode==="cards"?"管理表":"图库";
  $("group").value=q.group||"size";
  $("catalogToggle").textContent={size:"选尺码",vehicle:"选车型",pattern:"选版型"}[$("group").value]||"目录";
  const limit=Math.min(500,Math.max(ui.mobile.matches?12:36,keepPosition?oldCount:0,Number(q.offset||0)+1));
  const result=await FitLinks.resolve({...q,offset:0,limit},signal);
  if(signal.aborted)return;
  page=result;
  rows=page.items;
  $("filters").innerHTML=Object.entries(filterNames).map(([k,t])=>field(t,select("f_"+k,[...new Set([...(page.filters[k]||[]),q[k]].filter(Boolean))].map(v=>k==="size"?[v,SizeCodes.label(v,q.market)]:v),q[k],"全部"))).join("");
  for(const k of Object.keys(filterNames))$("f_"+k).onchange=event=>go({[k]:event.target.value,label:"",offset:0},true);
  $("showResults").textContent="查看结果 ("+page.total+")";
  const directory=[["",Object.values(page.directory).reduce((a,b)=>a+b,0)],...Object.entries(page.directory).sort()];
  $("labels").innerHTML=directory.map(([k,n])=>`<button data-label="${e(k)}" aria-pressed="${(q.label||"")===k}">${e(k&&$("group").value==="size"?SizeCodes.label(k,q.market):k||"全部")} <small>${n}</small></button>`).join("");
  $$("[data-label]").forEach(b=>b.onclick=()=>go({label:b.dataset.label,offset:0}));
  $("find").oninput();
  drawStats();
  drawRows();
  observeMore();
  $("layout").scrollTop=previous;
  if(q.fit_id)open(q.fit_id,rowFor(q.fit_id),true);
}
async function open(id,node,restoring=false){
  saveDraft();
  details?.abort();
  const {signal}=details=new AbortController();
  active=null;
  focus=node||document.activeElement;
  const drawer=$("drawer");
  if(!restoring){
    q.fit_id=id;
    if(inline)history.pushState({...history.state,fitDetail:true,inlineFit:true},"",location.href);
    else if(drawer.open)history.replaceState(history.state,"",managerURL(q));
    else history.pushState({fitDetail:true},"",managerURL(q));
  }
  $("sheet").innerHTML=head("读取案例…");
  if(!drawer.open)drawer.showModal();
  const f=await api("/"+encodeURIComponent(id),null,null,signal);
  if(window.FitMatch)await FitMatch.enrich(f);
  if(signal.aborted)return;
  active=f;
  const v=current(f),m=f.model,rec=v.recognition,d=drafts.get(id)||{};
  const editable=health.level&&!f.deleted;
  const canCorrect=health.level>=2&&!m.cloth_only&&!f.deleted;
  const hint=FitLinks.hailPattern(f);
  const patternId=f.pattern_id||health.patterns.find(p=>p.id===hint)?.id;
  const vehicleQuery=FitLinks.vehicleQuery(f);
  const vehicleTitle=title(f).replace(/\.\d{3}$/,"");
  $("sheet").innerHTML=`
    <header class="head bar"><button data-close aria-label="返回图库">${icon("left")}返回</button>
      <strong>${e(SizeCodes.label(f.size,f.market)||"套车详情")} · ${e(f.series)}</strong>
      <button id="caseTools" aria-label="更多操作">${icon("more",22)}</button>
    </header>
    <p class="error" role="alert"></p>
    <h2 class="case-title">${e(vehicleTitle)}</h2>
    <div class="case-line">${f.vehicle.vehicle_id?e(f.links[0]?.type||"已关联")+" · "+dimensions(f.vehicle)+" · 模拟 "+e(SizeCodes.label(f.size,f.market))+" · 库荐 "+e(SizeCodes.label(f.vehicle.auto_size,f.market)||"—"):f.suggestion?"模拟待核":"车型待确认"} · ${e(f.rating)} · 实车${e(f.road_status)}</div>
    ${f.suggestion?`<a class="fit-candidate" href="${e(f.suggestion.href)}">${e(f.suggestion.status+" · "+f.suggestion.query+(f.suggestion.detail?" · "+f.suggestion.detail:""))} ↗</a>`:""}
    <div class="stage gesture" id="stage" tabindex="0" aria-label="切换套车视角"></div>
    <div class="angles"><button id="leftView" aria-label="上个视角">${icon("left")}</button>
      <div id="viewStatus" role="status"></div><button id="rightView" aria-label="下个视角">${icon("right")}</button></div>
    <nav class="case-links">
      <a href="${e(f.suggestion?.href||"size-match.html?view=full&q="+encodeURIComponent(vehicleQuery))}">查车型 ${icon("go",14)}</a>
      ${patternId?`<a href="custom-analysis.html?pattern_id=${encodeURIComponent(patternId)}&amp;fit_id=${encodeURIComponent(f.id)}#patterns">版型一览 · ${e(patternId)}${f.pattern_id?"":" · 待核"} ${icon("go",14)}</a>`:""}
    </nav>
    ${FitLinks.resources(f.size,f.market||"US","fits")}
    ${f.note?`<p class="case-note">${e(f.note)}</p>`:""}
    <div id="caseFeedback" role="status"></div>
    ${editable?`<details id="editForm" class="case-section" ${d.rev?"open":""}><summary>资料与评价</summary>
      ${d.rev&&d.rev!==f.rev?'<p class="error">记录有更新，请先核对草稿。<button id="discard">读取最新资料</button></p>':""}
      <div class="bar">
      ${field("模拟尺码",input("sim",d.sim??f.size))}${field("尺码体系 / 版本",input("system",d.system??f.system))}
      ${field("系列",input("series",d.series??f.series))}${field("版型",patternSelect("pat",d.pat??f.pattern_id))}
      ${field("模拟评价",select("rating",ratings,d.rating??f.rating))}
      ${field("实车验证",select("road",["未验证","已验证","不适配"],d.road??f.road_status))}
      ${field("实车证据",input("proof",d.proof??f.road_evidence))}</div>
      ${field("备注",`<textarea id="note" rows="3">${e(d.note??f.note)}</textarea>`)}
      ${button("save","保存资料",true)}</details>`:`<p>${e(f.road_evidence)}</p>`}
    <details class="case-section" id="sourceSection"><summary>规格与来源</summary>
      <p>${f.vehicle.vehicle_id?e(label(f.vehicle))+" · "+dimensions(f.vehicle):"待确认"}</p>
      <p>原图车体　${e(v.meta.vehicle_object||"未提供")}　${e(m.dimensions?.map(FitLinks.cm).join(" × ")||"")} ${m.dimensions?"cm":""}</p>
      <p>来源　${e(v.meta.project||"未提供")} · ${e(m.id)}</p>
      <p>布料　${e(f.cloth)}　${e(v.meta.scene)} · 帧 ${e(v.meta.frame)} · 原始尺码 ${e(SizeCodes.label(v.size,f.market))}</p>
      <small>${e(v.warnings.join(" · "))}　模拟效果不代表实车验证。</small>
      <p>${f.links.map(l=>e(l.type)+" · "+e(label(l.snapshot))+" · "+e(l.basis)+" · "+e(l.since)).join("<br>")}</p>
      <details><summary>识别依据 · ${e(rec.state)} · ${e(rec.service)}</summary>
        <pre>${e(JSON.stringify({标准配置:f.vehicle,模拟快照:v.snapshot,原始信息:v.meta,识别:rec,复核:m.recognitions,修改时间:f.updated,模型:m.id,版次:f.edition},null,2))}</pre>
      </details>
    </details>
    <details class="case-section" id="versions"><summary>模拟版本 · ${f.version_count}</summary>
      ${f.versions.map((x,i)=>`<div class="bar"><b>V${i+1}</b> ${e(x.created)} · ${e(x.change)} ${x.complete?"":"缺图"} <button data-version="${i}">查看</button>${x.id===v.id?"当前展示":editable&&x.complete?`<button data-current="${x.id}">设为当前</button>`:""}</div>`).join("")}
    </details>
    <dialog class="fit-menu" id="caseMenu" aria-label="案例操作">
      <div class="bar view-buttons">${button("back","上一件")}${button("forward","下一件")}${button("full","全屏")}</div>
      <div class="bar view-buttons">${button("minus","缩小")}${button("fit","适宽")}${button("original","原尺寸")}${button("plus","放大")}</div>
      <div class="menu-list" id="links"></div>
      <div class="menu-list">
        <a href="size-ref.html?${e(qs({store:f.market,q:f.size}))}">尺码参考 ↗</a>
        <a href="${e(managerURL({model_id:m.id}))}">同模型案例 ↗</a>
        ${canCorrect?button("correct","修正规格"):""}
        ${editable?button("again","重新识别")+button("newVersion","上传新版"):""}
        ${health.level>=2?button("audit","操作日志")+button("trash",f.deleted?"恢复案例":"移入回收站"):""}
      </div>
    </dialog>`;
  mobile?.fitDetail(drawer,f,vehicleTitle,patternId);
  drawer.scrollTop=0;
  const menu=$("caseMenu");
  ui.attachMenu($("caseTools"),menu);
  menu.addEventListener("click",event=>{if(event.target.closest("button,a"))menu.close()});
  const stage=$("stage");
  if(window.CarSheet?.enabled()){
    stage.setAttribute("aria-label","查看大图，左右滑动切换视角");
    $("minus").closest(".view-buttons").hidden=true;
    $("full").textContent="查看大图";
  }
  let displayed=v, keys=[], index=0;
  function show(ver,a,direction=0){
    displayed=ver;
    keys=Object.keys(angles).filter(k=>ver.assets[k]);
    index=Math.max(0,keys.indexOf(a));
    const key=keys[index];
    scale=1;
    stage.classList.remove("zoomed");
    const img=new Image();
    img.alt=angles[key];
    img.draggable=false;
    const src=asset(ver.assets[key]);
    img.style.width="100%";
    const preview=ver.thumbs[key];
    stage.style.backgroundImage=preview?"url("+asset(preview)+")":"";
    img.onload=()=>{
      if(stage.firstChild!==img)return;
      stage.style.backgroundImage="";
      ui.reveal(img,direction);
    };
    img.onerror=()=>{if(stage.firstChild===img)stage.textContent="图片加载失败，请切换视角重试"};
    stage.replaceChildren(img);
    img.src=src;
    $("viewStatus").innerHTML=`<b>${angles[key]}</b>　${index+1} / ${keys.length}${f.versions.length>1?" · V"+(f.versions.indexOf(ver)+1):""}`;
    $("links").innerHTML=health.level?`<a href="${asset(ver.assets[key])}?download=1">下载当前视图</a>${ver.assets.SVG?`<a href="${asset(ver.assets.SVG)}">SVG 原稿</a>`:""}<a href="${base}/${id}/download?version=${ver.id}">整套 ZIP</a>`:"";
  }
  const moveView=step=>show(displayed,keys[(index+step+keys.length)%keys.length],step);
  $("leftView").onclick=()=>moveView(-1);
  $("rightView").onclick=()=>moveView(1);
  show(v,angle);
  ui.swipe(stage,moveView,()=>scale<=1);
  pan(stage,()=>scale>1);
  function zoom(factor){
    const img=stage.querySelector("img");
    if(!img)return;
    scale=Math.max(.4,Math.min(8,factor));
    stage.classList.toggle("zoomed",scale>1);
    img.style.width=scale*100+"%";
    stage.scrollTo((stage.scrollWidth-stage.clientWidth)/2,(stage.scrollHeight-stage.clientHeight)/2);
  }
  const picture=()=>window.CarSheet?.photos(stage,keys.map(key=>({
    label:vehicleTitle,note:angles[key],preview:displayed.thumbs[key]?asset(displayed.thumbs[key]):asset(displayed.assets[key]),
    full:asset(displayed.assets[key])
  })),index);
  stage.onclick=()=>{if(!(stage.suppressOpen>performance.now()))picture()};
  stage.ondblclick=()=>{if(!window.CarSheet?.enabled())zoom(scale===1?2:1)};
  stage.addEventListener("keydown",e=>{if(e.key==="Enter"&&picture())e.preventDefault()});
  $("fit").onclick=()=>zoom(1);
  $("original").onclick=()=>zoom((stage.querySelector("img")?.naturalWidth||stage.clientWidth)/stage.clientWidth);
  $("plus").onclick=()=>zoom(scale*1.4);
  $("minus").onclick=()=>zoom(scale/1.4);
  $("full").onclick=()=>{
    if(picture())return;
    if(stage.requestFullscreen && document.fullscreenEnabled)return stage.requestFullscreen();
    const exit=document.createElement("button");
    exit.id="exitImage";
    exit.textContent="返回";
    stage.classList.add("expanded-image");
    stage.after(exit);
    exit.onclick=()=>{stage.classList.remove("expanded-image");exit.remove()};
    exit.focus();
  };
  const pos=rows.findIndex(r=>r.id===id);
  for(const [k,i] of [["back",pos-1],["forward",pos+1]]){
    $(k).disabled=pos<0||(!rows[i]&&i>=page.total)||i<0;
    $(k).onclick=async()=>{
      if(!rows[i])await loadMore();
      if(!signal.aborted&&rows[i])open(rows[i].id,rowFor(rows[i].id));
    };
  }
  $$("[data-version]").forEach(b=>b.onclick=()=>{show(f.versions[b.dataset.version],angle);drawer.scrollTop=0});
  $$("[data-current]").forEach(b=>b.onclick=()=>edit({current:b.dataset.current}));
  async function edit(changes){
    if($("save"))$("save").disabled=true;
    try {
      await api("/"+id,{rev:f.rev,...changes},"PATCH");
      drafts.delete(id);
      announce();
      if(signal.aborted)return;
      active=null;
      refreshPending=true;
      await open(id,focus,true);
      if(active?.id===id)$("caseFeedback").textContent="已保存";
    } finally {
      if(!signal.aborted&&$("save"))$("save").disabled=false;
    }
  }
  if($("newVersion"))$("newVersion").onclick=()=>{
    saveDraft();
    go({view:"upload",fit_id:"",version_for:id});
  };
  if($("save")){
    $("editForm").oninput=()=>$("editForm").dataset.changed="1";
    if(d.rev)$("editForm").dataset.changed="1";
    if($("discard")){
      $("save").disabled=true;
      $("discard").onclick=()=>{drafts.delete(id);active=null;open(id,focus,true)};
    }
    $("save").onclick=()=>{
      const changes={size:$("sim").value,series:$("series").value,system:$("system").value,rating:$("rating").value,
        note:$("note").value,road_status:$("road").value,road_evidence:$("proof").value};
      if($("pat").value!==f.pattern_id)Object.assign(changes,pattern($("pat").value));
      return edit(changes);
    };
  }
  if($("correct"))$("correct").onclick=()=>choose([f]);
  if($("again"))$("again").onclick=async()=>{await api("/models/"+m.id+"/recognitions",{fit_id:id,rev:m.rev});refresh()};
  if($("trash"))$("trash").onclick=async()=>{
    if(!confirm(f.deleted?"恢复这条案例和原关联？":"移入回收站？"))return;
    await api("/"+id+(f.deleted?"/restore":""),{rev:f.rev},f.deleted?"POST":"DELETE");refreshPending=true;dismiss($("drawer"));announce();
  };
  if($("audit"))$("audit").onclick=async()=>popup("操作日志",(await api("/audit?id="+id)).items.map(r=>`<p>${e([r.time,r.actor,r.action,r.reason].join(" · "))}</p>`).join(""));
}
function pan(el,enabled=()=>true){
  el.onpointerdown=ev=>{if(ev.pointerType==="touch"||!enabled())return;ev.preventDefault();el.setPointerCapture(ev.pointerId)};
  el.onpointermove=ev=>{if(enabled()&&el.hasPointerCapture(ev.pointerId))el.scrollBy(-ev.movementX,-ev.movementY)};
}
async function compare(){
  const fits=await Promise.all([...selected].map(id=>api("/"+id)));
  popup("案例对比",`<div class="bar">${select("side",Object.entries(angles),angle)}${button("less","−")}${button("more","＋")}<small>各图独立取景，不能按图上比例推断实车尺寸。</small></div><div class="pair">${fits.map((f,i)=>`<div><b>${e(title(f))} · ${e(SizeCodes.label(f.size,f.market))} ${e(f.pattern_id)}</b> ${select("cv"+i,f.versions.map((v,j)=>[v.id,"V"+(j+1)]),f.current)}<div class="stage"></div></div>`).join("")}</div>`);
  let ratio=1;
  function draw(){
    $$(".stage",$("panel")).forEach((el,i)=>{
      const v=fits[i].versions.find(x=>x.id===$("cv"+i).value),key=v.assets[$("side").value];
      el.innerHTML=key?`<img style="width:${ratio*100}%" src="${asset(key)}" alt="">`:"缺少该视角";pan(el);
    });
  }
  $$("select",$("panel")).forEach(el=>el.onchange=draw);
  $("less").onclick=()=>{ratio=Math.max(.4,ratio/1.3);draw()};$("more").onclick=()=>{ratio=Math.min(6,ratio*1.3);draw()};draw();
}
function refresh(){
  announce();
  if(expanded())render(true);
  else if(active)open(active.id,focus,true);
}

function choose(fits,item,callback){
  const f=fits[0],v=item||current(f),meta=v.meta,rec=v.recognition;
  let filters={market:f?.market||"US"},selectedVehicle,controller,offset=0,timeout,pickRevision=0;
  const key=item?.id||fits.map(f=>f.id).join(",");
  const draft=drafts.get("spec"+key)||{};
  popup(item?"确认上传规格":fits.length>1?"批量校正 · "+fits.length:"车型规格复核",`
    <div class="pair box"><img class="preview" src="${asset(v.assets.VEHICLE_SIDE||v.assets.LEFT||Object.values(v.thumbs)[0])}" alt="侧视">
    <div><h2>${e(meta.vehicle_object||"未命名车体")}</h2>${e(v.warnings.join(" · "))}<p>模型尺寸　${e(meta.vehicle_dimensions_mm?.map(FitLinks.cm).join(" × ")||"未提供")} ${meta.vehicle_dimensions_mm?"cm":""}</p>
    <small>${e(rec.service)} · ${e(rec.state)} · 候选 ${rec.total??0}　未启用外部 AI</small></div></div>
    <div class="bar">${input("hint",draft.hint??f?.suggestion?.query??rec.query,"车型及年份线索")}${button("resetSpec","清空条件")}</div>
    <div id="facets" class="bar"></div><div id="candidates"></div><div id="chosen"></div>
    <div class="bar">${field("关联依据",input("basis",draft.basis||"","如车体原始规格单"))}${field("关联类型",select("relation",["精确模拟","同代参考","相似参考"]))}
    ${!item&&fits.length===1?field("影响范围",select("scope",[["fit","仅修正本条"],["model","更新该模型全部关联"]],q.view==="models"?"model":"fit")):""}</div>
    <div class="bar">${item?"":`<label><input type="checkbox" id="extend"> 增加配置，保留已有</label><label id="replaceLabel"><input type="checkbox" id="replace"> 明确覆盖单条例外</label>`}
    ${button("impact",item?"确认此选择":"预览变更",true)}
    ${!item&&fits.length===1?button("undo","预览撤销")+button("unlink","解除关联并待核"):""}</div>
    <section id="changes"></section>`);
  function invalidate(){ $("changes").replaceChildren();drafts.set("spec"+key,{hint:$("hint").value,basis:$("basis").value}) }
  $("panel").oninput=invalidate;
  const scope=()=>$("scope")?.value||"fit";
  function updateScope(){if($("replaceLabel"))$("replaceLabel").hidden=scope()!=="model"}
  updateScope();
  if($("scope"))$("scope").onchange=updateScope;
  async function search(){
    pickRevision++;controller?.abort();const {signal}=controller=new AbortController();
    selectedVehicle=null;$("chosen").replaceChildren();invalidate();
    $("candidates").textContent="正在查找标准配置…";
    const r=await api(spec+"/resolve?"+qs({...filters,q:$("hint").value,limit:15,offset}),null,null,signal);
    if(signal.aborted||!$("facets"))return;
    $("facets").innerHTML=Object.entries(fields).filter(([k])=>r.facets[k]||filters[k]).map(([k,t])=>field(t,select("v_"+k,Object.entries(r.facets[k]||{}).map(([a,n])=>[a,a+" · "+n]),filters[k],"全部"))).join("");
    $$("select",$("facets")).forEach(s=>s.onchange=()=>{
      const k=s.id.slice(2),keys=Object.keys(fields);
      for(const name of keys.slice(keys.indexOf(k)))delete filters[name];
      if(s.value)filters[k]=s.value;
      offset=0;search();
    });
    const candidateRow=(x,i)=>`<tr><td><button data-candidate="${i}">选用</button></td><td>${e(label(x))}</td><td>${e(x.generation)} · ${e(x.trim)}</td><td>${dimensions(x)}</td><td>${e(SizeCodes.label(x.auto_size,x.market))} / ${e(SizeCodes.label(x.stores.TM?.shipping,"TM")||"—")}</td></tr>`;
    $("candidates").innerHTML=`<div class="bar">${r.total} 个单年配置　${e(r.source_version)} ${button("sprev","上一页")}${button("snext","下一页")}</div>`+(r.items.length?`<div class="scroll"><table><thead><tr><th>选择</th><th>年份 · 车型 · CAB / BED</th><th>代际 / TRIM</th><th>长 × 宽 × 高</th><th>推荐 / TM 发货</th></tr></thead><tbody>
      ${r.items.map(candidateRow).join("")}</tbody></table></div>`:"没有匹配配置，可清空条件或保留待核。");
    if(ui.mobile.matches){
      $("sprev").remove();
      $("snext").remove();
      const table=$("candidates").querySelector("tbody");
      if(table && r.items.length<r.total){
        const last=document.createElement("div");
        last.className="more-specs";
        $("candidates").append(last);
        const observer=new IntersectionObserver(async entries=>{
          if(!entries.some(entry=>entry.isIntersecting)||signal.aborted)return;
          observer.disconnect();
          const from=r.items.length;
          const query=qs({...filters,q:$("hint").value,limit:15,offset:from});
          const next=await api(spec+"/resolve?"+query,null,null,signal);
          if(signal.aborted||!table.isConnected)return;
          if(next.source_version!==r.source_version)return search();
          r.items.push(...next.items);
          table.insertAdjacentHTML("beforeend",next.items.map((item,i)=>candidateRow(item,from+i)).join(""));
          if(next.items.length && r.items.length<next.total)observer.observe(last);
        },{root:$("pop"),rootMargin:"150px"});
        observer.observe(last);
        signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
      }
    }else{
      $("sprev").disabled=!offset;
      $("snext").disabled=offset+15>=r.total;
      $("sprev").onclick=()=>{offset-=15;search()};
      $("snext").onclick=()=>{offset+=15;search()};
    }
    $("candidates").onclick=async event=>{
      const b=event.target.closest("[data-candidate]");
      if(!b)return;
      invalidate();selectedVehicle=null;const revision=++pickRevision,x=r.items[b.dataset.candidate];
      const full=await api(spec+"/"+x.vehicle_id,null,null,signal);
      if(signal.aborted||revision!==pickRevision||!$("chosen"))return;
      selectedVehicle=full;
      const delta=rec.candidates.find(i=>i.vehicle_id===x.vehicle_id)?.delta_mm;
      $("chosen").innerHTML=`<div class="box"><strong>${e(label(full))} · 推荐 ${e(SizeCodes.label(full.auto_size,full.market))}</strong><p>${e(full.dimension_id)} · ${full.vehicle_id}</p>
      <small>${dimensions(full)} · 模型差值 mm ${e(Object.keys(delta||{}).length?JSON.stringify(delta):"未知")}</small><details><summary>完整规格与规则</summary><pre>${e(JSON.stringify(full,null,2))}</pre></details></div>`;
      if(ui.mobile.matches)$("chosen").scrollIntoView({block:"center"});
    };
  }
  $("hint").oninput=()=>{controller?.abort();selectedVehicle=null;$("chosen").replaceChildren();$("candidates").replaceChildren();clearTimeout(timeout);filters={market:filters.market};offset=0;timeout=setTimeout(search,260)};
  $("resetSpec").onclick=()=>{filters={};$("hint").value="";offset=0;search()};
  $("pop").addEventListener("close",()=>{clearTimeout(timeout);controller?.abort();$("panel").oninput=null},{once:true});
  async function preview(action){
    const reason=$("basis").value.trim();
    if(!reason)throw Error("请填写修正依据");
    if(action==="link"&&!selectedVehicle)throw Error("请从候选表选用标准配置");
    const link=selectedVehicle?{vehicle_id:selectedVehicle.vehicle_id,type:$("relation").value,basis:reason}:null;
    const source_version=selectedVehicle?.source_version||health.source_version;
    if(item){callback({links:[link],source_version},selectedVehicle);$("pop").close();return}
    const requests=[];
    if(action==="link"&&fits.length>1){
      const mismatches=fits.filter(r=>r.model.cloth_only||r.market!==selectedVehicle.market||
        (r.vehicle.vehicle_id&&(r.vehicle.make!==selectedVehicle.make||r.vehicle.model!==selectedVehicle.model))||
        (!r.vehicle.vehicle_id&&!current(r).recognition.candidates.some(c=>c.vehicle_id===selectedVehicle.vehicle_id)));
      if(mismatches.length)throw Error("有 "+mismatches.length+" 条与目标市场或候选不符，请逐条复核。未保存本批。");
    }
    for(const r of fits){
      const model=scope()==="model";
      const prior=model?r.model.links:r.links;
      const body={fit_id:r.id,scope:scope(),source_version,reason,rev:model?r.model.rev:r.rev,replace:model&&$("replace").checked,undo:action==="undo",
        links:action==="link"?[...($("extend").checked?prior:[]),link]:[]};
      const impact=await api("/models/"+r.model_id+"/impact",body);
      requests.push({mid:r.model_id,body:{...body,token:impact.token},impact});
    }
    const describe=arr=>arr.map(x=>label(x)+" / "+SizeCodes.label(x.auto_size,x.market)).join("、")||"未关联";
    $("changes").innerHTML=`<div class="box"><h2>影响 ${requests.reduce((n,r)=>n+r.impact.count,0)} 条</h2>${requests.map(({impact,body})=>`${impact.rows.map(x=>`<p>${e([x.id,x.series,x.pattern,SizeCodes.label(x.size,x.market)].join(" · "))}<br>${e(describe(x.old))} → ${e(describe(x.new))}</p>`).join("")}${impact.exceptions.length?e((body.replace?"覆盖":"保留")+"单条例外 "+impact.exceptions.join("、")):""}`).join("")}${button("apply","确认保存",true)}</div>`;
    const requestKey=crypto.randomUUID();
    $("apply").onclick=async event=>{
      event.target.disabled=true;
      try{
        await api("/corrections",{changes:requests.map(({mid,body})=>({mid,body})),reason},null,null,requestKey);
        drafts.delete("spec"+key);$("pop").close();selected.clear();refresh();
      }finally{event.target.disabled=false}
    };
    $("changes").scrollIntoView({block:"nearest"});
  }
  $("impact").onclick=()=>preview("link");
  if($("undo"))$("undo").onclick=()=>preview("undo");
  if($("unlink"))$("unlink").onclick=()=>preview("unlink");
  search();
}
let files=[],paused=false,jobId,queueTimer,concurrency=2;
async function uploads(){
  if(!health.level)throw Error("当前账号无上传权限");
  versionTarget=q.version_for?await api("/"+encodeURIComponent(q.version_for)):null;
  $("content").innerHTML=(versionTarget?'<section class="box"><h2>增加模拟版本</h2>'+e(title(versionTarget)+" · "+versionTarget.cloth+" · "+versionTarget.size+" · "+versionTarget.series)+'<p>仅接受同一车体与版型组合的单件，布料名忽略末尾 Blender 数字编号，默认保留当前展示版。</p><a href="?fit_id='+versionTarget.id+'#fits">返回原案例</a></section>':"")+`<div class="drop" id="drop"><h2>导入 Blender 六视图</h2><p>拖入 SVG 或 ZIP，也可选择 303 导出父目录。每批最多 350 MB，原稿仅保存在站内。</p>
    <div class="bar"><input id="folder" type="file" webkitdirectory multiple hidden><input id="singles" type="file" accept=".svg,.zip" multiple hidden>
    ${button("folderBtn","选择目录",true)}${button("filesBtn","SVG / ZIP")}${button("pause","暂停")}${button("cancel","取消")}${select("parallel",[[1,"串行"],[2,"并发 2"],[3,"并发 3"]],concurrency)}</div>
    <div id="progress" role="status">刷新后选择同一批文件可断点续传。</div></div>
    <div class="bar">${input("allSize","","统一模拟尺码")}${input("allSeries","","统一系列")}${patternSelect("allPattern","")}${button("common","应用到待导入项")}${button("submitAll","保存整批",true)}${button("report","下载逐项报告")}</div>
    <div id="jobs"></div>`;
  $("folderBtn").onclick=()=>$("folder").click();$("filesBtn").onclick=()=>$("singles").click();
  $("folder").onchange=$("singles").onchange=ev=>send([...ev.target.files]);
  $("drop").ondragover=ev=>ev.preventDefault();
  $("drop").ondrop=ev=>{ev.preventDefault();send([...ev.dataTransfer.files])};
  $("parallel").onchange=ev=>concurrency=+ev.target.value;
  $("pause").onclick=async()=>{paused=!paused;$("pause").textContent=paused?"继续":"暂停";if(jobId)await api("/jobs/"+jobId,{action:paused?"pause":"resume"});if(!paused&&files.length)send(files)};
  $("cancel").onclick=async()=>{paused=true;if(jobId)await api("/jobs/"+jobId,{action:"cancel"});jobId=null;files=[];showJobs()};
  await showJobs();
}
async function parallel(list,fn){
  const queue=[...list];
  await Promise.all(Array.from({length:concurrency},async()=>{while(queue.length)await fn(queue.shift())}));
}
async function send(list){
  paused=false;files=list.filter(f=>f.size&&(/\.zip$/i.test(f.name)||/^metadata\.json$|^progress\.json$|\.png$|\.svg$/i.test(f.name)));
  if(!files.length)throw Error("没有可识别的文件");
  $("progress").textContent="正在校验文件…";
  const hashes=new Map();
  await parallel(files,async f=>hashes.set(f,[...new Uint8Array(await crypto.subtle.digest("SHA-256",await f.arrayBuffer()))].map(b=>b.toString(16).padStart(2,"0")).join("")));
  const manifest=files.map((f,i)=>({name:f.webkitRelativePath||(files.length>1&&/\.svg$/i.test(f.name)?String(i+1)+"/"+f.name:f.name),size:f.size,sha:hashes.get(f)}));
  const jobs=(await api("/jobs")).items;
  let j=jobs.find(x=>["已暂停","上传中"].includes(x.state)&&JSON.stringify(x.files)===JSON.stringify(manifest));
  if(!j)j=await api("/imports",{files:manifest});
  if(j.state==="已暂停")await api("/jobs/"+j.id,{action:"resume"});
  jobId=j.id;
  if(versionTarget)sessionStorage.setItem("version-upload-"+jobId,versionTarget.id);
  const pack=new Blob(files);
  for(let off=j.offset;off<pack.size&&!paused;){
    const part=pack.slice(off,off+2*1024*1024);
    const r=await api("/imports/"+j.id+"?offset="+off,part,"PUT");
    off=r.offset;
    if($("progress"))$("progress").textContent="已上传 "+(off/pack.size*100).toFixed(1)+"% · "+files.length+" 个文件";
  }
  if(!paused){files=[];showJobs()}
}
const staged=new Map();
async function showJobs(){
  clearTimeout(queueTimer);
  const jobs=(await api("/jobs")).items;
  if(!$("jobs"))return;
  const clothBase=name=>name?.replace(/\.[0-9]{3,}$/,"");
  const isVersion=(j,r)=>versionTarget&&sessionStorage.getItem("version-upload-"+j.id)===versionTarget.id&&j.items.length===1&&clothBase(r.meta?.cloth_object)===clothBase(versionTarget.cloth)&&versionTarget.model.aliases.includes(r.meta.vehicle_object);
  $("jobs").innerHTML=jobs.map(j=>`<section class="box"><div class="bar"><strong>${e(j.created)} · ${e(j.state)}</strong> ${Math.floor(j.offset/j.total*100)}% · ${j.items.length} 件 · 已存 ${j.items.filter(r=>r.fit_id).length} · 复用 ${j.items.filter(r=>r.reused).length} · 失败 ${j.items.filter(r=>r.error).length}
    ${e(j.error)} ${j.state==="失败"?`<button data-retry="${j.id}">重试</button>`:""}</div>
    <div class="cards">${j.items.map(r=>{
      if(r.error)return `<div class="error">${e(r.name)} · ${e(r.error)}</div>`;
      if(r.fit_id)return `<a href="?fit_id=${r.fit_id}#fits">${e(r.meta.cloth_object)} · 查看已保存案例 ↗</a>`;
      if(j.state!=="待确认")return "";
      const target=isVersion(j,r)?versionTarget:null;
      const d=staged.get(r.id)||{size:r.size,series:r.series,pat:target?.pattern_id||r.meta.pattern_id,mode:target?"review":"skip"};
      staged.set(r.id,d);
      return `<article data-item="${r.id}"><img src="${thumb(r,"LEFT")}" alt=""><div><b>${e(r.meta.vehicle_object||"车体待核")}</b><p>${e(r.meta.cloth_object)} · ${e(r.meta.scene)} · 帧 ${e(r.meta.frame)}</p>
        <small>${e(r.recognition.state)} · ${r.recognition.total||0} 个候选 · ${e(r.warnings.join(" · "))}</small>
        <div class="bar">${field("模拟尺码",input("s"+r.id,d.size))}${field("系列",input("p"+r.id,d.series))}</div>
        <div class="bar">${patternSelect("t"+r.id,d.pat)}${select("m"+r.id,[["skip","重复时跳过"],["review","增加版待审核"],["current","增加并设为展示版"]],d.mode)}</div>
        ${target?"同组合 · 新版":versionTarget?"与目标组合不符，返回普通上传后另存":r.duplicate?"发现重复图样":""}<p id="c${r.id}">${e(d.label||"未确认")}</p>
        <div class="bar">${!versionTarget&&health.level>=2&&!r.meta.cloth_only?`<button data-choose="${r.id}">选择规格</button>`:""}<button data-submit="${r.id}">保存</button></div><small id="msg${r.id}"></small></div></article>`;
    }).join("")}</div></section>`).join("");
  const pending=jobs.filter(j=>j.state==="待确认").flatMap(j=>j.items.filter(i=>!i.fit_id&&!i.error).map(i=>[j,i]));
  for(const [j,r] of pending){
    const id=r.id,d=staged.get(id);
    for(const [prefix,k] of [["s","size"],["p","series"],["t","pat"],["m","mode"]])$(prefix+id).oninput=ev=>d[k]=ev.target.value;
    const chooseBtn=document.querySelector('[data-choose="'+id+'"]');
    if(chooseBtn)chooseBtn.onclick=()=>choose([],r,(data,v)=>{Object.assign(d,data,{label:label(v)});$("c"+id).textContent=d.label});
    document.querySelector('[data-submit="'+id+'"]').onclick=()=>submit(j,r);
  }
  async function submit(j,r){
    const d=staged.get(r.id),msg=$("msg"+r.id);
    try{
      if(versionTarget&&!isVersion(j,r))throw Error("请仅选择对应案例的单件导出目录或图集");
      if(versionTarget&&(versionTarget.size!==d.size||versionTarget.series!==d.series||versionTarget.pattern_id!==(d.pat||"")))throw Error("模拟尺码、系列和版型必须与原组合一致");
      const dupe=versionTarget||(r.duplicate?await api("/"+r.duplicate):null);
      const result=await api("",{job:j.id,item:r.id,...d,...pattern(d.pat||""),rev:dupe?.rev,fit_id:versionTarget?.id});
      msg.innerHTML=`<a href="?fit_id=${result.id}#fits">${result.reused?"已复用":"已保存"} ↗</a>`;
      announce();
    }catch(err){msg.textContent=err.message}
  }
  $("submitAll").onclick=async ev=>{
    if(!jobs.some(j=>j.state==="待确认")||!confirm("保存当前最新批次？未选规格的案例将保留待核。"))return;
    ev.target.disabled=true;
    try{await parallel(pending.filter(([j])=>j===pending[0][0]),([j,i])=>submit(j,i))}finally{ev.target.disabled=false}
  };
  $("common").onclick=()=>{for(const [j,r] of pending){
    if(j!==pending[0][0])continue;
    for(const [id,prefix] of [["allSize","s"],["allSeries","p"],["allPattern","t"]]){
      if($(id).value){const el=$(prefix+r.id);el.value=$(id).value;el.dispatchEvent(new Event("input"))}
    }
  }};
  $("report").onclick=async()=>download("批次报告.json",JSON.stringify((await api("/jobs")).items,null,2));
  $$("[data-retry]").forEach(b=>b.onclick=async()=>{await api("/jobs/"+b.dataset.retry,{action:"resume"});showJobs()});
  if(jobs.some(j=>["排队中","识别中"].includes(j.state)))queueTimer=setTimeout(showJobs,1000);
}
async function loadPermissions(){
  if(!healthRequest)healthRequest=api("/health").catch(err=>{healthRequest=null;throw err});
  health=await healthRequest;
}
function showManager(value){
  manager.hidden=!value;
  trigger.setAttribute("aria-expanded",String(value));
  trigger.setAttribute("aria-pressed",String(value));
  if(!value){clearTimeout(delay);listing?.abort();more.disconnect()}
}
async function init(){
  showManager(expanded());
  if(!expanded())return;
  await loadPermissions();
  if(expanded())await render();
}
trigger.onclick=()=>{
  if(expanded())return navigate("gallery");
  history.pushState({gallery:true},"",managerURL({view:"gallery"}));
  q=read();showManager(true);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  init();
};
document.addEventListener("click",event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||!event.target.closest('a[href="#fits"]'))return;
  event.preventDefault();
  if(!expanded())trigger.click();
  trigger.scrollIntoView({block:"center"});
});
$("hideCases").onclick=()=>{
  history.pushState({},"",location.pathname+"#patterns");
  showManager(false);trigger.focus({preventScroll:true});
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};
window.addEventListener("hashchange",()=>{
  if(expanded()&&manager.hidden){q=read();init()}
  else if(!expanded())showManager(false);
});
window.FitManager={async detail(id,node){
  try{await loadPermissions()}catch(err){$("fitState").textContent="套车权限读取失败，请重试";return}
  inline=!expanded();
  if(inline)q={view:"gallery"};
  await open(id,node);
}};
function refreshIfIdle(){
  if(manager.hidden||!health.patterns||q.view==="upload"||$("pop").open)return;
  if($("drawer").open||$("pop").open){refreshPending=true;return}
  render(true);
}
window.addEventListener("focus",refreshIfIdle);
window.addEventListener("fit-index-updated",()=>{
  if(page&&expanded()&&q.view!=="upload"&&!active)drawRows();
});
if(channel)channel.onmessage=refreshIfIdle;
init();
})();
