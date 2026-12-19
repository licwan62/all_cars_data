
"use strict";
window.FitMapping={};
async function drawingRegistry(){
  const records=JSON.parse(document.getElementById("pattern-board-data").textContent);
  const index=new Map(records.map(r=>[r.id,r]));
  let response;
  try{response=await FitLinks.api("/drawings",null,null,AbortSignal.timeout(6000))}
  catch{return {active:records,all:records,offline:true}}
  for(const d of response?.items||[]){
    const id=d.code,old=index.get(id),project=old?.project||d.project;
    const vehicle=old?.vehicle||(project==="hail"?"防冰雹通用":project==="general"?"通用版型":d.label);
    const f=old?.fitment||{id,project,vehicle,make:"通用",model:vehicle,version:id.replace(/^(HAIL|GEN|PAT)-/,""),pattern_code:id,
      year_ranges:[],year_status:project==="custom"?"待确认":"通用版型",pending:["未作实车适配核验"],fitment_status:"暂定"};
    const r={...old,id,project,vehicle,web:d,fitment:{...f}};
    if(d.edited){
      r.actual_label=d.label;
      Object.assign(r.fitment,{source_label:d.label,side_panel_length:d.length,side_panel_height:d.height,dimension_status:"手工维护",dimension_unit:"厘米",dimension_basis:"管理页录入"});
    }
    if(d.uploaded){
      const root=FitLinks.base+"/drawing-files/"+d.edition;
      Object.assign(r,{pdf:root+"/pdf",thumbnail:root+"/png",actual_page:"1",pdf_file:id+".pdf",source_pdf:"站内上传"});
      Object.assign(r.fitment,{pdf_sha256:d.edition,pdf_file:r.pdf_file,source_pdf:r.source_pdf});
    }
    index.set(id,r);
  }
  const all=[...index.values()];
  return {all,active:all.filter(r=>!r.web?.deleted)};
}
FitMapping.ready=drawingRegistry();
FitMapping.create=function({api,health,title,thumb,open,choose,announce,navigate,popup}){
  const $=id=>document.getElementById(id),{esc:e,qs,label}=FitLinks,host=$("mappingDesk");
  let catalog,drawings=[],fits=[],drawing,fit,did,fid,request,timer,serial=0;
  const key=d=>d?.fitment.pdf_sha256;
  const match=(d,f)=>!!d&&!!f&&!d.web?.deleted&&f.pattern_id===d.id&&f.edition===key(d);
  const paired=f=>drawings.find(d=>match(d,f));
  const associated=d=>fits.filter(f=>match(d,f));
  const linked=f=>f.links?.length&&f.vehicle?.vehicle_id;
  const direct=d=>d?.web?.direct||[];
  const src=d=>d.thumbnail.startsWith("#")?"data:image/webp;base64,"+$(d.thumbnail.slice(1)).textContent:d.thumbnail;
  const caption=d=>d.actual_label||d.vehicle;
  const sizes=d=>{
    const info=FitMatch.pattern(d.id);
    return info?SizeCodes.patternSizes(info):[d.fitment.version].filter(Boolean);
  };
  const drawingText=d=>[caption(d),...sizes(d).map(size=>SizeCodes.code(size))].filter(Boolean).join(" · ");
  const edit=()=>health().level>=1&&!catalog.offline;
  const review=()=>health().level>=2&&!catalog.offline;
  const search=(value,words)=>value.trim().toLowerCase().split(/\s+/).every(s=>words.join(" ").toLowerCase().includes(s));
  const empty=t=>`<p class="mp-empty">${e(t)}</p>`;
  const btn=(id,text,primary=false)=>`<button type="button" id="${id}" class="${primary?"primary":""}">${e(text)}</button>`;
  const on=(id,fn)=>{if($(id))$(id).onclick=fn};
  async function load(signal){
    const n=++serial;
    catalog=await FitMapping.ready;
    drawings=catalog.active;
    const list=[];
    do{
      const page=await api("/resolve",{offset:list.length,limit:500},null,signal).catch(err=>{
        if(!signal?.aborted)throw err;
      });
      if(!page)return;
      list.push(...page.items);
      if(!page.items.length||list.length>=page.total)break;
    }while(!signal?.aborted);
    if(signal?.aborted||serial!==n)return;
    fits=list;
    const first=!$("mpEditor");
    if(first){
      setup();
      did=sessionStorage.getItem("fit-drawing-focus");
      sessionStorage.removeItem("fit-drawing-focus");
      if(catalog.all.some(d=>d.id===did&&d.web?.deleted))$("mpDrawingMode").value="deleted";
    }
    const restore=host.contains(document.activeElement)?document.activeElement.id:"";
    paint();
    if(restore)$(restore)?.focus({preventScroll:true});
    if(first){
      for(const panel of host.querySelectorAll(".mp-list")){
        const selected=panel.querySelector("[aria-pressed=true]");
        if(selected)panel.scrollTop=selected.offsetTop;
      }
    }
  }
  function setup(){
    host.innerHTML=`<div class="mp-top"><strong>关联管理</strong><span id="mpSummary"></span>${btn("mpGallery","套车图库")}${btn("mpVehicles","数据库车型")}</div>
    <div class="mp-grid">
      <section class="mp-col"><div class="mp-head"><b id="mpLeftCount">版型图</b>${edit()?btn("mpNew","新增图纸",true):""}</div>
      <input id="mpSearch" type="search" aria-label="搜索版型图" placeholder="版型编号、尺码代码或名称">
      <select aria-label="版型关联状态" id="mpDrawingMode"><option value="">全部版型</option><option value="none">未关联套图</option><option value="noCar">未关联车型</option><option value="linked">已关联套图</option><option value="deleted">已回收版型</option></select>
      <div id="mpDrawings" class="mp-list"></div></section>
      <section id="mpEditor" class="mp-col"></section>
      <section class="mp-col"><div class="mp-head"><b id="mpRightCount">套车效果</b>${health().level?btn("mpUpload","上传套图",true):""}</div>
      <input id="mapFitSearch" type="search" aria-label="搜索套车效果" placeholder="车型、模拟尺码、代码或版型">
      <select aria-label="套图关联状态" id="mpFitMode"><option value="">全部套图</option><option value="current">所选版型的套图</option><option value="none">未关联有效版型</option><option value="noCar">未关联数据库车型</option><option value="stale">版次待核</option><option value="pending">待核案例</option></select>
      <div id="mpFits" class="mp-list"></div></section>
    </div>`;
    on("mpGallery",()=>navigate("cards"));
    on("mpUpload",()=>navigate("upload"));
    on("mpNew",()=>editDrawing());
    on("mpVehicles",()=>vehicles("none"));
    for(const id of ["mpSearch","mpDrawingMode","mapFitSearch","mpFitMode"])$(id).oninput=()=>{
      if(id==="mpDrawingMode"||id==="mpSearch")did=null;
      else fid=null;
      paint();
    };
    for(const [id,attr] of [["mpDrawings","drawing"],["mpFits","fit"]])$(id).onclick=ev=>{
      const row=ev.target.closest("button");
      if(!row)return;
      if(attr==="drawing"){did=row.dataset.drawing;if($("mpFitMode").value==="current")fid=null}
      else fid=row.dataset.fit;
      paint();$(id).querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    };
  }
  function paint(){
    const dm=$("mpDrawingMode").value,fm=$("mpFitMode").value;
    const stats=new Map(drawings.map(d=>[d.id,associated(d)]));
    const noCar=d=>!direct(d).length&&!stats.get(d.id)?.some(linked);
    const missing=drawings.filter(d=>!stats.get(d.id).length).length;
    $("mpSummary").textContent=`${missing} 款缺套图　${fits.filter(f=>!paired(f)).length} 组缺有效版型　${fits.filter(f=>!linked(f)).length} 组缺车型`+(catalog.offline?" · 图纸服务暂不可用":"");
    const left=catalog.all.filter(d=>{
      if(!!d.web?.deleted!==(dm==="deleted"))return false;
      const term=$("mpSearch").value;
      if(SizeCodes.isCode(term)&&!sizes(d).includes(SizeCodes.raw(term)))return false;
      const n=stats.get(d.id)?.length||0;
      return (dm==="none"?!n:dm==="linked"?n:dm==="noCar"?noCar(d):true)&&search(term,[d.id,d.vehicle,drawingText(d),...sizes(d),d.fitment.side_panel_length,d.fitment.side_panel_height]);
    });
    drawing=left.find(d=>d.id===did)||left.find(d=>match(d,fits[0]))||left[0];
    did=drawing?.id;
    const right=fits.filter(f=>{
      const allowed=fm==="current"?match(drawing,f):fm==="none"?!paired(f):fm==="noCar"?!linked(f):fm==="pending"?f.pending:fm==="stale"?f.pattern_id&&!paired(f):true;
      const term=$("mapFitSearch").value;
      if(SizeCodes.isCode(term))return allowed&&SizeCodes.code(f.size,f.market)===term.trim().toUpperCase();
      return allowed&&search(term,[f.model_name,title(f),SizeCodes.label(f.size,f.market),f.pattern_id,f.cloth,f.id]);
    });
    fit=right.find(f=>f.id===fid)||right.find(f=>match(drawing,f))||right[0];
    fid=fit?.id;
    $("mpLeftCount").textContent=`版型图 ${left.length}`;
    $("mpRightCount").textContent=`套车效果 ${right.length}`;
    $("mpDrawings").innerHTML=left.map(d=>{
      const n=stats.get(d.id)?.length||0;
      return `<button data-drawing="${e(d.id)}" aria-pressed="${d===drawing}"><img loading="lazy" src="${e(src(d))}" alt=""><span><b>${e(d.id)}</b><small>${e(drawingText(d))}</small><em class="${n?"":"gap"}">${d.web?.deleted?"已回收":(n?n+" 组套图":"缺套图")+(noCar(d)?" · 缺车型":"")}</em></span></button>`;
    }).join("")||empty("没有符合条件的版型");
    $("mpFits").innerHTML=right.map(f=>`<button data-fit="${e(f.id)}" aria-pressed="${f===fit}"><img loading="lazy" src="${e(thumb(f,"LEFT"))}" alt=""><span><b>${e(title(f))}</b><small>${e(SizeCodes.label(f.size,f.market))} · ${e(f.id.slice(0,6))}</small><em class="${paired(f)&&linked(f)?"":"gap"}">${paired(f)?e(f.pattern_id):f.pattern_id?"版次待核":"缺版型"} · ${linked(f)?f.links.length+" 个配置":"缺车型"}</em></span></button>`).join("")||empty("没有符合条件的套图");
    editor();
  }
  
  function editor(){
    const d=drawing,f=fit,valid=d&&!d.web?.deleted,ok=match(d,f),old=f?.pattern_id;
    const carRows=(links,manual)=>links.map((l,i)=>`<div class="mp-link"><span>${e(label(l.snapshot)||l.vehicle_id)}<small>${e(l.type||"版型直接关联")} · ${e(l.basis)}</small></span>${manual&&review()?`<button data-unlink="${i}">解除</button>`:""}</div>`).join("");
    $("mpEditor").innerHTML=`<div class="mp-head"><b>关联编辑</b><span>${ok?"已关联":f&&valid?"当前选择未关联":"等待选择"}</span></div>
    <div class="mp-scroll">
    <section><strong>版型图</strong>${d?`<h3>${e(d.id)} · ${e(drawingText(d))}</h3><small>${e(d.fitment.side_panel_length)} × ${e(d.fitment.side_panel_height)} cm　版次 ${e(key(d)?.slice(0,8))}</small>
      <div class="mp-actions">${btn("mpPreview","查看图纸")}${valid?btn("mpOnly","关联套图 "+associated(d).length):""}${valid&&edit()?btn("mpEdit","编辑图纸"):""}${review()?btn("mpDelete",valid?"回收":"恢复"):""}</div>`:empty("请从版型列表选择图纸")}</section>
    <section><strong>套车效果</strong>${f?`<h3>${e(title(f))}</h3><small>${e(f.model_name)} · ${e(SizeCodes.label(f.size,f.market))} · ${e(f.id.slice(0,6))}</small>
      ${FitLinks.resources(f.size,f.market||"US","fits")}
      <div class="mp-state">已存版型　${e(old||"未关联")}${old&&!paired(f)?" · 版次待核":""}</div>
      <div class="mp-actions">${edit()&&valid&&!ok?btn("mpBind",old?"改关联到 "+d.id:"关联所选版型",true):""}${edit()&&old?btn("mpDetach","解除版型"):""}${btn("mpOpen","案例详情")}${paired(f)?btn("mpLocate","定位版型"):""}</div>`:empty("请从套车列表选择案例")}</section>
    <section><strong>数据库车型</strong>
      ${f?`<h4>套图关联 · ${f.links.length} 个配置</h4>${carRows(f.links,false)||empty("套图尚未关联标准车型")}${review()?btn("mpCorrect","编辑套图车型"):""}`:""}
      ${valid?`<h4>版型直接关联 · ${direct(d).length}</h4>${carRows(direct(d),true)||empty("未单独指定车型")}<h4>通过套图关联</h4>${associated(d).map(x=>`<button class="mp-jump" data-jump="${x.id}">${e(title(x))} · ${x.id.slice(0,6)} · ${x.links.length} 个配置</button>`).join("")||empty("暂无关联套图")}`:""}
      <div class="mp-actions">${btn("mpBrowse","查找数据库车型",true)}</div></section></div>`;
    on("mpOnly",()=>{$("mpFitMode").value="current";$("mapFitSearch").value="";fid=null;paint()});
    on("mpLocate",()=>locate(old));
    on("mpEdit",()=>editDrawing(d));
    on("mpPreview",()=>popup(d.id,`<img style="width:100%;max-height:70vh;object-fit:contain" src="${e(src(d))}" alt="${e(caption(d))}">`));
    on("mpDelete",()=>{if(confirm((valid?"回收 ":"恢复 ")+d.id+"？"))return change(d,{action:valid?"delete":"restore"})});
    on("mpOpen",ev=>open(f.id,ev.currentTarget));
    on("mpBind",()=>bind(d,f));on("mpDetach",()=>bind(null,f));
    on("mpCorrect",async()=>choose([await api("/"+f.id)]));
    on("mpBrowse",()=>vehicles(""));
    for(const b of host.querySelectorAll("[data-unlink]"))b.onclick=()=>{
      if(confirm("解除这条版型与车型的直接关联？"))return change(d,{action:"unlink",vehicle_id:direct(d)[Number(b.dataset.unlink)].vehicle_id});
    };
    for(const b of host.querySelectorAll("[data-jump]"))b.onclick=()=>selectFit(b.dataset.jump);
  }
  function locate(id){
    did=id;$("mpSearch").value="";$("mpDrawingMode").value="";paint();
    $("mpDrawings").querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest"});
  }
  function selectFit(id){
    fid=id;$("mapFitSearch").value="";$("mpFitMode").value="";paint();
    $("mpFits").querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest"});
  }
  async function bind(d,f){
    if(!confirm(`${title(f)}\n${f.pattern_id||"未关联"} → ${d?.id||"未关联"}\n仅修改此套图的版型关系，保留原始尺码。`))return;
    await api("/"+f.id,{rev:f.rev,pattern_id:d?.id||"",edition:key(d)||"",reason:"关联管理 · 版型核对"},"PATCH");
    announce();await load();
  }
  async function change(d,body){
    await api("/drawings",{code:d?.id,rev:d?.web?.rev??(d?0:-1),edition:key(d)||"",...body});
    sessionStorage.setItem("fit-drawing-focus",body.code||d.id);
    announce();location.reload();
  }
  function editDrawing(d){
    popup(d?"编辑图纸":"新增图纸",`<form id="mpForm" class="mp-form">
      <label>版型编号<input name="code" required pattern="[A-Z0-9][A-Z0-9_\\-]{1,63}" placeholder="如 HAIL-3XL" value="${e(d?.id)}" ${d?"readonly":""}></label>
      ${d?"":'<label>分类<select name="project"><option value="hail">防冰雹通用</option><option value="general">通用</option><option value="custom">定制</option></select></label>'}
      <label>图纸名称<input name="label" required maxlength="100" value="${e(d?caption(d):"")}"></label>
      <label>侧片长（cm）<input type="number" min=".001" step=".001" name="length" required value="${e(d?.fitment.side_panel_length)}"></label>
      <label>侧片高（cm）<input type="number" min=".001" step=".001" name="height" required value="${e(d?.fitment.side_panel_height)}"></label>
      ${!d||review()?`<label>单页 PDF · 最大 2 MiB${d?"，留空保留当前图纸":""}<input type="file" accept="application/pdf" id="mpFile" ${d?"":"required"}></label>`:""}
      <button class="primary">保存图纸</button></form>`);
    $("mpForm").onsubmit=async ev=>{
      ev.preventDefault();
      const data=Object.fromEntries(new FormData(ev.target));
      const file=$("mpFile")?.files[0];
      if(file){
        if(file.size>2097152||!file.size)throw Error("PDF 文件为空或超过 2 MiB");
        if(d&&!confirm(`更换图纸后，${associated(d).length} 组套图须重新核对版次，${direct(d).length} 条直接关联将从新图移除。继续？`))return;
        data.pdf=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file);
        });
      }
      await change(d,{...data,action:"save"});
    };
  }
  function vehicles(mode){
    const d=drawing?.web?.deleted?null:drawing,f=fit;
    popup("数据库车型",`<div class="mp-form">
      <input id="mpQuery" type="search" placeholder="品牌、车型、年款或版本" aria-label="搜索数据库车型">
      <div class="mp-actions"><select id="mpMarket" aria-label="市场"><option>US</option><option>EU</option><option>RU</option></select>
      <select id="mpStatus" aria-label="车型关联状态"><option value="">全部配置</option><option value="none">均未关联</option><option value="noFit">未关联套图</option><option value="noDrawing">未关联版型</option><option value="linked">已有关联</option></select></div>
      ${review()?`<input id="mpBasis" placeholder="新增关联时填写依据" maxlength="300" aria-label="关联依据"><select id="mpRelation" aria-label="套图关联类型"><option>同代参考</option><option>相似参考</option><option>精确模拟</option></select>`:""}
      <div id="mpResults"></div></div>`);
    $("mpStatus").value=mode;
    async function fetchPage(offset=0){
      request?.abort();request=new AbortController();
      const signal=request.signal;
      const res=await api("/mapping-configs?"+qs({market:$("mpMarket").value,mapping:$("mpStatus").value,q:$("mpQuery").value,offset,limit:15}),null,null,signal).catch(err=>{
        if(!signal.aborted)throw err;
      });
      if(signal.aborted||!$("mpResults"))return;
      $("mpResults").innerHTML=`<div class="mp-actions">共 ${res.total} 个单年配置　${res.total?offset+1:0}–${offset+res.items.length}
      ${offset?btn("mpPrev","上一页"):""}${offset+15<res.total?btn("mpNext","下一页"):""}</div>`+
      res.items.map((v,i)=>`<section class="mp-car"><b>${e(label(v))}</b><small>${e(FitLinks.dimensions(v))} · ${e(SizeCodes.label(v.auto_size,v.market))} · ${e(v.dimension_id)}</small>
        <div class="mp-actions">${v.drawings.map(k=>`<button data-code="${e(k)}">${e(k)}</button>`).join("")||"未关联版型"}　${v.fits.map(k=>`<button data-case="${e(k)}">套图 ${e(k.slice(0,6))}</button>`).join("")||"未关联套图"}</div>
        ${review()?`<div class="mp-actions">${d&&!direct(d).some(l=>l.vehicle_id===v.vehicle_id)?`<button data-pat="${i}">直接关联 ${e(d.id)}</button>`:""}${f&&!v.fits.includes(f.id)?`<button data-car="${i}">追加到套图 ${e(f.id.slice(0,6))}</button>`:""}</div>`:""}</section>`).join("");
      on("mpPrev",()=>fetchPage(offset-15));on("mpNext",()=>fetchPage(offset+15));
      for(const b of $("mpResults").querySelectorAll("[data-code],[data-case]"))b.onclick=()=>{
        $("pop").close();b.dataset.code?locate(b.dataset.code):selectFit(b.dataset.case);
      };
      for(const b of $("mpResults").querySelectorAll("[data-pat],[data-car]"))b.onclick=async()=>{
        const v=res.items[b.dataset.pat??b.dataset.car],reason=$("mpBasis").value.trim();
        if(!reason)throw Error("请填写关联依据");
        const link={vehicle_id:v.vehicle_id,basis:reason,type:$("mpRelation").value};
        if(b.dataset.pat!=null){
          if(confirm(`将 ${label(v)} 直接关联到 ${d.id}？`))await change(d,{action:"link",reason,source_version:res.source_version,vehicle_id:v.vehicle_id});
          return;
        }
        const body={fit_id:f.id,scope:"fit",reason,source_version:res.source_version,rev:f.rev,links:[...f.links.map(({vehicle_id,type,basis})=>({vehicle_id,type,basis})),link]};
        const impact=await api("/models/"+f.model_id+"/impact",body);
        if(!confirm(`${title(f)} · ${f.id.slice(0,6)}\n保留 ${f.links.length} 个配置，新增 ${label(v)}（${link.type}）？`))return;
        await api("/models/"+f.model_id+"/links",{...body,token:impact.token});
        $("pop").close();announce();await load();
      };
    }
    for(const id of ["mpQuery","mpStatus","mpMarket"])$(id).oninput=()=>{
      clearTimeout(timer);request?.abort();$("mpResults").replaceChildren();timer=setTimeout(()=>fetchPage(),220);
    };
    $("pop").addEventListener("close",()=>{clearTimeout(timer);request?.abort()},{once:true});
    return fetchPage();
  }

  return {load};
};


