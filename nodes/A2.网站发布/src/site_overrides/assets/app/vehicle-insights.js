// The phone sheet owns one scroll area. Its panels share the selected A0 record.
(() => {
  "use strict";
  const el=(tag,cls="",text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  };
  const find=(scope,selector)=>scope.querySelector(selector);
  const all=(scope,selector)=>Array.from(scope.querySelectorAll(selector));
  const reduced=matchMedia("(prefers-reduced-motion:reduce)");
  const round=value=>value.toLocaleString("zh-CN",{maximumFractionDigits:1});
  const fields=["lengthMm","widthMm","heightMm"];
  const distinct=values=>[...new Set(values.filter(Boolean))];
  function caption(record){
    return distinct([record.type,record.version,record.seats&&record.seats+" 座",record.cab,record.bed&&"货箱 "+record.bed]).join(" · ")||"标准配置";
  }

  function attach(dialog,trigger,{fit,format,preferredYear,tab,record}){
    const mobile=window.CarSheet?.enabled();
    dialog.classList.add("insights");
    dialog.insightEvents?.abort();
    const nav=find(dialog,".vehicle-detail-tabs");
    const tabs=all(nav,"button");
    const panel=key=>find(dialog,'[data-detail-panel="'+key+'"]');
    const vehicle=panel("vehicle"),comparison=panel("fitment"),report=panel("analysis");
    const history=find(vehicle,".detail-history");
    if(report&&history){
      const body=mobile?find(history,"[data-detail-history-body]"):el("div","evolution-report","正在读取车型演变…");
      if(mobile){
        history.className="detail-history evolution-report";
        history.replaceChildren(body);
        report.append(history);
      }else report.append(body);
      history.renderEvolution=context=>{
        evolution(body,context,preferredYear,record,fit);
        return mobile;
      };
      find(nav,"[data-detail-tab=analysis]").textContent="车型演变";
    }
    if(!mobile){
      const tools=el("div","info-actions");
      tools.append(find(dialog,".vehicle-other-actions"),find(dialog,"[data-detail-status]"));
      parameters(vehicle,trigger,fit,format);
      if(history)vehicle.append(history);
      vehicle.append(tools);
      return;
    }
    const controller=dialog.insightEvents=new AbortController();
    const signal=controller.signal;
    dialog.addEventListener("close",()=>controller.abort(),{once:true});
    const row=find(dialog,".detail-action-row");
    const extra=find(row,".vehicle-other-actions");
    const status=find(row,"[data-detail-status]");
    const foot=el("div","info-actions");
    const copy=el("div","vehicle-other-actions");
    copy.append(...all(extra,"button"));
    extra.remove();
    foot.append(copy,status);
    vehicle.append(foot);
    parameters(vehicle,trigger,fit,format);
    compact(comparison);
    const scroller=trigger?.closest?.(".record-content");
    const active=()=>tabs.findIndex(tab=>tab.getAttribute("aria-pressed")==="true");
    let previous=active();
    for(const [i,tab] of tabs.entries()){
      tab.addEventListener("click",()=>{
        if(previous===i)return;
        const current=panel(tab.dataset.detailTab);
        if(!reduced.matches)current.animate([
          {opacity:.45,transform:"translateX("+(i>previous?16:-16)+"px)"},
          {opacity:1,transform:"translateX(0)"}
        ],{duration:170,easing:"ease-out"});
        previous=i;
        // Keep the tabs and the active configuration visible even after a long report.
        if(scroller&&nav.getBoundingClientRect().top<scroller.getBoundingClientRect().top){
          scroller.scrollTop+=trigger.closest(".year-entry").getBoundingClientRect().top-scroller.getBoundingClientRect().top;
        }
      });
      tab.addEventListener("keydown",e=>{
        const next={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];
        if(next==null)return;
        e.preventDefault();
        const target=tabs[(next+tabs.length)%tabs.length];
        target.click();target.focus({preventScroll:true});
      });
    }
    if(tab!=="analysis" && active()!==1)tabs[1].click();
    // Vertical travel belongs to the sheet. Media keep their own horizontal swipes.
    let start;
    dialog.addEventListener("touchstart",e=>{
      start=e.touches.length===1&&!e.target.closest("select,input,textarea,.record-media,.linked-photos,.record-picture,.info-photo,.record-switch,.record-scatter-host")?e.touches[0]:null;
    },{passive:true,signal});
    dialog.addEventListener("touchcancel",()=>{start=null},{signal});
    dialog.addEventListener("touchend",e=>{
      if(!start||e.touches.length)return;
      const end=e.changedTouches[0],dx=end.clientX-start.clientX,dy=end.clientY-start.clientY;
      start=null;
      if(Math.abs(dx)<Math.max(40,Math.abs(dy)*1.35))return;
      if(e.cancelable)e.preventDefault();
      tabs[active()+(dx<0?1:-1)]?.click();
    },{passive:false,signal});
  }

  function parameters(panel,trigger,fit,format){
    const dimensions=find(panel,".vehicle-dimensions");
    const photos=find(panel,"[data-vehicle-photos]");
    const details=all(panel,".vehicle-detail-fields");
    const primary=details.at(-1);
    const labels={TYPE:"车身",YEAR:"年款",CAB:"驾驶室",BED:"货箱","BED-TYPE":"货箱类型","匹配车长-MM":"匹配车长 (mm)"};
    for(const list of details){
      for(const dt of all(list,"dt")){
        const title=dt.textContent;
        if(labels[title])dt.textContent=labels[title];
        const value=dt.nextElementSibling?.textContent.trim();
        if(!value||value==="—")dt.parentElement.remove();
      }
      if(!list.children.length)list.remove();
    }
    const match=el("div","info-match");
    match.append(el("span","","匹配尺码"),el("b","",window.SizeCodes?.label(fit.currentSize||fit.currentBand?.size,fit.market)||fit.currentSize||fit.currentBand?.size||"未匹配"));
    const delta=fit.currentBand?.delta;
    if(Number.isFinite(delta)){
      match.append(el("span","",(delta<0?"超出 ":"余量 ")+format.measurement(Math.abs(delta))+" "+format.unit));
    }
    dimensions.after(match);
    if(primary?.childElementCount)match.after(primary);
    // A configuration may have verified range photos even when the latest single
    // year has no product-center image. Reuse its proven gallery and date labels.
    function gallery(){
      const media=trigger?.rowGallery;
      if(!panel.isConnected||!media?.photos.length)return;
      const first=media.photos[0];
      const photo=el("button","info-photo");
      photo.type="button";
      const image=new Image();
      image.alt=media.name;
      image.onerror=()=>photo.remove();
      image.src=first.preview;
      const year=VehicleImages.yearLabel(first);
      photo.append(image,el("span","",year+" · "+media.photos.length+" 张"));
      photo.onclick=()=>media.open(photo);
      photos.before(photo);
    }
    if(trigger?.rowGallery)gallery();
    else trigger?.addEventListener("rowphotos",gallery,{once:true});
    for(const section of all(panel,":scope > .vehicle-detail-section:not([data-vehicle-photos],.detail-history)")){
      const title=find(section,"h3");
      if(!title)continue;
      if(section.querySelector(".detail-note:only-of-type")?.textContent==="暂无车形信息" && section.children.length===2){section.remove();continue}
      const note=el("div","info-shape");
      for(const item of all(section,".shape-reference-item")){
        const shape=el("div","info-silhouette");
        const svg=item.querySelector("svg");
        if(svg)shape.append(svg);
        const text=el("span");
        text.append(el("b","",find(item,"strong").textContent));
        const desc=find(item,"p")?.textContent;
        if(desc&&desc!=="暂无中文说明")text.append(el("small","",desc));
        shape.append(text);note.append(shape);
      }
      note.append(...all(section,".detail-note"));
      section.replaceWith(note);
    }
  }

  function compact(panel){
    const rule=find(panel,".detail-rule");
    if(rule){
      const fields=all(rule,"dt").flatMap(term=>{
        const key=term.textContent.trim(),value=term.nextElementSibling?.textContent.trim();
        return value&&value!=="—"&&!["长上限","规则ID","车型白名单"].includes(key)?[key+" "+value]:[];
      });
      const dimensions=all(rule,".size-reference-dims>div").map(e=>e.textContent.trim());
      const notes=distinct([...dimensions,...fields]);
      if(notes.length)rule.replaceWith(el("p","detail-note rule-note",notes.join(" · ")));
      else rule.remove();
    }
    // Keep the original fit zones, thresholds, x scale and marker positions.
    // Close up the whitespace between SVG rows and retain both text lines.
    const svg=find(panel,".fitment-detail-chart svg");
    if(!svg)return;
    const bands=all(svg,".fitment-detail-band");
    if(!bands.length||svg.viewBox.baseVal.height!==bands.length*72+34)return;
    const step=16;
    const shift=bands.length*step;
    const view=svg.viewBox.baseVal;
    view.height-=shift;
    for(const [i,band] of bands.entries()){
      band.setAttribute("transform","translate(0 "+(-step*i-4)+")");
    }
    for(const node of all(svg,":scope > g > text"))node.setAttribute("y",Number(node.getAttribute("y"))-shift);
    for(const node of all(svg,":scope > g > path")){
      node.setAttribute("d",node.getAttribute("d").replace(/V [\d.]+$/, "V "+(view.height-24)));
    }
  }
  // Aligned annual tracks. No averaging across different bodies or interpolating missing years.
  const NS="http://www.w3.org/2000/svg";
  function mark(tag,attributes){
    const shape=document.createElementNS(NS,tag);
    for(const [key,value] of Object.entries(attributes))shape.setAttribute(key,value);
    return shape;
  }
  function range(values){
    const nums=values.filter(Number.isFinite);
    return nums.length?[Math.min(...nums),Math.max(...nums)]:null;
  }
  function track(series,bars,band){
    const svg=mark("svg",{viewBox:"0 0 260 46",preserveAspectRatio:"none","aria-hidden":"true"});
    const extent=range([...series.flatMap(pair=>pair||[]),band?.lower,band?.upper]);
    if(!extent)return svg;
    const [min,max]=extent,step=260/series.length;
    const y=v=>bars?40-34*v/(max||1):max===min?23:39-31*(v-min)/(max-min);
    if(band){
      const top=y(band.upper),bottom=y(band.lower);
      svg.append(mark("rect",{x:0,y:top,width:260,height:bottom-top,class:"ev-size-band"}),
        mark("path",{d:`M0 ${top}H260 M0 ${bottom}H260`,class:"ev-limits","vector-effect":"non-scaling-stroke"}));
    }
    svg.append(mark("path",{d:"M0 40 H260",class:"ev-baseline"}));
    let prev=null;
    for(const [i,pair] of series.entries()){
      if(!pair){prev=null;continue}
      const x=step*i,x1=x+step;
      const hi=y(pair[1]),lo=y(pair[0]);
      if(bars){
        const pad=Math.min(step*.19,Math.max(0,(step-2)/2));
        svg.append(mark("rect",{x:x+pad,y:Math.min(hi,39),width:step-pad*2,height:Math.max(1,40-hi),rx:Math.min(2,step/4),class:"ev-bar"}));
      }else{
        if(hi!==lo)svg.append(mark("rect",{x,y:hi,width:step,height:lo-hi,class:"ev-band"}));
        const line=(level,last)=>"M"+x+" "+(last??level)+" V"+level+" H"+x1;
        const d=line(hi,prev?.hi)+(hi!==lo||prev?.lo!==prev?.hi?line(lo,prev?.lo):"");
        svg.append(mark("path",{d,class:"ev-line","vector-effect":"non-scaling-stroke"}));
      }
      prev={lo,hi};
    }
    return svg;
  }

  function evolution(host,{records,anchors,format,data,version,sales},preferredYear,record,fit){
    const groups=new Map();
    for(const r of records){
      if(!r.intervals.length)continue;
      const key=r.configurationKey;
      if(!groups.has(key))groups.set(key,{key,label:caption(r),records:[]});
      groups.get(key).records.push(r);
    }
    host.replaceChildren();
    if(!groups.size){host.textContent="这款车暂无可用的年款记录。";return}
    const configurations=[...groups.values()];
    const intervals=data.parseYearIntervals(record.year||record.values.YEAR,record.years).intervals;
    const covered=new Set(data.intervalYears(intervals));
    const sourceYears=records.filter(r=>anchors.has(r.recordKey)).flatMap(r=>data.intervalYears(r.intervals)).filter(y=>covered.has(y));
    let selected=Number(preferredYear)||Math.max(0,...sourceYears)||intervals.at(-1)?.endYear;
    let annual,unavailable=false;
    const bar=el("div","ev-head");
    const year=el("select","ev-year"),scope=el("select","ev-scope");
    year.setAttribute("aria-label","查看年款");
    scope.setAttribute("aria-label","演变配置");
    scope.add(new Option("全部配置",""));
    configurations.forEach((g,i)=>scope.add(new Option(g.label,String(i))));
    bar.append(year);
    if(configurations.length>1)bar.append(scope);
    else bar.append(el("span","ev-caption",configurations[0].label));
    const plot=el("div","ev-plot"),detail=el("div","ev-snapshot"),notes=el("p","ev-notes");
    const bounds=el("div","ev-bounds");
    const dates=el("div","ev-dates");
    dates.append(el("span","","记录年款"),el("b","",record.year||record.values.YEAR||"待核"));
    const length=el("div","ev-length-range");
    const band=fit.currentBand;
    length.append(el("span","",(window.SizeCodes?.label(fit.currentSize||band?.size,fit.market)||fit.currentSize||band?.size||"未匹配")+" · 尺码长度"),
      el("b","",band ? [band.lower,band.upper].map(format.measurement).join("–")+" "+format.unit : "暂无明确范围"));
    bounds.append(dates,length);
    const slider=el("input","ev-slider");
    slider.type="range";
    slider.step="1";
    slider.setAttribute("aria-label","滑动查看年款");
    const output=el("output","ev-cursor");
    const control=el("div","ev-control");
    const rail=el("div","ev-rail");
    control.append(output,rail);
    host.append(bounds,bar,plot,detail,notes);
    const unit=format.unit.toLowerCase();
    const metrics=[
      ["预估销量","辆","sales"],["市场潜力","分","potential"],
      ["车长",unit,"lengthMm"],["车宽",unit,"widthMm"],["车高",unit,"heightMm"]
    ];
    function render(){
      if(!host.isConnected)return;
      const chosen=scope.value===""?configurations:[configurations[Number(scope.value)]];
      const rows=chosen.flatMap(g=>g.records);
      const byYear=new Map();
      for(const row of rows)for(const y of data.intervalYears(row.intervals)){
        if(!byYear.has(y))byYear.set(y,[]);
        byYear.get(y).push(row);
      }
      const years=[...byYear.keys()].sort((a,b)=>a-b);
      if(!years.length){host.textContent="暂无可展示的年款。";return}
      const start=Math.min(years[0],intervals[0]?.startYear??Infinity);
      const end=Math.max(years.at(-1),intervals.at(-1)?.endYear??-Infinity);
      selected=Math.max(start,Math.min(end,selected||years.at(-1)));
      const timeline=Array.from({length:end-start+1},(_,i)=>i+start);
      year.replaceChildren(...timeline.slice().reverse().map(y=>new Option(y+" 年"+(byYear.has(y)?"":" · 暂无记录"),String(y))));
      slider.min=start;
      slider.max=end;
      slider.disabled=start===end;
      const segments=intervals.map(({startYear,endYear})=>{
        const span=el("i","ev-period");
        span.style.left=(startYear-start)*100/timeline.length+"%";
        span.style.width=(endYear-startYear+1)*100/timeline.length+"%";
        return span;
      });
      const salesTotals=annual?.supported?data.aggregateSales(chosen,annual.records).totals:null;
      const scores=data.aggregatePotential(chosen).totals;
      const values=(key,y)=>{
        if(key==="sales"){
          const item=salesTotals?.get(y);
          if(!item||item.missing===item.atomIds.length)return null;
          return [item.known,item.known];
        }
        if(key==="potential"){
          const v=scores.get(y)?.known;
          return Number.isFinite(v)?[v,v]:null;
        }
        return range((byYear.get(y)||[]).map(r=>r[key]));
      };
      const tracks=[];
      plot.querySelectorAll(".ev-track,.ev-years").forEach(node=>node.remove());
      plot.style.setProperty("--year-span",100/timeline.length+"%");
      rail.querySelectorAll(".ev-period").forEach(node=>node.remove());
      rail.prepend(...segments);
      if(!control.parentNode){rail.append(slider);plot.append(control)}
      for(const [name,label,key] of metrics){
        const series=timeline.map(y=>values(key,y));
        if(!series.some(Boolean))continue;
        const line=el("div","ev-track ev-"+key);
        const legend=el("div","ev-key");
        const value=el("strong");
        legend.append(el("span","",name+" · "+label),value);
        const graph=el("div","ev-graph");
        graph.append(...segments.map(node=>node.cloneNode()),track(series,key==="sales",key==="lengthMm"?band:null));
        line.append(legend,graph);
        plot.insertBefore(line,control);
        tracks.push({key,value,series});
        graph.onclick=event=>{
          const rect=graph.getBoundingClientRect();
          const index=Math.floor((event.clientX-rect.left)*timeline.length/rect.width);
          const target=start+Math.min(timeline.length-1,Math.max(index,0));
          selected=target;
          highlight();
        };
      }
      const labels=el("div","ev-years");
      for(const y of [start,...(end-start>7?[Math.round((start+end)/2)]:[]),...(start!==end?[end]:[])])labels.append(el("span","",String(y)));
      if(tracks.length)plot.append(labels);
      function highlight(){
        year.value=String(selected);
        const index=selected-start;
        plot.style.setProperty("--year-x",(index+.5)*100/timeline.length+"%");
        slider.value=String(selected);
        const inRange=covered.has(selected);
        const state=covered.size ? (inRange ? "范围内" : "范围外") : "";
        output.value=selected+" 年"+(state?" · "+state:"");
        slider.setAttribute("aria-valuetext",output.value);
        output.classList.toggle("outside",!inRange);
        const partial=salesTotals?.get(selected)?.missing;
        const shown=byYear.get(selected)||[];
        for(const {key,value,series} of tracks){
          const pair=series[index];
          const measure=fields.includes(key)?format.measurement:round;
          value.textContent=pair?distinct(pair.map(measure)).join("–")+(key==="sales"&&partial?"*":""):"—";
        }
        detail.replaceChildren();
        const heading=el("div","ev-detail-title");
        heading.append(el("b","",selected+" 年 · "+shown.length+" 条配置"),el("span","","长 × 宽 × 高 · "+unit));
        detail.append(heading);
        if(!shown.length)detail.append(el("p","ev-notes","该年暂无所选配置的尺寸记录。"));
        for(const r of shown){
          const item=el("div","ev-item");
          if(inRange && anchors.has(r.recordKey))item.classList.add("is-anchor");
          const show=value=>window.SizeCodes?.label(value,r.region)||value;
          const size=r.sizeMeaning==="shipping"&&r.sizeValue?"发货 "+show(r.sizeValue):show(r.matchedSize||r.sizeValue)||"—";
          item.append(el("span","",caption(r)),el("strong","",size),
            el("small","",fields.map(k=>Number.isFinite(r[k])?format.measurement(r[k]):"—").join(" × ")));
          const code=r.matchedSize||r.sizeValue;
          const scope=r.sizeMeaning==="shipping"&&!r.matchedSize?"TM":r.region;
          const links=window.FitLinks?.resources(code,scope);
          if(links){
            const toggle=el("button","ev-resources",size+" ▾");
            toggle.type="button";
            toggle.setAttribute("aria-expanded","false");
            toggle.setAttribute("aria-label",size+" · 查看版型图、套车效果和更改日志");
            item.querySelector("strong").replaceWith(toggle);
            toggle.onclick=()=>{
              const open=toggle.getAttribute("aria-expanded")==="true";
              if(open)item.querySelector(".size-resources").remove();
              else item.insertAdjacentHTML("beforeend",links);
              toggle.setAttribute("aria-expanded",String(!open));
            };
          }
          detail.append(item);
        }
        const hints=[];
        if(!tracks.length)hints.push("该配置暂无可绘制的数值。");
        if(!annual&&!unavailable)hints.push("正在读取年度销量…");
        if(unavailable)hints.push("年度销量暂不可用。");
        if(partial&&values("sales",selected))hints.push("* 销量仅含有数据的配置。");
        if(scores.size)hints.push("潜力按覆盖当年的记录计分，跨年不累加。");
        if(chosen.length>1)hints.push("尺寸范围包含当年各配置。");
        notes.textContent=hints.join("");
        notes.hidden=!hints.length;
      }
      year.onchange=()=>{selected=Number(year.value);highlight()};
      slider.oninput=()=>{selected=slider.valueAsNumber;highlight()};
      highlight();
    }
    scope.onchange=render;
    render();
    // Annual sales come from year-level records. Never spread an interval total over years.
    Promise.resolve().then(sales).then(response=>{
      if(response?.supported && version && response.origin?.a0_version!==version)unavailable=true;
      else annual=response||{supported:false};
    }).catch(()=>{unavailable=true}).then(render);
  }
  window.VehicleInsights={attach};
})();
