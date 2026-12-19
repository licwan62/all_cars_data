/* The current PDF hash is part of a drawing's identity. Suggestions never write links. */
window.PatternOverview = function({records,catalog,codeList,element,get,onRefresh,showRecord}){
  const angles={LEFT:"左视",FRONT:"前视",RIGHT:"右视",REAR:"后视",LEFT_FRONT_HIGH:"左前高",RIGHT_REAR_LOW:"右后低"};
  const panel=get("overviewFit"),dialog=get("fitLightbox"),sizeFilter=get("sizePivot"),fitFilter=get("fitPivot");
  const drawings=new Map(records.map(r=>[r.id,r]));
  window.fitOverview={
    find:id=>records.find(r=>cases(r).some(f=>f.id===id)),
    show(id){
      const record=this.find(id);
      if(record){currentCase=id;showRecord(record,true)}
    }
  };
  const sizes=r=>codeList(catalog.get(r.id));
  const cases=r=>groups.get(r?.id)||[];
  const title=f=>FitLinks.standardTitle(f)||FitMatch.primaryYearName(f.model_name).replace(/\.\d{3}$/,"")||"车型待核";
  const pending=f=>!!(f.hint||f.pending);
  const status=f=>f.hint?"版型待核":(f.links?.[0]?.type||"已关联版次")+(f.pending?" · 待核":"");
  const bySize=new Map();
  for(const r of records)for(const size of sizes(r)){
    if(!bySize.has(size))bySize.set(size,[]);
    bySize.get(size).push(r);
  }
  for(const size of [...bySize.keys()].sort((a,b)=>a.localeCompare(b,"en",{numeric:true}))){
    sizeFilter.add(new Option(SizeCodes.label(size),size));
  }
  const button=(text,click,cls="")=>{
    const b=element("button",text,cls);
    b.type="button";b.onclick=click;
    return b;
  };
  const link=(text,href)=>{
    const a=element("a",text);
    a.href=href;
    return a;
  };
  let groups=new Map(),phase="loading",request,currentCase=new URLSearchParams(location.search).get("fit_id");
  let currentAngle="LEFT_FRONT_HIGH",angleTicket=0;
  const nameText=f=>[title(f),f.model_name,SizeCodes.label(f.size,f.market),f.cloth,f.series,...(f.aliases||[])].join(" ");
  const extraText=r=>[sizes(r).map(size=>SizeCodes.label(size)).join(" "),...cases(r).map(nameText)].join(" ");
  function matches(r){
    if(sizeFilter.value&&!sizes(r).includes(sizeFilter.value))return false;
    const rows=cases(r);
    switch(fitFilter.value){
      case "has":return !!rows.length;
      case "none":return phase==="ready"&&!rows.length;
      case "pending":return rows.some(pending);
      default:return true;
    }
  }
  function reset(){
    sizeFilter.value=fitFilter.value="";
  }
  function group(rows){
    const result=new Map();
    for(const f of rows){
      const exact=drawings.get(f.pattern_id);
      const hint=!f.pattern_id&&!f.edition&&f.pending&&FitLinks.hailPattern(f);
      const record=exact||drawings.get(hint);
      if(!record || (exact&&(!f.edition||f.edition!==record.fitment.pdf_sha256)))continue;
      if(!result.has(record.id))result.set(record.id,[]);
      result.get(record.id).push(exact?f:{...f,hint:"版型待核"});
    }
    for(const items of result.values())items.sort((a,b)=>Number(!!a.hint)-Number(!!b.hint)||title(a).localeCompare(title(b)));
    return result;
  }
  async function reload(){
    request?.abort();
    const controller=request=new AbortController();
    const signal=controller.signal;
    try{
      const all=new Map();
      let offset=0,total;
      do{
        const page=await FitLinks.api("/resolve",{limit:500,offset},null,signal);
        total=page.total;
        for(const row of page.items)all.set(row.id,row);
        offset+=page.items.length;
        if(!page.items.length&&offset<total)throw Error("套车列表发生变化，请重试");
      }while(offset<total);
      if(all.size!==total)throw Error("套车列表发生变化，请重试");
      if(signal.aborted)return;
      const next=group(all.values());
      if(phase==="ready"&&JSON.stringify([...next])===JSON.stringify([...groups]))return;
      groups=next;
      phase="ready";
      const count=[...groups.values()].reduce((n,items)=>n+items.length,0);
      get("fitState").textContent=count<total?(total-count)+" 条套车记录未对应当前图纸版次，可在套车图库核对":"";
      const source=new URLSearchParams(location.search);
      if(source.has("fit_id")&&source.has("pattern_id")&&!cases(drawings.get(source.get("pattern_id"))).some(f=>f.id===source.get("fit_id"))){
        get("fitState").textContent="所选案例未对应当前图纸版次，下方仅显示当前版次及待核线索。";
      }
      get("retryCases").hidden=true;
    }catch(error){
      if(signal.aborted)return;
      groups=new Map();
      phase="error";
      get("fitState").textContent="套车数据读取失败，图纸和尺码仍可查看。";
      get("retryCases").hidden=false;
      fitFilter.value="";
    }

    window.dispatchEvent(new Event("fit-index-updated"));
    fitFilter.disabled=phase!=="ready";
    onRefresh();
  }
  get("retryCases").onclick=reload;
  fitFilter.disabled=true;
  window.addEventListener("focus",reload);
  window.addEventListener("pageshow",e=>{if(e.persisted)reload()});
  window.FitLinks?.channel?.addEventListener("message",reload);
  const firstCase=(r,query)=>{
    const items=cases(r);
    const norm=s=>s.toLowerCase().replace(/[-_\s]/g,"");
    return items.find(f=>f.id===currentCase&&(!query||norm(nameText(f)).includes(query)))||
      items.find(f=>query&&norm(nameText(f)).includes(query))||items.find(f=>f.id===currentCase)||items[0];
  };
  function preview(record,query){
    const f=firstCase(record,query);
    if(!f)return;
    const key=f.thumbs.LEFT_FRONT_HIGH||f.thumbs.LEFT;
    if(!key)return;
    const img=new Image();
    img.src=FitLinks.asset(key);img.alt=title(f);img.loading="lazy";
    return img;
  }
  function decorate(button,r){
    const items=cases(r);
    if(items.length){
      const badge=element("span","套车 "+items.length+(button.classList.contains("pattern-card")&&items.some(pending)?" · 待核":""),"fit-count");
      badge.title=items.filter(pending).length+" 条待核";
      button.append(badge);
    }
  }
  function related(record){
    const others=[...new Set(sizes(record).flatMap(size=>bySize.get(size)))].filter(r=>r!==record&&cases(r).length);
    if(!others.length)return;
    const row=element("div","","related-fits");
    row.append(element("small","参考尺码相同的其他版型"));
    for(const r of others)row.append(button(r.id+" · "+cases(r).length+" 组",()=>showRecord(r)));
    return row;
  }
  async function version(item,signal){
    const f=await FitLinks.api("/"+encodeURIComponent(item.id),null,null,signal);
    const v=f.versions.find(v=>v.id===item.current);
    if(f.deleted||!v||f.current!==item.current||f.rev!==item.rev||f.model_rev!==item.model_rev||
        f.pattern_id!==item.pattern_id||f.edition!==item.edition)throw Error("套车资料已更新，请刷新后重试");
    return v;
  }
  function lightbox(trigger,views,start){
    if(window.CarSheet?.enabled())return CarSheet.photos(trigger,views,start);
    const nav=dialog.querySelector("nav"),img=dialog.querySelector("img");
    function show(i){
      const view=views[i];
      dialog.querySelector("strong").textContent=view.note+" · "+view.label;
      img.src=view.preview;img.alt=view.label;
      [...nav.children].forEach((b,n)=>b.setAttribute("aria-pressed",String(n===i)));
    }
    nav.replaceChildren(...views.map((v,i)=>button(v.label,()=>show(i))));
    show(start);
    dialog.querySelector("button").onclick=()=>dialog.close();
    dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
    dialog.onclose=()=>{img.removeAttribute("src");trigger.focus({preventScroll:true})};
    dialog.showModal();
  }
  function drawCase(host,item){
    currentCase=item.id;
    const ticket=++angleTicket;
    const photo=element("div","","fit-photo gesture");
    photo.tabIndex=0;
    photo.setAttribute("role","button");
    const track=element("div","","angle-track");
    const info=element("div","","case-facts");
    const note=element("span","","fit-note");
    host.replaceChildren(photo,track,info,note);
    const keys=Object.keys(angles).filter(k=>item.thumbs[k]);
    let assets=item.thumbs;
    function show(key){
      currentAngle=key;
      const img=new Image();
      img.alt=title(item)+" · "+angles[key];
      img.onerror=()=>{img.onerror=null;img.src=FitLinks.asset(item.thumbs[key]);note.textContent="大图加载失败，当前为缩略图"};
      img.src=FitLinks.asset(assets[key]||item.thumbs[key]);
      photo.replaceChildren(img);
      photo.setAttribute("aria-label","放大"+angles[key]);
      for(const b of track.children)b.setAttribute("aria-pressed",String(b.dataset.angle===key));
    }
    for(const key of keys){
      const b=button(angles[key],()=>show(key));
      b.dataset.angle=key;
      track.append(b);
    }
    const detail=link("案例详情","custom-analysis.html?"+FitLinks.qs({fit_id:item.id})+"#fits");
    detail.className="fit-teaser";
    detail.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey)return;
      e.preventDefault();
      window.FitManager.detail(item.id,detail);
    };
    const v=item.vehicle,ref=item.links?.[0]?.type!=="精确模拟";
    info.append(element("span",status(item),pending(item)?"pattern-warning":""),
      element("span","模拟 "+(SizeCodes.label(item.size,item.market)||"待核")+(v?.auto_size?" · 库荐 "+SizeCodes.label(v.auto_size,v.market||item.market):"")),
      detail,link("管理","#fits"));
    if(v?.length_mm)info.append(element("div",(ref?"参考规格":"车长 × 宽 × 高")+"　"+FitLinks.dimensions(v),"vehicle-cm"));
    if(item.note){
      const memo=element("details","","case-memo");
      memo.append(element("summary","备注与核对依据"),element("div",item.note));
      info.append(memo);
    }
    if(!keys.length){photo.replaceWith(element("p","此案例暂无可用视图"));return}
    show(keys.includes(currentAngle)?currentAngle:keys[0]);
    photo.onclick=()=>{if(!(photo.suppressOpen>performance.now()))lightbox(photo,keys.map(k=>({label:angles[k],note:title(item),preview:FitLinks.asset(assets[k]||item.thumbs[k])})),keys.indexOf(currentAngle))};
    photo.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();photo.click()}};
    FitUI.swipe(photo,step=>show(keys[(keys.indexOf(currentAngle)+step+keys.length)%keys.length]),()=>true);
    version(item).then(v=>{
      if(ticket!==angleTicket||!photo.isConnected)return;
      assets=v.assets;
      show(currentAngle);
    }).catch(error=>{if(ticket===angleTicket)note.textContent=error.message+"，当前为缩略图"});
  }
  function render(record,query){
    const items=cases(record);
    const q={pattern_id:record.id,edition:record.fitment.pdf_sha256,related:1};
    const head=element("div","","pane-head");
    head.append(element("h3","套车效果"+(items.length?" · "+items.length:"")));
    const wrap=element("div","","case-content");
    panel.replaceChildren(head,wrap);
    panel.fitContext=phase==="ready"?{q,items,stats:{fits:items.length}}:null;
    if(!items.length){
      const empty=element("div","","no-cases");
      empty.append(element("strong",phase==="loading"?"正在读取套车效果…":phase==="error"?"暂时无法读取套车效果":"此版型暂无关联套车"));
      const alternatives=related(record);
      if(alternatives)empty.append(alternatives);
      if(phase==="ready")empty.append(link("查看全部套车案例","#fits"));
      wrap.append(empty);
      return;
    }
    const picker=element("select","");
    picker.setAttribute("aria-label","选择套车车型");
    for(const f of items)picker.add(new Option(title(f)+(items.some(o=>o!==f&&title(o)===title(f))?" · "+f.id.slice(0,6):""),f.id));
    picker.value=firstCase(record,query).id;
    picker.onchange=()=>drawCase(wrap,items[picker.selectedIndex]);
    head.append(picker);
    picker.onchange();
  }
  const selectedGroups=ids=>records.map(r=>[r,cases(r).filter(item=>ids.has(item.id))]).filter(([,items])=>items.length);
  return {reload,cases,matches,reset,extraText,preview,decorate,render,version,title,status,angles,sizes,selectedGroups,
    ready:()=>phase==="ready",filters:[sizeFilter,fitFilter]};
};
