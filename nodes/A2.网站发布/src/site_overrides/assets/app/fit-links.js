(() => {
  const base="/api/v1/cover-fits", spec="/api/v1/vehicle-configs/specs";
  const esc=v=>String(v??"").replace(/[&<>"']/g,s=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[s]));
  const qs=q=>new URLSearchParams(Object.entries(q).filter(([,v])=>v!==""&&v!=null)).toString();
  const url=q=>"custom-analysis.html?"+qs(q)+"#fits";
  const asset=key=>base+"/assets/"+encodeURIComponent(key);
  const label=v=>[v?.year,v?.make,v?.model,v?.version,v?.body_type,v?.cab_oem,v?.bed_label,v?.bed_type].filter(Boolean).join(" · ");
  const cm=value=>value==null||value===""||!Number.isFinite(Number(value))?"—":String(Number(value)/10);
  const dimensions=v=>[v.length_mm,v.width_mm,v.height_mm].map(cm).join(" × ")+" cm";
  function standardTitle(item){
    const v=item.vehicle;
    if(!v?.model)return "";
    const link=item.links?.find(l=>l.vehicle_id===v.vehicle_id)||item.links?.[0];
    const reference=link&&link.type!=="精确模拟";
    const years=item.note?.match(/模拟年款：(待核|\d{4}(?:–\d{4})?)；/)?.[1];
    const year=reference?(years==="待核"?"年款待核":years||"参考") : v.year;
    const name=[year,v.make,v.model,!reference?v.version:""].filter(Boolean).join(" ");
    return [name,v.cab_oem,v.bed_label&&(reference?"参考斗长 ":"")+v.bed_label+" ft",v.bed_type].filter(Boolean).join(" · ");
  }
  async function api(path="",data,method,signal,key){
    const raw=data instanceof Blob;
    const response=await fetch(path.startsWith("/")&&path.startsWith("/api/")?path:base+path,{
      signal,method:method||(data?"POST":"GET"),credentials:"same-origin",redirect:"error",
      headers:{"X-Fit-Request":"1",...(data?{"Idempotency-Key":key||crypto.randomUUID(),...(!raw?{"Content-Type":"application/json"}:{})}:{})},
      body:raw?data:data?JSON.stringify(data):undefined});
    const body=await response.json().catch(()=>null);
    if(!response.ok||!body)throw new Error(body?.error||([401,403].includes(response.status)?"无权查看套车资料":"套车资料暂不可用"));
    return body;
  }
  const normalize = text => String(text || "").toUpperCase().replace(/[\s_-]+/g, "");
  function hailPattern(item) {
    if (item.pattern_id || item.edition || item.series !== "HAIL") return "";
    const cloth = /^([a-z0-9-]+)_HAIL(?:ai)?(?:-|_|$)/i.exec(item.cloth);
    if (!cloth || !item.size) return "";
    const code = cloth[1].toUpperCase();
    const catalog=window.FitMatch;
    if(catalog && catalog.size(code) && catalog.size(code)===catalog.size(item.size)){
      const p=window.FitCatalog.patterns.find(p=>p.id.startsWith("HAIL-") && p.size===catalog.size(code));
      if(p)return p.id;
    }
    if (normalize(code) !== normalize(item.size) && !(code === "4L-0" && item.size === "4L")) return "";
    return "HAIL-" + code.replace(/^PK-/, "PK");
  }

  function vehicleQuery(f) {
    if (f.suggestion)return f.suggestion.query;
    if (f.vehicle?.vehicle_id) return [f.vehicle.year,f.vehicle.make,f.vehicle.model].filter(Boolean).join(" ");
    return (window.FitMatch?.primaryYearName(f.model_name) || f.model_name || "").replace(/\.\d{3}$/,"").replace(/\b(?:19|20)\d\d[-–]((?:19|20)\d\d)/,"$1")
      .replace(/[_\s]+/g," ")
      .replace(/(F-250\/F-350).*/i,"$1").replace(/\b(Chevy|Chevolet)\b/i,"Chevrolet").replace(/\bOdessey\b/i,"Odyssey");
  }

  // Match the raw Blender title as a lead only. A linked configuration takes precedence.
  function vehicleHint(item, vehicle) {
    if (!vehicle?.make || !vehicle.model || vehicle.market !== item.market || item.links?.length) return false;
    const name = (window.FitMatch?.primaryYearName(item.model_name)||item.model_name).replaceAll("_"," ").replace(/\.\d{3}$/, "").toUpperCase()
      .replace(/\b(CHEVY|CHEVOLET)\b/g,"CHEVROLET").replace(/\bODESSEY\b/g,"ODYSSEY");
    const year = name.match(/\b((?:19|20)\d\d)(?:\s*[-–]\s*((?:19|20)\d\d))?/);
    if (year && (vehicle.year < Number(year[1]) || vehicle.year > Number(year[2] || year[1]))) return false;
    const words = value => value.toUpperCase().replace(/[-_]/g,"").replace(/[^A-Z0-9]+/g," ").trim();
    const make = words(vehicle.make);
    const model = vehicle.make==="Mercedes-Benz" ? vehicle.model.replace(/-Class$/i,"") : vehicle.model;
    const models = model.replace(/ Super Duty$/i, "").split("/").map(words);
    const title = " " + words(name) + " ";
    const start = title.indexOf(" " + make + " ");
    if (!make || start < 0) return false;
    const afterMake = title.slice(start + make.length + 2);
    if(make==="BMW" && /^\d SERIES$/.test(models[0]))models.push(models[0].replace(" ",""));
    const afterPair = afterMake.replace(/^F250 F350 /,"F350 ");
    return models.some(m => m && (afterMake.startsWith(m+" ") || afterPair.startsWith(m+" ")));
  }
  async function allItems(query, signal) {
    const items = [];
    let result;
    do {
      result = await api("/resolve", {...query, limit:500, offset:items.length}, null, signal);
      items.push(...result.items);
    } while (result.items.length && items.length < result.total);
    return items;
  }

  async function resolve(query, signal, vehicle) {
    if(window.SizeCodes?.isCode(query.size))query={...query,size:SizeCodes.raw(query.size,query.market)||query.size};
    if(query.q && window.SizeCodes?.isCode(query.q)){
      query={...query,size:SizeCodes.raw(query.q,query.market)||query.q,q:""};
    }
    if(query.q && window.FitMatch && (!query.market || query.market==="US")){
      const code=FitMatch.size(query.q);
      if(code)query={...query,q:code};
    }
    const {pattern_id, edition, vehicle_id, related, label:directoryLabel, offset=0, limit=36, ...filters} = query;
    const byPattern = query.group === "pattern" && !vehicle_id && !pattern_id && query.view !== "models";
    if ((!byPattern && (!related || (!vehicle_id && !pattern_id?.startsWith("HAIL-")))) || query.view === "trash") {
      return api("/resolve", query, null, signal);
    }
    const reference = vehicle_id ? vehicle || await api(spec+"/"+encodeURIComponent(vehicle_id),null,null,signal) : null;
    const exactQuery = {...filters, pattern_id, edition, vehicle_id};
    const candidateQuery = {...filters, view:"pending"};
    if (!reference) candidateQuery.series = "HAIL";
    else candidateQuery.market = reference.market;
    const skipHints = byPattern || (reference ? filters.market && filters.market !== reference.market :
      filters.series && filters.series !== "HAIL");
    const [exact, leads] = await Promise.all([
      allItems(exactQuery,signal),
      skipHints ? [] : allItems(candidateQuery,signal)
    ]);
    const seen = new Set(exact.map(item=>item.id));
    const items = exact.slice();
    for (const item of leads) {
      if (seen.has(item.id)) continue;
      if (reference ? !vehicleHint(item, reference) : hailPattern(item) !== pattern_id) continue;
      items.push({...item, hint: reference ? "同车系 · 配置待核" : "版型待核"});
      seen.add(item.id);
    }
    const directory = Object.create(null);
    const values = Object.fromEntries(["market","series","category","make","year","rating","size"].map(k=>[k,new Set()]));
    const visible = items.filter(item=>{
      for (const [key, set] of Object.entries(values)) if(item[key]) set.add(item[key]);
      const suggested = hailPattern(item);
      if (filters.group === "pattern" && suggested) item.hint = "版型待核";
      const key = (filters.group === "vehicle" ? [item.make,item.model].filter(Boolean).join(" ") || item.model_name :
        filters.group === "pattern" ? item.pattern_id || suggested : item.size) || "待核";
      directory[key] = (directory[key] || 0) + 1;
      return !directoryLabel || directoryLabel === key;
    });
    const stats = {
      fits:visible.length, pending:visible.filter(i=>i.pending).length, leads:visible.filter(i=>i.hint).length,
      rated:visible.filter(i=>i.rating!=="待评估").length,
      vehicles:new Set(visible.flatMap(i=>i.links.filter(l=>l.type==="精确模拟" && (!vehicle_id || l.vehicle_id===vehicle_id)).map(l=>l.vehicle_id))).size
    };
    return {items:visible.slice(Number(offset),Number(offset) + Number(limit)),total:visible.length,directory,stats,
      filters:Object.fromEntries(Object.entries(values).map(([key,set])=>[key,[...set].sort()]))};
  }
  const slots=new Map();
  function mount(host,query,source){
    if(!host||location.protocol==="file:"||window.offlineMatch||!location.pathname.startsWith("/car/"))return;
    let block=host.querySelector(":scope > .fit-links");
    if(!block){block=document.createElement("section");block.className="fit-links";host.append(block)}
    for(const [node,slot] of slots) if(!node.isConnected){slot.controller.abort();slots.delete(node)}
    slots.get(block)?.controller.abort();
    const controller=new AbortController(),signal=controller.signal;
    const run=()=>mount(host,query,source);
    slots.set(block,{run,controller});
    block.style.cssText="flex-basis:100%;grid-column:1/-1;line-height:1.6;clear:both;overflow-wrap:anywhere";
    block.fitContext=null;
    block.textContent="正在查询套车效果…";
    block.fitReady=(async()=>{
      const q={...query};
      let v;
      if(source){
        const result=await api(spec+"/resolve?"+qs({market:source.market,dimension_id:source.dimension_id,year:source.year}),null,null,signal);
        if(result.total!==1){block.textContent="配置尚未唯一确认";return}
        v=result.items[0];
        q.vehicle_id=v.vehicle_id;
        delete q.store;
      }
      if (v || q.pattern_id?.startsWith("HAIL-")) q.related = 1;
      const {stats,items} = await resolve({...q,limit:12},signal,v);
      if(signal.aborted||!block.isConnected)return;
      if(window.FitMatch && (v||q.pattern_id))await Promise.all(items.slice(0,12).map(FitMatch.enrich));
      if(signal.aborted||!block.isConnected)return;
      const drawings=window.FitMatch?.patternsFor(v)||[];
      if(v?.dimension_id){
        for(const f of items){
          if(f.hint && f.suggestion?.dimension===v.dimension_id)f.hint="配置建议 · 待核";
        }
        items.sort((a,b)=>Number(b.hint==="配置建议 · 待核")-Number(a.hint==="配置建议 · 待核"));
      }
      block.fitContext={q,items,stats,vehicle:v,drawings};
      const summary = [];
      if (stats.leads) summary.push(stats.leads + (v ? " 条车型线索待核" : " 条版型待核"));
      if (stats.vehicles) summary.push(stats.vehicles+" 个精确配置");
      if (stats.rated) summary.push("已评 "+stats.rated);
      const card = i => {
        const size = query.store==="TM" ? v?.stores.TM?.matched : v?.auto_size;
        const relation = i.hint || (v ? i.relation==="精确模拟" ? i.size===size ? "匹配尺码":"其他模拟尺码" : "已确认参考" : "");
        const line = [SizeCodes.label(i.size,i.market),i.series,relation || i.rating,i.shelf && "发货 "+SizeCodes.label(i.shelf[0]["发货尺码"],"TM")].filter(Boolean).join(" · ");
        return '<a class="fit-teaser" href="'+esc(url({...q,fit_id:i.id}))+'"><img loading="lazy" alt="" src="'+asset(i.thumbs.LEFT||Object.values(i.thumbs)[0])+'"><span>'+
          esc(standardTitle(i)||i.model_name||"待核")+'<small>'+esc(line)+'</small></span></a>';
      };
      block.innerHTML='<a class="fit-total" href="'+esc(url(q))+'">套车效果 · '+stats.fits+' ↗</a> <small>'+summary.join(" · ")+'</small>'+
        (v?'<div><small>当前推荐 '+esc(v.auto_size||"—")+(query.store==="TM"?" · TM 匹配 "+esc(v.stores.TM?.matched||"—")+" / 发货 "+esc(v.stores.TM?.shipping||"—"):"")+'</small></div>':"")+
        items.slice(0,3).map(card).join("");
      // A missing fit is not an action. Keep the resolved context for business
      // navigation and any independent drawing recommendations.
      if(!stats.fits&&block.closest(".vehicle-detail-drawer"))block.replaceChildren();
      if(drawings.length){
        const list=document.createElement("div");
        list.className="fit-drawings";
        list.append("图纸建议");
        for(const p of drawings){
          const a=document.createElement("a");
          a.href="custom-analysis.html?"+qs({pattern_id:p.id});
          a.textContent=p.code?(p.id.startsWith("HAIL-")?"防冰雹 ":"通用 ")+p.code+(p.size&&SizeCodes.code(p.size)?" · "+SizeCodes.code(p.size):""):p.id+" "+p.model;
          list.append(a);
        }
        block.prepend(list);
      }
    })().catch(err=>{
      if(!signal.aborted){block.innerHTML=esc(err.message)+' <button type="button">重试</button>';block.querySelector("button").onclick=run}
    });
  }
  function refresh(){
    for(const [node,{run,controller}] of [...slots]){
      if(!node.isConnected){controller.abort();slots.delete(node)}
      else if(node.getClientRects().length)run();
    }
  }
  window.addEventListener("focus",refresh);
  window.addEventListener("pageshow",e=>{if(e.persisted)refresh()});
  const channel=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("cover-fits"):null;
  if(channel)channel.onmessage=refresh;
  function resources(value,scope="US",omit=""){
    const size=String(value||"").trim();
    if(!size||["—","-","未匹配","未记录","未上架","无可用尺码","暂无","尺码待核"].includes(size)||window.offlineMatch)return "";
    const market=scope==="TM"?"US":scope;
    const base="custom-analysis.html?";
    const links=[
      ["patterns","版型图",{size,market}],
      ["fits","套车效果",scope==="TM"?{market,store:scope,shipping:size}:{market,size}],
      ["changes","更改日志",{size,market}]
    ];
    return '<span class="size-resources">'+links.filter(([key])=>key!==omit).map(([key,title,params])=>
      '<a target="_top" href="'+esc(base+qs(params)+"#"+key)+'" aria-label="'+esc(size+" · "+title)+'">'+title+'</a>').join("")+'</span>';
  }
  window.FitLinks={resources,api,asset,label,standardTitle,cm,dimensions,esc,qs,mount,base,spec,channel,resolve,hailPattern,vehicleQuery};
})();

document.addEventListener("DOMContentLoaded",()=>{
  const {mount}=FitLinks;
  const panel=document.getElementById("pattern-parameters");
  if(panel){
    const patterns=JSON.parse(document.getElementById("pattern-board-data").textContent);
    const update=()=>{
      if(document.getElementById("pattern-workbench")?.hidden)return;
      const id=document.querySelector('#pattern-directory-list [aria-pressed=true]')?.dataset.id;
      const row=patterns.find(x=>x.id===id);
      const info=window.FitMatch?.pattern(id);
      const url=window.FitMatch?.patternLink(info);
      if(url&&!panel.querySelector(".pattern-candidate")){
        const link=document.createElement("a");
        link.className="pattern-candidate";
        link.href=url;
        link.textContent=(info.size?(info.basis==="相近"?"相近尺码 · 待核 ":"匹配尺码 ")+SizeCodes.label(info.size):"匹配车系 "+info.make+" "+info.model)+"　查车型 ↗";
        panel.prepend(link);
      }
      if(row&&!panel.querySelector(".fit-links"))mount(panel,{pattern_id:id,edition:row.fitment.pdf_sha256});
    };
    new MutationObserver(update).observe(panel,{childList:true});
    update();
  }
  if(location.pathname.endsWith("size-ref.html")){
    const watch=()=>{
      for(const card of document.querySelectorAll(".ref-shipment:not([data-checked])")){
        card.dataset.checked="1";
        const button=document.createElement("button");button.type="button";
        button.textContent="预览发货尺码案例";button.className="ref-card-action";card.append(button);
        button.onclick=()=>{
          const store=new URLSearchParams(location.search).get("store")||"TM";
          mount(card,{market:"US",store,shipping:card.querySelector("h3").textContent.trim()});
          button.hidden=true;
        };
      }
    };
    new MutationObserver(watch).observe(document.getElementById("app"),{childList:true,subtree:true});watch();
  }
});
