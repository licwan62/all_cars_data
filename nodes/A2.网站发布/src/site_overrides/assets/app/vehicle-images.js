(() => {
  const yearIndex=/*PHOTO_YEAR_INDEX*/null;
  function deliveryPhoto(photo){
    const key=String(photo.dimension||"").split(":").slice(0,3).join(":");
    const pickup=yearIndex?.pickups[key];
    const year=pickup?.[0]||photo.year;
    const entry=yearIndex?.photos[photo.sha];
    const displayYear=entry?.[0]||Number(photo.reference_year)||Number(String(year||"").match(/(?:18|19|20)\d{2}/g)?.at(-1));
    if(!(displayYear>=1800&&displayYear<=2099))return photo;
    const basis=entry?.[1]||(photo.reference_year?"规格参考":String(year)===String(displayYear)?"单年记录":"年段代表");
    return {...photo,year,displayYear,yearBasis:basis,pickupModel:pickup?.[1]};
  }
  function yearLabel(photo){
    const basis=photo.yearBasis;
    const tag=basis==="待核"?"待核":basis==="年段代表"||basis==="外观代表"?"代表":
      ["单年记录","共同单年","样图核对"].includes(basis)||!basis?"":"参考";
    return [photo.displayYear||photo.year,tag].filter(Boolean).join(" ");
  }
// Read-only linked image adapter. Use a same-origin authenticated page or inject a mock fetch.
async function read(url,{fetcher=globalThis.fetch,signal}={}){
  const response=await fetcher(url,{method:'GET',credentials:'same-origin',redirect:'error',headers:{Accept:'application/json'},signal});
  if(!response.ok)throw Object.assign(new Error('请求未成功'),{status:response.status});
  const result=await response.json();
  if(!Array.isArray(result?.items))throw new TypeError('缺少 items 数组');
  return result;
}
function failure(error){
  if(error?.name==='AbortError')throw error;
  return {status:[401,403].includes(error.status)?'restricted':'unavailable',items:[]};
}
// Supply one A0 source and ONE year. Never use a row index, a model name or a guessed hash as an ID.
async function resolveSource(source,options={}){
  const {make,model,market,year,dimension_id}=source||{};
  if(!['US','EU','RU'].includes(market)||!Number.isInteger(year)||year<1000||year>9999||
     ![make,model,dimension_id].every(x=>typeof x==='string'&&x.trim()))return {status:'unresolved',items:[]};
  const q=new URLSearchParams({make,model,market,year,limit:500,offset:0});
  try{
    const page=await read('/api/v1/vehicle-configs/resolve?'+q,options);
    if(page.total!==page.items.length||page.offset!==0)return {status:'needs-review',items:[]};
    const matches=page.items.filter(v=>v.market===market&&v.year===year&&v.dimension_id===dimension_id&&
      ['cab_oem','bed_label','bed_type','body_type','version','trim','generation'].every(key=>
        source[key]==null||String(v[key]??'')===String(source[key])));
    if(matches.length!==1)return {status:matches.length?'needs-review':'unresolved',items:[]};
    const vehicle_id=matches[0].vehicle_id;
    if(!validId(vehicle_id)||!vehicle_id.endsWith('-'+year))return {status:'needs-review',items:[]};
    return {status:'resolved',vehicle_id,market,year,dimension_id};
  }catch(error){return failure(error)}
}
function validId(id){return typeof id==='string'&&/^[a-f0-9]{32}-\d{4}$/.test(id)}
async function forVehicle(vehicle_id,options={}){
  if(!validId(vehicle_id))return {status:'unresolved',items:[]};
  try{
    const {items}=await read('/api/v1/vehicle-configs/'+vehicle_id+'/images',options);
    const dedup=new Map();
    let rejected=0;
    for(const asset of items){
      const key=asset?.id,link=asset?.relation;
      if(!/^[a-f0-9]{64}$/.test(key)||asset.sha256!==key||link?.asset_id!==key||link.vehicle_id!==vehicle_id){rejected++;continue}
      // This is a link, not proof of vehicle fitment or editorial approval.
      const item={vehicle_id,asset_id:key,link_id:link.id,image_type:link.image_type,
        preview:'/product-center/preview/'+key+'.webp',match:'linked',width:asset.width,height:asset.height};
      if(!dedup.has(key)||item.image_type==='reference')dedup.set(key,item);
    }
    return {vehicle_id,status:rejected?'needs-review':dedup.size?'linked':'empty',items:[...dedup.values()],rejected};
  }catch(error){return {...failure(error),vehicle_id}}
}
// Optional helper for a small selection of explicit source years. Fetch lazily on detail open.
async function forSelection(vehicleIds,options={}){
  if(!Array.isArray(vehicleIds))throw new TypeError('需要单年 ID 数组');
  const ids=[...new Set(vehicleIds)],sources=new Array(ids.length);
  let cursor=0;
  async function worker(){
    while(cursor<ids.length){
      options.signal?.throwIfAborted();
      const i=cursor++;sources[i]=await forVehicle(ids[i],options);
    }
  }
  await Promise.all(Array.from({length:Math.min(4,ids.length)},worker));
  const images=new Map();
  for(const source of sources)for(const item of source.items){
    if(!images.has(item.asset_id))images.set(item.asset_id,{asset_id:item.asset_id,preview:item.preview,links:[]});
    images.get(item.asset_id).links.push(item);
  }
  return {requested:ids.length,linked:sources.filter(s=>s.status==='linked').length,sources,images:[...images.values()]};
}
// Only resolve the selected year. Do not fan out over compressed rows on page load.
  function sources(refs,market){
    const entries=new Map();
    for(const ref of refs){
      const v=ref.values||{};
      if(!v['DIMENSION-ID'])continue;
      const years=String(v.YEAR||ref.year||'').split(/[/,，、]/).flatMap(part=>{
        const span=part.trim().match(/^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/);
        if(!span)return [];
        const first=Number(span[1]),last=Number(span[2]||span[1]);
        return last>=first&&last-first<=150?Array.from({length:last-first+1},(_,i)=>last-i):[];
      });
      for(const year of years){
        const source={market:market==='TM'?'US':market,make:ref.make,model:v.MODEL||ref.model,
          year,dimension_id:v['DIMENSION-ID'],cab_oem:v.CAB,bed_label:v.BED,bed_type:v['BED-TYPE'],
          version:v['版本'],body_type:v.TYPE||v['结构'],generation:v['代际'],trim:v.TRIM};
        const key=JSON.stringify(source);
        entries.set(key,source);
      }
    }
    return [...entries.values()].sort((a,b)=>b.year-a.year);
  }
  const messages={unresolved:'未找到对应的单年配置', 'needs-review':'图片或配置关联待核对',
    restricted:'当前账号无权读取车型图片',unavailable:'图片服务暂不可用',empty:'此年款暂无关联图片'};
  const seen=new WeakMap();
  function mount(slot,record,refs,market,dialog,row,focus,preferredYear){
    if(!slot||window.offlineMatch||location.protocol==='file:'||location.pathname!=='/car/size-match.html')return;
    const options=sources(refs,market);
    slot.hidden=false;
    slot.innerHTML=`<div class="photo-head"><h3>车型图片</h3><small>按单年配置查看</small></div>
      <select aria-label="图片来源年款"></select><p role="status"></p><div class="linked-photos"></div>
      <button type="button" data-retry hidden>重新读取</button>`;
    const select=slot.querySelector('select'),status=slot.querySelector('[role=status]'),
      gallery=slot.querySelector('.linked-photos'),retry=slot.querySelector('[data-retry]');
    const labels=options.map(v=>[v.year,v.make,v.model,v.body_type,v.version,v.cab_oem,v.bed_label,v.generation,v.trim]
      .filter(Boolean).join(' · '));
    const counts=new Map();
    for(const label of labels)counts.set(label,(counts.get(label)||0)+1);
    options.forEach((v,i)=>{
      const suffix=counts.get(labels[i])>1?' / '+v.dimension_id:'';
      const option=new Option(labels[i]+suffix,String(i));
      option.title=v.dimension_id;
      select.add(option);
    });
    if(!options.length){select.hidden=true;status.textContent=messages.unresolved;return}
    const last=seen.get(record);
    select.selectedIndex=Math.max(0,options.findIndex(s=>preferredYear?s.year===preferredYear:s.year===last?.year&&s.dimension_id===last?.dimension_id));
    let pending;
    dialog.addEventListener('close',()=>pending?.abort(),{once:true});
    async function load(){
      pending?.abort();
      const {signal}=pending=new AbortController();
      const source=options[select.selectedIndex];
      select.title=source.dimension_id;
      status.textContent='正在核对单年车型…';gallery.replaceChildren();retry.hidden=true;
      try{
        const match=await resolveSource(source,{signal});
        const result=match.status==='resolved'?await forVehicle(match.vehicle_id,{signal}):match;
        if(signal.aborted||!slot.isConnected||!dialog.open)return;
        if(result.status!=='linked'){
          status.textContent=messages[result.status]||'图片关联待核对';
          retry.hidden=result.status!=='unavailable';
          return;
        }
        status.textContent=`${source.year} 年 · ${result.items.length} 张关联图，仅供参考`;
        for(const item of result.items){
          const a=document.createElement('a'),img=new Image();
          a.href=item.preview;a.target='_blank';a.rel='noopener';
          img.alt=`${source.make} ${source.model} ${source.year} · ${item.image_type}`;
          img.onload=()=>{
            if(signal.aborted||!slot.isConnected||!dialog.open||item!==result.items[0])return;
            seen.set(record,{...item,year:source.year,dimension_id:source.dimension_id});
            const thumbnailButton=row?.querySelector(".record-image");
            if(thumbnailButton&&!thumbnailButton.classList.contains("has-photo")){
              tablePhoto(thumbnailButton,img.cloneNode(),[{...item,full:item.preview,source:"车型关联图",year:source.year}],
                source.make+" "+source.model);
            }
          };
          img.onerror=()=>{if(!signal.aborted){a.replaceWith('预览不可用');retry.hidden=false}};
          img.src=item.preview;a.append(img);gallery.append(a);
        }
      }catch(error){if(!signal.aborted){status.textContent=messages.unavailable;retry.hidden=false}}
    }
    select.onchange=retry.onclick=load;
    if(focus){select.focus({preventScroll:true});slot.scrollIntoView({block:'nearest'})}
    load();
  }

  // Build a sparse index from explicit year-level associations. Never derive vehicle IDs from names.
  const modelKey=(market,make,model)=>JSON.stringify([market,...[make,model].map(s=>String(s||"").trim().toLowerCase())]);
  let index;
  async function linkedPhotos(fetcher=fetch){
    const photos=new Map(),byId=new Map();
    const {items}=await read("/api/v1/assets",{fetcher});
    for(const asset of items){
      if(!/^[a-f0-9]{64}$/.test(asset.id)||asset.id!==asset.sha256)continue;
      for(const link of asset.links||[]){
        const id=link.vehicle_id;
        if(!validId(id)||link.asset_id!==asset.id)continue;
        if(!byId.has(id))byId.set(id,[]);
        byId.get(id).push({sha:asset.id,reference:link.image_type==="reference"});
      }
    }
    const pending=[...byId.keys()];
    async function worker(){
      while(pending.length){
        const id=pending.pop();
        try{
          const response=await fetcher("/api/v1/vehicle-configs/"+id,{credentials:"same-origin",redirect:"error"});
          if(!response.ok)continue;
          const v=await response.json();
          if(v.vehicle_id!==id||!id.endsWith("-"+v.year)||!v.model||!v.make||!v.dimension_id)continue;
          const key=modelKey(v.market,v.make,v.model);
          if(!photos.has(key))photos.set(key,[]);
          for(const entry of byId.get(id)){
            photos.get(key).push({...entry,year:v.year,center:true,body:v.body_type,dimension:v.dimension_id});
          }
        }catch{/* A stale association must not hide other verified pictures. */}
      }
    }
    await Promise.all(Array.from({length:Math.min(4,pending.length)},worker));
    return photos;
  }
  const photoOrder=(a,b)=>Number(b.singleYear)-Number(a.singleYear)||b.end-a.end||
    b.rank-a.rank||a.preview.localeCompare(b.preview);
  function candidates(photos,accept=()=>true){
    const choices=[];
    for(const photo of photos){
      if(!/^[a-f0-9]{64}$/.test(photo.sha))continue;
      const label=String(photo.year||photo.reference_year||"").trim();
      const ranges=label.split(/[/,，、;；]/).map(part=>part.trim().match(/^((?:18|19|20)\d{2})(?:\s*[-–—~]\s*((?:18|19|20)\d{2}))?$/));
      if(!ranges.length||ranges.some(m=>!m||Number(m[2]||m[1])<Number(m[1])))continue;
      const newest=ranges.filter(m=>accept(photo,+m[1],+(m[2]||m[1])))
        .sort((a,b)=>Number(b[2]||b[1])-Number(a[2]||a[1]))[0];
      if(!newest)continue;
      const end=+(newest[2]||newest[1]);
      const preview=photo.center?"/product-center/preview/"+photo.sha+".webp":"/ru-delivery/thumb/"+photo.sha;
      const full=photo.center?preview:"/ru-delivery/original/"+photo.sha;
      const rank=(photo.center?16:0)+(photo.reference?4:0)+(photo.reference_year||!newest[2]?2:0)+
        (/前左|三分之四/.test(photo.view)?1:0);
      const linked=photo.center?photo:deliveryPhoto(photo);
      const year=String(linked.displayYear||end);
      const basis=linked.yearBasis;
      const singleYear=photo.center||!!photo.reference_year||["单年记录","共同单年","样图核对","图片命名"].includes(basis);
      const note=photo.center?"车型关联图":[basis==="年段代表"?"年段末年代表":basis,
        label!==year?"适用 "+label:""].filter(Boolean).join(" · ");
      choices.push({sha:photo.sha,end:+year,rank,preview,full,singleYear,year,yearBasis:basis,
        source:note,body:photo.body||""});
    }
    choices.sort(photoOrder);
    const seen=new Set();
    return choices.filter(entry=>{
      const id=entry.sha;
      if(seen.has(id))return false;
      seen.add(id);
      return true;
    });
  }
  function swipe(element,step,enabled=()=>true){
    let start,blockClickUntil=0;
    element.addEventListener("touchstart",e=>{
      start=e.touches.length===1?e.touches[0]:null;
      blockClickUntil=0;
    },{passive:true});
    element.addEventListener("touchcancel",()=>{start=null});
    element.addEventListener("touchend",e=>{
      if(!start||!enabled())return;
      const t=e.changedTouches[0],dx=t.clientX-start.clientX,dy=t.clientY-start.clientY;
      start=null;
      if(Math.abs(dx)<Math.max(28,Math.abs(dy)*1.4))return;
      if(e.cancelable)e.preventDefault();
      blockClickUntil=performance.now()+350;
      step(dx<0?1:-1);
    },{passive:false});
    element.addEventListener("click",e=>{
      if(e.detail&&performance.now()<blockClickUntil){e.preventDefault();e.stopImmediatePropagation()}
    },true);
    element.addEventListener("keydown",e=>{
      if(enabled()&&["ArrowLeft","ArrowRight"].includes(e.key)){
        e.preventDefault();e.stopPropagation();step(e.key==="ArrowLeft"?-1:1);
      }
    });
  }
  function enlarge(photos,name,button,position=0){
    if(window.CarSheet?.enabled()){
      if(button.matches(".model-photo"))return button.closest("[data-model-card]").querySelector("[data-open-model]").click();
      if(button.matches(".record-image")){
        const row=button.closest(".vehicle-detail-row");
        if(row)return row.click();
      }
      return CarSheet.photos(button,photos.map(photo=>({
        label:name+" · "+yearLabel(photo),note:photo.source,preview:photo.preview,full:photo.full
      })),position);
    }
    closePreview();
    const dialog=document.createElement("dialog");
    dialog.className="model-lightbox";
    dialog.setAttribute("aria-label",name+" 车型图片");
    dialog.innerHTML=`<header><div><b></b><small></small></div>
      <button type="button" aria-label="关闭车型图片" autofocus>${window.SiteUI.icon("close",20)}</button></header>
      <div class="model-photo-stage"><img alt=""></div>`;
    const img=dialog.querySelector("img"),stage=img.parentNode;
    function display(step){
      position=(position+step+photos.length)%photos.length;
      const photo=photos[position];
      const label=name+" · "+yearLabel(photo)+(photo.yearBasis?"":" 年款");
      dialog.querySelector("b").textContent=label;
      dialog.querySelector("small").textContent=[photo.source,photo.body].filter(Boolean).join(" · ");
      stage.classList.remove("magnified");
      img.alt=label;
      img.onerror=()=>{img.alt="图片暂不可用"};
      img.src=photo.preview;
      if(photo.full!==photo.preview){
        const full=new Image();
        full.onload=()=>{if(dialog.open&&photos[position]===photo)img.src=full.src};
        full.src=photo.full;
      }
      if(photos.length>1)dialog.querySelector("output").textContent=(position+1)+" / "+photos.length;
    }
    if(photos.length>1){
      dialog.insertAdjacentHTML("beforeend",'<footer><button aria-label="上一张">‹</button><output></output><button aria-label="下一张">›</button></footer>');
      dialog.querySelectorAll("footer button").forEach((b,i)=>b.onclick=()=>display(i?1:-1));
      swipe(dialog,display,()=>!stage.classList.contains("magnified"));
    }
    display(0);
    img.onclick=()=>stage.classList.toggle("magnified");
    dialog.onclick=e=>{
      if(e.target.closest("header button"))dialog.close();
      if(e.target!==dialog)return;
      const b=dialog.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();
    };
    dialog.onclose=()=>{dialog.remove();if(button.isConnected)button.focus({preventScroll:true})};
    document.body.append(dialog);
    dialog.showModal();
  }

  let closePreview=()=>{},previewOwner=null;
  function preview(button,photo,name){
    if(previewOwner===button)return;
    closePreview();
    if(document.querySelector("dialog[open]"))return;
    const wrap=button.closest(".size-results-wrap"),box=button.getBoundingClientRect();
    const area=wrap.getBoundingClientRect();
    const top=Math.max(8,area.top+wrap.querySelector("thead").offsetHeight+4);
    const bottom=Math.min(innerHeight-8,area.bottom-5);
    const left=box.left-12,right=innerWidth-box.right-12;
    const width=Math.min(342,Math.max(left,right)-10);
    if(width<152||bottom-top<130)return;
    const panel=document.createElement("figure");
    panel.className="vehicle-photo-preview";
    panel.setAttribute("aria-hidden","true");
    const img=button.querySelector("img").cloneNode();
    const caption=document.createElement("figcaption");
    const title=document.createElement("strong"),meta=document.createElement("span");
    title.textContent=name;
    meta.textContent=[yearLabel(photo),photo.body,photo.source].filter(Boolean).join(" · ");
    caption.append(title,meta);
    panel.append(img,caption);
    const x=right>=width+10?Math.min(button.closest("td").getBoundingClientRect().right+8,innerWidth-width-10):left-width;
    panel.style.left=x+"px";
    panel.style.width=width+"px";
    panel.style.setProperty("--photo-height",Math.min(width*.665,bottom-top-70)+"px");
    document.body.append(panel);
    previewOwner=button;
    panel.style.top=Math.max(top,Math.min(box.top+(box.height-panel.offsetHeight)/2,bottom-panel.offsetHeight))+"px";
    const dismiss=new AbortController(),signal=dismiss.signal;
    closePreview=()=>{
      panel.remove();dismiss.abort();previewOwner=null;closePreview=()=>{};
    };
    window.addEventListener("scroll",closePreview,{capture:true,signal});
    window.addEventListener("resize",closePreview,{signal});
    window.addEventListener("blur",closePreview,{signal});
    document.addEventListener("keydown",e=>{if(e.key==="Escape")closePreview()},{signal});
    document.addEventListener("pointerdown",closePreview,{signal});
  }
  function stack(button,photos){
    if(photos.length<2)return;
    button.classList.add("photo-stack");
    button.dataset.count=photos.length;
    button.setAttribute("aria-label",button.getAttribute("aria-label")+"，共 "+photos.length+" 张");
  }
  function tablePhoto(button,img,photos,name){
    let position=0,photo=photos[0];
    const label=name+" · "+yearLabel(photo);
    const caption=button.closest(".brand-line").querySelector(".brand-caption");
    const year=caption.querySelector(".photo-year")||document.createElement("small");
    year.className="photo-year";
    year.textContent="图 "+yearLabel(photo);
    caption.append(year);
    img.alt=label;
    button.replaceChildren(img);
    button.title="";
    button.classList.add("has-photo");
    button.setAttribute("aria-label","放大查看 "+label);
    // Scrolling new rows under a stationary pointer fires pointerenter. Require actual motion.
    button.onpointermove=event=>{
      if(event.pointerType!=="touch")preview(button,photo,name);
    };
    button.onfocus=event=>{
      if(event.relatedTarget&&!event.relatedTarget.closest?.("dialog")&&button.matches(":focus-visible"))preview(button,photo,name);
    };
    button.onblur=button.onpointerleave=()=>{if(previewOwner===button)closePreview()};
    button.onclick=event=>{
      event.stopPropagation();
      closePreview();
      enlarge(photos,name,button,position);
    };
    stack(button,photos);
    if(photos.length>1)swipe(button,delta=>{
      closePreview();
      position=(position+delta+photos.length)%photos.length;
      photo=photos[position];
      img.src=photo.preview;
      img.alt=name+" · "+yearLabel(photo);
      year.textContent="图 "+yearLabel(photo);
      button.setAttribute("aria-label","放大查看 "+img.alt+"，共 "+photos.length+" 张");
    });
  }
  function cardPhoto(slot,img,photos,name){
    const photo=photos[0];
    const label=name+" · "+yearLabel(photo);
    const button=document.createElement("button");
    button.type="button";
    button.className="model-photo";
    if(window.CarSheet?.enabled()){button.tabIndex=-1;button.setAttribute("aria-hidden","true")}
    button.title="放大查看 "+label;
    button.setAttribute("aria-label",button.title);
    button.innerHTML=`<span></span>${window.SiteUI.icon("search",14)}`;
    button.querySelector("span").textContent=yearLabel(photo);
    img.alt=label;
    button.prepend(img);
    let position=0;
    button.onclick=()=>enlarge(photos,name,button,position);
    stack(button,photos);
    slot.removeAttribute("aria-hidden");
    slot.replaceChildren(button);
    if(photos.length<2)return;
    const caption=button.querySelector("span");
    caption.setAttribute("aria-live","polite");
    let request=0;
    function update(){
      const photo=photos[position];
      caption.textContent=yearLabel(photo);
      button.dataset.count=(position+1)+" / "+photos.length;
      img.alt=name+" · "+yearLabel(photo);
      button.title="放大查看 "+img.alt+"，"+button.dataset.count+"，左右滑动切换";
      button.setAttribute("aria-label",button.title);
    }
    function step(delta){
      position=(position+delta+photos.length)%photos.length;
      const token=++request;
      const next=new Image();
      next.onload=()=>{
        if(request!==token||!slot.isConnected)return;
        img.src=next.src;
        update();
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
          img.animate([{transform:"translateX("+delta*10+"px)",opacity:.65},{transform:"none",opacity:1}],{duration:160,easing:"ease-out"});
      };
      next.onerror=()=>{
        if(request!==token)return;
        photos.splice(position,1);
        position%=photos.length;
        if(photos.length===1){
          slot.querySelectorAll(".photo-step").forEach(b=>b.remove());
          button.classList.remove("photo-stack");
          position=0;
          update();
          return;
        }
        step(delta<0?-1:0);
      };
      next.src=photos[position].preview;
    }
    update();
    swipe(button,step,()=>photos.length>1);
    for(const delta of [-1,1]){
      const arrow=document.createElement("button");
      arrow.type="button";
      arrow.className="photo-step";
      arrow.textContent=delta<0?"‹":"›";
      arrow.setAttribute("aria-label",delta<0?"上一张车型图片":"下一张车型图片");
      arrow.onclick=()=>step(delta);
      slot.append(arrow);
    }
  }
  let observer;
  function disconnect(){
    observer?.disconnect();
    observer=null;
    closePreview();
  }
  const catalogs=new WeakMap();
  function forRow(raw,row,years){
    const id=row.values["DIMENSION-ID"];
    return candidates(raw,(photo,start,end)=>{
      if(photo.dimension && (photo.center||photo.category==="美国") && photo.dimension!==id)return false;
      if(photo.category!=="俄罗斯" && photo.category!=="皮卡" && photo.body && row.type &&
          !row.type.split("/").some(body=>body.trim().toLowerCase()===photo.body.trim().toLowerCase()))return false;
      return row.intervals.some(({startYear,endYear})=>{
        const lo=Math.max(start,startYear),hi=Math.min(end,endYear);
        if(photo.displayYear)return photo.displayYear>=lo&&photo.displayYear<=hi&&(!years.length||years.includes(photo.displayYear));
        return lo<=hi&&(!years.length||years.some(y=>y>=lo&&y<=hi));
      });
    });
  }
  async function decorateYears(list,group,rows,year){
    const catalog=catalogs.get(group);
    if(!catalog)return;
    const buttons=[...list.querySelectorAll("[data-year-row],[data-size-row]")];
    const raw=await catalog();
    const years=year?[+year]:group.filterYears;
    buttons.forEach(async (button,i)=>{
      if(!button.isConnected)return;
      const row=rows[i],members=row.members||[row];
      // Filter against each source's own dimensions and dates before taking the union.
      const seen=new Set();
      const choices=members.flatMap(r=>forRow(raw.get(r.record)||[],r,years)).sort(photoOrder)
        .filter(p=>!seen.has(p.sha) && seen.add(p.sha));
      // Do not count unavailable or broken thumbnails in the photo switcher.
      const photos=(await Promise.all(choices.map(photo=>new Promise(resolve=>{
        const preview=new Image();
        preview.onload=()=>resolve(photo);
        preview.onerror=()=>resolve(null);
        preview.src=photo.preview;
      })))).filter(Boolean);
      if(!photos.length||!button.isConnected)return;
      const name=group.make+" "+group.model;
      const thumb=document.createElement("button"),img=new Image();
      const count=document.createElement("span");
      thumb.type="button";thumb.className="year-cover";thumb.hidden=true;
      thumb.append(img,count);
      img.alt="";img.decoding="async";
      function preview(){
        if(!photos.length){thumb.remove();return}
        const label=yearLabel(photos[0]);
        thumb.setAttribute("aria-label",`查看 ${name} ${row.year} 共 ${photos.length} 张图，首图 ${label}`);
        thumb.title=label+" · "+photos[0].source;
        count.textContent=photos.length>1?photos.length+" 张":"";
        count.hidden=photos.length<2;
        img.src=photos[0].preview;
      }
      img.onload=()=>thumb.hidden=false;
      img.onerror=()=>{photos.shift();preview()};
      if(window.CarSheet?.enabled()){
        thumb.tabIndex=-1;
        thumb.setAttribute("aria-hidden","true");
        thumb.onclick=()=>{
          if(button.hasAttribute("data-year-row")&&button.getAttribute("aria-expanded")==="true"){
            return enlarge(photos.slice(),name,thumb);
          }
          button.click();
        };
      }else thumb.onclick=()=>enlarge(photos.slice(),name,thumb);
      button.before(thumb);
      button.rowGallery={photos,name,open:source=>enlarge(photos.slice(),name,source)};
      button.dispatchEvent(new Event("rowphotos"));
      preview();
    });
  }
  function bind(results,groups,marketFor,delivery,records){
    disconnect();
    if(!groups.length||window.offlineMatch||location.pathname!=="/car/size-match.html")return;
    if(!index)index=linkedPhotos().catch(()=>new Map());
    const ready=Promise.all([index,delivery.ready]);
    function register(group){
      let pending;
      catalogs.set(group,()=>pending??=ready.then(([links])=>{
        const raw=new Map();
        for(const r of group.records){
          const market=marketFor(r);
          const source=["TM","HNT","TM_拆分"].includes(market)?"US":market;
          const names=new Set([group.model,...(r.sources||[]).map(v=>v.MODEL).filter(Boolean)]);
          const photos=[...names].flatMap(model=>links.get(modelKey(source,group.make,model))||[]);
          photos.push(...delivery.get({...group,records:[r]}));
          const entry=seen.get(r);
          if(entry)photos.push({sha:entry.asset_id,year:entry.year,center:true,dimension:entry.dimension_id,
            reference:entry.image_type==="reference"});
          raw.set(r,photos);
        }
        return raw;
      }));
    }
    if(!records)groups.forEach(register);
    async function show(slot){
      if(!slot.isConnected)return;
      const record=records?.[+slot.closest("[data-vehicle-detail]")?.dataset.vehicleDetail];
      if(records&&!record)return;
      const group=records?{records:[record],make:record.make,model:record.model,filterYears:[]}:
        groups[+slot.closest("[data-model-card]").dataset.modelCard];
      if(records)register(group);
      const raw=await catalogs.get(group)();
      if(!slot.isConnected)return;
      const {rows,years}=window.VehicleCards.describe(group,"cm");
      const photos=rows.flatMap(row=>forRow(raw.get(row.record),row,years))
        .sort(photoOrder)
        .filter((p,i,all)=>all.findIndex(x=>x.sha===p.sha)===i);
      if(!photos.length)return;
      const img=new Image();
      img.decoding="async";
      let i=0;
      function loadNext(){
        if(!slot.isConnected||i>=photos.length)return;
        const current=photos[i++];
        img.onload=()=>{
          img.onload=img.onerror=null;
          if(!slot.isConnected)return;
          const name=group.make+" "+group.model;
          const available=photos.slice(i-1);
          if(records)tablePhoto(slot,img,available,name);
          else cardPhoto(slot,img,available,name);
        };
        img.onerror=loadNext;
        img.src=current.preview;
      }
      loadNext();
    }
    const items=results.querySelectorAll(records?".record-image":".model-art");
    if(!window.IntersectionObserver){items.forEach(show);return}
    observer=new IntersectionObserver((entries,io)=>{
      for(const entry of entries)if(entry.isIntersecting){
        io.unobserve(entry.target);
        show(entry.target);
      }
    },{root:results.querySelector(".size-results-wrap"),rootMargin:"200px 0px"});
    items.forEach(slot=>observer.observe(slot));
  }
  window.VehicleImages={resolveSource,forVehicle,forSelection,sources,mount,bind,disconnect,candidates,linkedPhotos,decorateYears,deliveryPhoto,yearLabel};
})();
