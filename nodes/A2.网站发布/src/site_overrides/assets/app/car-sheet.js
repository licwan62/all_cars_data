/* A detail opened from a full-screen record belongs to the record, not to a
   new route. One transient history marker lets the phone Back key dismiss it. */
(() => {
  "use strict";
  const phone=matchMedia("(max-width:760px)"), reduced=matchMedia("(prefers-reduced-motion:reduce)");
  const enabled=()=>phone.matches && self===top;
  function make(tag,cls,text){
    const node=document.createElement(tag);
    node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  }
  let current=null,sequence=0;
  // Native tools and image viewers already have their own dismissal logic.
  // Remember the underlying detail entry. When Back would pop that entry,
  // keep it and close just the visible tool. Opening a tool adds no step.
  const auxiliary="dialog:is(.model-lightbox,#pattern-dialog,#patternMenu,#caseMenu,#pop,.mw-panel)";
  const parents=new WeakMap();
  document.addEventListener("beforetoggle",event=>{
    const d=event.target;
    if(!enabled()||event.newState!=="open"||!d.matches(auxiliary))return;
    parents.set(d,{state:history.state,url:location.href});
  },true);
  window.addEventListener("popstate",event=>{
    if(!enabled())return;
    const top=document.activeElement?.closest(auxiliary+":modal") ||
      document.querySelector(auxiliary+":modal");
    const parent=parents.get(top);
    if(!parent || current && parent.state?.carSheet!==current.marker)return;
    event.stopImmediatePropagation();
    history.pushState(parent.state,"",parent.url);
    top.close();
  },true);

  // The grip is always draggable. In the content, a swipe up expands first.
  // Once expanded native scrolling takes over until the user reaches the top.
  function heights(dialog,grip,head,body,dismiss,picture){
    let gesture=null,motion;
    const tall=()=>dialog.classList.contains("record-tall");
    const ceiling=()=>Math.max(1,parseFloat(getComputedStyle(dialog).maxHeight));
    function snap(expanded){
      const from=dialog.getBoundingClientRect().height;
      motion?.cancel();
      dialog.classList.remove("record-sizing");
      dialog.classList.toggle("record-tall",expanded);
      dialog.style.removeProperty("height");
      dialog.style.removeProperty("translate");
      grip.setAttribute("aria-expanded",String(expanded));
      grip.setAttribute("aria-label",expanded?"恢复弹层高度":"展开至屏幕顶部");
      const to=dialog.getBoundingClientRect().height;
      if(!reduced.matches && Math.abs(to-from)>1){
        motion=dialog.animate([{height:from+"px",maxHeight:from+"px"},{height:to+"px",maxHeight:to+"px"}],{duration:205,easing:"cubic-bezier(.2,.8,.25,1)"});
      }
    }
    function start(x,y,handle,id){
      gesture={x,y,handle,id,base:dialog.getBoundingClientRect().height,top:body.scrollTop<=1,expanded:tall()};
    }
    function move(x,y,event){
      const g=gesture;
      if(!g)return;
      const dy=y-g.y,dx=x-g.x;
      if(!g.moving){
        if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
        if(Math.abs(dx)>Math.abs(dy) || !g.handle && (dy<0?g.expanded:!g.expanded||!g.top)){
          gesture=null;return;
        }
        if(!g.handle && !event.cancelable){gesture=null;return}
        g.moving=true;
        dialog.classList.add("record-sizing");
        motion?.cancel();
        if(g.handle)dialog.setPointerCapture(g.id);
      }
      if(event.cancelable)event.preventDefault();
      if(reduced.matches)return;
      if(!g.expanded && dy>0){
        dialog.style.height=g.base+"px";
        dialog.style.translate="0 "+dy+"px";
      }else{
        dialog.style.removeProperty("translate");
        dialog.style.height=Math.min(ceiling(),Math.max(Math.min(g.base,128),g.base-dy))+"px";
      }
    }
    function finish(y,cancel){
      const g=gesture;
      gesture=null;
      if(!g?.moving)return;
      const dy=cancel?0:y-g.y;
      if(!g.expanded && dy>Math.min(80,g.base*.24) && g.handle){dismiss();return}
      snap(g.expanded?dy<48:dy< -42);
    }
    grip.type="button";
    grip.setAttribute("aria-expanded","false");
    grip.setAttribute("aria-label","展开至屏幕顶部");
    grip.onclick=()=>snap(!tall());
    for(const handle of [grip,head])handle.addEventListener("pointerdown",event=>{
      if(event.isPrimary&&event.button===0&&!event.target.closest(".record-dismiss"))start(event.clientX,event.clientY,true,event.pointerId);
    });
    dialog.addEventListener("pointermove",e=>{if(gesture?.handle&&gesture.id===e.pointerId)move(e.clientX,e.clientY,e)});
    for(const kind of ["pointerup","pointercancel","lostpointercapture"])dialog.addEventListener(kind,e=>{
      if(kind==="lostpointercapture"&&e.target!==dialog)return;
      if(gesture?.handle&&gesture.id===e.pointerId)finish(e.clientY,kind!=="pointerup");
    });
    if(picture){
      grip.setAttribute("aria-label","收起大图");
      grip.removeAttribute("aria-expanded");
      grip.onclick=dismiss;
      return;
    }
    body.addEventListener("touchstart",e=>{
      if(e.touches.length!==1){if(gesture)finish(0,true);return}
      if(e.target.closest("select,input,textarea,video,[contenteditable]"))return;
      const t=e.touches[0];
      start(t.clientX,t.clientY,false,t.identifier);
    },{passive:true});
    body.addEventListener("touchmove",e=>{
      if(gesture && !gesture.handle && e.touches.length===1)move(e.touches[0].clientX,e.touches[0].clientY,e);
    },{passive:false});
    for(const kind of ["touchend","touchcancel"])body.addEventListener(kind,e=>{
      if(gesture&&!gesture.handle)finish(e.changedTouches[0]?.clientY,kind==="touchcancel");
    },{passive:true});
  }
  function open({trigger,title,subtitle,cls="",parent=document.body,restore,picture=false}){
    if(!enabled()||current&&!picture)return null;
    const underneath=current;
    const dialog=make("dialog","record-sheet "+cls);
    dialog.setAttribute("aria-label",title);
    const grip=make("button","record-grip");
    const head=make("div","record-top");
    const labels=make("div","record-labels");
    labels.append(make("strong","",title),make("small","",subtitle));
    const close=make("button","record-dismiss");
    close.type="button";close.autofocus=true;
    close.setAttribute("aria-label","收起详情");
    close.innerHTML=SiteUI.icon("close",18);
    head.append(labels,close);
    const body=make("div","record-content");
    dialog.append(grip,head,body);
    parent.append(dialog);
    current=dialog;
    const id="detail-"+Date.now()+"-"+(++sequence);
    dialog.marker=id;
    const original=location.href;
    let pushed=false,done=false;
    const scroll=window.scrollY;
    const owns=()=>pushed && history.state?.carSheet===id;
    const cleanup=()=>{
      if(done)return;
      done=true;
      phone.removeEventListener("change",dismiss);
      window.removeEventListener("popstate",pop,true);
      window.removeEventListener("pagehide",leave);
      dialog.querySelectorAll("dialog[open]").forEach(d=>d.close());
      if(dialog.open)dialog.close();
      dialog.remove();
      current=underneath;
      if(trigger?.isConnected){
        trigger.focus({preventScroll:true});
        if(location.href===original && scrollY!==scroll)scrollTo(0,scroll);
      }
      restore?.();
    };
    function leave(){cleanup()}
    function pop(event){
      if(current!==dialog||owns())return;
      if(pushed && location.href===original){
        event.stopImmediatePropagation();
        // Older engines may omit beforetoggle for dialogs.
        const preview=document.querySelector(auxiliary+":modal");
        if(preview){
          preview.close();
          history.pushState({...history.state,carSheet:id},"");
          return;
        }
      }
      cleanup();
    }
    function dismiss(){
      if(done)return;
      if(!owns())return cleanup();
      // Close the modal immediately, keeping the parent mounted during history traversal.
      if(dialog.open)dialog.close();
      if(!dialog.returning){
        dialog.returning=true;
        history.back();
      }
    }
    dialog.oncancel=e=>{e.preventDefault();dismiss()};
    dialog.onclose=dismiss;
    close.onclick=dismiss;
    dialog.addEventListener("click",e=>{
      if(e.target!==dialog)return;
      const b=dialog.getBoundingClientRect();
      if(e.clientY<b.top||e.clientY>b.bottom||e.clientX<b.left||e.clientX>b.right)dismiss();
    });
    dialog.addEventListener("click",e=>{
      const link=e.target.closest(".record-module");
      if(!link||!owns()||e.ctrlKey||e.metaKey||e.shiftKey)return;
      e.preventDefault();
      const href=link.href;
      cleanup();
      location.replace(href);
    });
    heights(dialog,grip,head,body,dismiss,picture);
    dialog.showModal();
    if(location.protocol!=="file:"){
      try{history.pushState({...history.state,carSheet:id},"");pushed=true}catch{/* Embedded browsers can prohibit history changes. */}
    }
    window.addEventListener("popstate",pop,true);
    window.addEventListener("pagehide",leave,{once:true});
    phone.addEventListener("change",dismiss);
    return {dialog,body,dismiss};
  }
  // An already open sheet expands related material in place. Only the
  // explicit workspace link changes document.
  function preview(trigger,title,subtitle,href,label){
    const parent=trigger.closest(".record-sheet");
    let container;
    if(parent){
      const previous=parent.querySelector(".record-preview-inline");
      if(previous){
        const same=previous.source===trigger;
        previous.source.setAttribute("aria-expanded","false");
        previous.remove();
        if(same)return;
      }
      container=make("div","record-preview-inline");
      container.source=trigger;
      trigger.setAttribute("aria-expanded","true");
      container.append(make("strong","",title),make("small","",subtitle));
      (trigger.closest(".fit-drawings")||trigger).after(container);
      requestAnimationFrame(()=>container.scrollIntoView({block:"nearest"}));
    }else{
      container=open({trigger,title,subtitle,cls:"record-preview"})?.body;
    }
    if(!container)return;
    const content=make("div","record-media");
    const link=make("a","record-module",label+" ↗");
    link.href=href;
    container.append(content,link);
    return content;
  }
  function photoView(box,photos){
    if(!photos.length)return;
    const img=new Image();
    img.className="record-picture";
    box.append(img);
    const count=make("span","");
    let index=0;
    function cycle(delta){
      index=(index+delta+photos.length)%photos.length;
      const [src,name]=photos[index];
      img.alt=name;img.src=src;
      count.textContent=name+"　"+(index+1)+" / "+photos.length;
    }
    cycle(0);
    img.onclick=()=>photosFromPreview(img,photos,index);
    if(photos.length===1)return;
    const controls=make("div","record-switch");
    for(const dir of [-1,1]){
      const button=make("button","");
      button.type="button";
      button.setAttribute("aria-label",dir<0?"上一张":"下一张");
      button.innerHTML=SiteUI.icon(dir<0?"left":"right",18);
      button.onclick=()=>cycle(dir);
      controls.append(button);
    }
    controls.firstElementChild.after(count);box.append(controls);
    let x;
    img.draggable=false;
    img.onpointerdown=e=>{x=e.clientX;img.setPointerCapture(e.pointerId)};
    img.onpointercancel=()=>x=null;
    img.onpointerup=e=>{
      if(x!=null&&Math.abs(e.clientX-x)>35){
        img.addEventListener("click",e=>e.stopImmediatePropagation(),{once:true,capture:true});
        cycle(e.clientX<x?1:-1);
      }
      x=null;
    };
  }
  function drawing(trigger,item,href){
    if(!item?.preview)return false;
    const size=item.dimensions?.filter(Boolean).join(" × ");
    const name=SizeCodes.label(item.code||item.title);
    const summary=[item.title===name?item.id:item.title,size&&"侧片 "+size,item.id.startsWith("HAIL-")?"暂定":""].filter(Boolean).join(" · ");
    const content=preview(trigger,name,summary,href,"进入版型图纸");
    if(content){
      photoView(content,[[item.preview,name]]);
      content.insertAdjacentHTML("beforeend",FitLinks.resources(item.size,"US","patterns"));
    }
    return true;
  }
  function fit(trigger,item,href){
    const name=FitLinks.label(item.vehicle)||FitMatch.primaryYearName(item.model_name).replace(/\.\d{3}$/,"");
    const note=[SizeCodes.label(item.size,item.market),item.series,item.hint||(item.pending?"待核":item.rating)].filter(Boolean).join(" · ");
    const box=preview(trigger,name,note,href,"进入套车效果");
    if(!box)return;
    const angles={LEFT:"左视",FRONT:"前视",RIGHT:"右视",REAR:"后视",LEFT_FRONT_HIGH:"左前高",RIGHT_REAR_LOW:"右后低",VEHICLE_SIDE:"裸车侧视",VEHICLE_FRONT_3Q:"裸车前侧"};
    const photos=Object.entries(angles).filter(([key])=>item.thumbs[key]).map(([key,label])=>[FitLinks.asset(item.thumbs[key]),label]);
    photoView(box,photos);
    box.insertAdjacentHTML("beforeend",FitLinks.resources(item.size,item.market||"US","fits"));
    if(item.note)box.append(make("p","",item.note));
  }
  async function vehicle(trigger,url){
    const params=url.searchParams,makeName=params.get("make"),model=params.get("model");
    const box=preview(trigger,params.get("q")||makeName+" "+model,"美国市场 · 车型参考",url.href,"进入查车型");
    if(!box)return;
    box.textContent="正在读取配置…";
    try{
      const rows=await FitMatch.records(makeName);
      if(!box.isConnected)return;
      const id=params.get("dimension"),year=Number(params.get("q")?.match(/^(?:19|20)\d{2}\b/)?.[0]);
      const pattern=FitMatch.pattern(params.get("pattern"));
      const choices=rows.filter(r=>r.model===model && (!id||r.values["DIMENSION-ID"]===id) &&
        (!year||r.years.includes(year)) && (!pattern?.years?.length||pattern.years.some(y=>r.years.some(n=>n>=+y.start && n<=+y.end))));
      box.replaceChildren();
      for(const row of choices){
        const entry=make("div","record-version");
        const size=["L-MM","W-MM","H-MM"].map(k=>row.values[k]||"—").join(" × ");
        entry.append(make("b","",row.year+" · "+SizeCodes.label(row.size)),
          make("span","",[row.type,row.values["版本"],row.cab,row.bed].filter(Boolean).join(" · ")),
          make("span","",size+" mm"));
        entry.insertAdjacentHTML("beforeend",FitLinks.resources(row.size));
        box.append(entry);
      }
      if(!choices.length)box.textContent="暂无相符配置";
    }catch{box.textContent="暂时无法读取配置，可进入查车型重试。"}
  }
  document.addEventListener("click",event=>{
    if(!enabled()||event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const link=event.target.closest("a.fit-teaser,.fit-drawings a,a.fit-candidate,a.pattern-candidate");
    if(!link||!window.FitMatch)return;
    const url=new URL(link.href);
    if(url.origin!==location.origin)return;
    if(link.matches("a.fit-teaser")){
      const items=link.closest(".fit-links")?.fitContext?.items;
      const item=items?.find(i=>i.id===url.searchParams.get("fit_id"));
      if(!item)return;
      event.preventDefault();
      fit(link,item,link.href);
    }else if(link.closest(".fit-drawings")){
      if(drawing(link,FitMatch.pattern(url.searchParams.get("pattern_id")),link.href))event.preventDefault();
    }else if(url.searchParams.has("model")&&Object.hasOwn(FitCatalog.makes,url.searchParams.get("make"))){
      event.preventDefault();
      vehicle(link,url);
    }
  });

  // Images use the same bottom entrance and Back contract. The image canvas
  // owns pinch, pan and dismissal so the browser and the parent do not scroll.
  function photos(trigger,items,index=0){
    if(!enabled()||!items?.length||current?.classList.contains("picture-sheet"))return false;
    const layer=open({trigger,title:"图片预览",subtitle:"",cls:"picture-sheet",picture:true});
    if(!layer)return false;
    const {dialog,body,dismiss}=layer;
    const label=dialog.querySelector(".record-labels strong"),count=dialog.querySelector(".record-labels small");
    const stage=make("div","picture-stage"),img=new Image();
    img.draggable=false;
    stage.append(img);body.append(stage);
    const points=new Map();
    const clamp=(v,limit)=>Math.max(-limit,Math.min(limit,v));
    let z=1,x=0,y=0,start,pinch,dy=0,dx=0,token=0;
    function limits(){
      const w=stage.clientWidth,h=stage.clientHeight;
      const k=Math.min(w/(img.naturalWidth||w),h/(img.naturalHeight||h))*z;
      return [Math.max(0,(img.naturalWidth*k-w)/2),Math.max(0,(img.naturalHeight*k-h)/2)];
    }
    function paint(){
      const [mx,my]=limits();
      x=clamp(x,mx);y=clamp(y,my);
      img.style.transform="translate3d("+x+"px,"+y+"px,0) scale("+z+")";
    }
    function show(step){
      index=(index+step+items.length)%items.length;
      const item=items[index],seq=++token;
      x=y=dx=dy=0;z=1;
      label.textContent=item.label||"图片";
      count.textContent=[item.note,items.length>1?(index+1)+" / "+items.length:""].filter(Boolean).join(" · ");
      dialog.setAttribute("aria-label",label.textContent);
      stage.classList.remove("failed");
      img.alt=label.textContent;
      img.onerror=()=>{stage.classList.add("failed")};
      img.onload=()=>{stage.classList.remove("failed");paint()};
      img.src=item.preview||item.full;
      if(item.full&&item.full!==item.preview){
        const large=new Image();
        large.onload=()=>{if(seq===token&&dialog.open)img.src=large.src};
        large.src=item.full;
      }
      paint();
      if(step&&!reduced.matches)stage.animate([{transform:"translateX("+(step*30)+"px)",opacity:.5},{transform:"none",opacity:1}],{duration:155});
    }
    function pair(){
      const [a,b]=points.values(),box=stage.getBoundingClientRect();
      return {x:(a.x+b.x-box.left-box.right)/2,y:(a.y+b.y-box.top-box.bottom)/2,d:Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function begin(event){
      if(event.button!==0||points.size>=2)return;
      stage.setPointerCapture(event.pointerId);
      points.set(event.pointerId,{x:event.clientX,y:event.clientY});
      dy=dx=0;dialog.style.removeProperty("translate");
      if(points.size===2){
        pinch={...pair(),z,tx:x,ty:y};start=null;
      }else start={x:event.clientX,y:event.clientY,tx:x,ty:y,time:event.timeStamp};
    }
    function move(event){
      if(!points.has(event.pointerId))return;
      points.set(event.pointerId,{x:event.clientX,y:event.clientY});
      if(points.size===2){
        const p=pair();
        z=Math.min(6,Math.max(1,pinch.z*p.d/pinch.d));
        x=p.x-(pinch.x-pinch.tx)*z/pinch.z;
        y=p.y-(pinch.y-pinch.ty)*z/pinch.z;
        paint();return;
      }
      if(!start)return;
      const sx=event.clientX-start.x,sy=event.clientY-start.y;
      x=start.tx+sx;y=start.ty+sy;
      paint();
      dy=sy>Math.abs(sx)*1.15?Math.max(0,start.ty+sy-y):0;
      dx=z<=1.01&&Math.abs(sx)>Math.abs(sy)*1.3?sx:0;
      if(!reduced.matches)dialog.style.translate="0 "+dy+"px";
    }
    function end(event){
      if(!points.delete(event.pointerId))return;
      // Lifting either finger after a pinch must never dismiss the image.
      if(points.size){start=null;return}
      dialog.style.removeProperty("translate");
      if(event.type==="pointerup"&&start){
        const drop=event.clientY-start.y;
        if(dy>62||(drop>100&&drop>Math.abs(event.clientX-start.x)*1.4&&event.timeStamp-start.time<350))return dismiss();
        if(items.length>1&&Math.abs(dx)>42)show(dx<0?1:-1);
      }
      if(dy&&!reduced.matches)dialog.animate([{translate:"0 "+dy+"px"},{translate:"0 0"}],{duration:140});
      start=null;
    }
    stage.addEventListener("pointerdown",begin);
    stage.addEventListener("pointermove",move);
    for(const type of ["pointerup","pointercancel","lostpointercapture"])stage.addEventListener(type,end);
    stage.ondblclick=()=>{x=y=0;z=1;paint()};
    dialog.addEventListener("keydown",e=>{
      if(["ArrowLeft","ArrowRight"].includes(e.key)){
        e.preventDefault();show(e.key==="ArrowLeft"?-1:1);
      }
    });
    show(0);
    return true;
  }

  document.addEventListener("click",e=>{
    if(!enabled()||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const a=e.target.closest(".delivery-images a,.linked-photos a");
    if(a){
      const links=Array.from(a.parentElement.querySelectorAll("a:has(img)"));
      const items=links.map(link=>{
        const img=link.querySelector("img");
        return {label:img.alt,preview:img.src,full:img.src.replace("/ru-delivery/thumb/","/ru-delivery/original/")};
      });
      if(links.includes(a)&&photos(a,items,links.indexOf(a)))e.preventDefault();
    }
  },true);
  function photosFromPreview(img,entries,index){
    return photos(img,entries.map(([preview,label])=>({preview,label})),index);
  }
  window.CarSheet={enabled,open,drawing,photos};
})();
