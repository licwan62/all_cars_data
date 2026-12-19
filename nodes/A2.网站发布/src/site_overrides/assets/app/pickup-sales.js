'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const split = value => String(value || '未登记').split('/').map(s=>s.trim());
const bedName = b => Number(b) ? String(Number(b)) : b;
const units = records => records.reduce((sum,r)=>sum+r.units,0);
const spec = r => r.category && r.category!=='皮卡' ? (r.fitment || r.model) : r.cab && r.bed ? r.cab+' · '+(r.bedType?r.bedType+' ':'')+r.bed.replaceAll('/','–')+' ft' : '未登记规格';
// Cab families follow the sales configuration; GM Double Cab is an extended cab.
function cabFamily(model,cab){
  if(cab==='Regular')return '单排';
  if(['Extended','SuperCab','Access','XtraCab','King','Club'].includes(cab))return '加长';
  if(cab==='Double' && /^(GMC|Chevrolet) /.test(model))return '加长';
  if(cab==='Quad' && model.startsWith('Ram '))return '加长';
  return ['Crew','SuperCrew','Double','CrewMax','Mega','Quad'].includes(cab)?'双排':'未标注';
}
const tones={'单排':'var(--chart-blue)','加长':'var(--chart-teal)','双排':'var(--chart-purple)',
  '跨排型':'var(--chart-ochre)','未标注':'var(--chart-gray)'};
function segmentFamily(r){
  const names=new Set(r.cabs.map(c=>cabFamily(r.model,c)));
  return names.size>1?'跨排型':[...names][0];
}
let data, groups=[], page=0, scope='all', category='皮卡', restore, dates, definition=[];
const pageSize=25;
const mobile=matchMedia('(max-width:768px)');
let cardObserver;
let draftSnapshot;

let highlightedFamily='';
function highlightFamily(family){
  highlightedFamily=family;
  for(const button of $('legend').children)
    button.setAttribute('aria-pressed',String(button.value===family));
  $('ranking').classList.toggle('highlighting',Boolean(family));
  for(const segment of $('ranking').querySelectorAll('.seg'))
    segment.classList.toggle('highlighted',segment.dataset.family===family);
}
$('legend').onclick=event=>{
  const key=event.target.closest('button');
  if(key)highlightFamily(key.value===highlightedFamily?'':key.value);
};
function years(text) {
  return [...String(text).matchAll(/(\d{4})(?:\s*[-–]\s*(\d{4}))?/g)].map(m=>[+m[1],+(m[2]||m[1])]);
}
function prepare(r) {
  return {...r,cabs:split(r.cab),beds:split(r.bed).map(bedName),intervals:years(r.years)};
}
function checked(id) {
  return [...$(id).querySelectorAll('input:checked')].map(el=>el.value);
}
function picker(id, items) {
  const region=$(id).querySelector('div');
  region.innerHTML='<button type="button" class="all" aria-pressed="true">全部</button>'+items.map(([value,label])=>
    '<label><input type="checkbox" value="'+esc(value)+'"><span>'+esc(label)+'</span></label>').join('');
  region.querySelector('button').onclick=()=>{region.querySelectorAll('input').forEach(el=>el.checked=false);
    if(id==='bed')$('minFt').value=$('maxFt').value='';filtersChanged();};
}
function chosen(grain){return document.querySelector('input[name="'+grain+'"]:checked').value;}
function filters(){
  return {families:checked('family'),cabs:checked('cab'),boxes:checked('box'),beds:checked('bed'),
    lo:$('minFt').value===''?0:Number($('minFt').value),hi:$('maxFt').value===''?Infinity:Number($('maxFt').value)};
}
function matchedCabs(r,f){
  return r.cabs.filter(c=>(!f.families.length||f.families.includes(cabFamily(r.model,c))) && (!f.cabs.length||f.cabs.includes(c)));
}
function matchedBeds(r,f){
  if(f.boxes.length&&!f.boxes.includes(r.bedType||'未标类别'))return [];
  const numeric=r.beds.map(Number);
  const isRange=numeric.length>1 && numeric.every(Number.isFinite);
  if(isRange && f.beds.length)return f.beds.filter(b=>+b>=Math.min(...numeric)&&+b<=Math.max(...numeric)&&+b>=f.lo&&+b<=f.hi);
  const inside=r.beds.filter(b=>(!f.beds.length||f.beds.includes(b)) && ((!f.lo && f.hi===Infinity)||(+b>=f.lo&&+b<=f.hi)));
  if(!inside.length && isRange && Math.max(...numeric)>=f.lo && Math.min(...numeric)<=f.hi)return [String(f.lo)];
  return inside;
}
const chartDimensions={
  '品牌':r=>r.make||r.model.match(/^(?:Land Rover|Alfa Romeo|Aston Martin|AM General|Rolls Royce|Great Wall|\S+)/i)?.[0],
  '车型':r=>r.model,
  'Cab':r=>r.cab,
  'Bed':r=>r.bed?r.beds.join('–')+' ft':''
};
const pieColors=['var(--chart-blue)','var(--chart-orange)','var(--chart-teal)','var(--chart-purple)',
  'var(--chart-ochre)','var(--chart-rose)','var(--chart-gray)'];
function bedBars(entries,title){
  // A range stays one sales bucket. For equal starts, show the shorter range first.
  function bounds(label){
    const lengths=label.match(/\d+(?:\.\d+)?/g)?.map(Number)||[];
    return lengths.length?[Math.min(...lengths),Math.max(...lengths)]:[Infinity,Infinity];
  }
  entries.sort(([a],[b])=>{
    const [startA,endA]=bounds(a),[startB,endB]=bounds(b);
    return startA-startB||endA-endB||a.localeCompare(b);
  });
  const max=Math.max(...entries.map(([,n])=>n));
  const rows=entries.map(([label,n])=>'<li><span>'+esc(label)+'</span><span class="bed-track" aria-hidden="true"><i style="width:'+
    (100*n/max)+'%"></i></span><b>'+n+' 件</b></li>').join('');
  return '<figure class="pie-card">'+title+'<ul class="bed-bars" aria-label="货箱长度从短到长，条长表示销量" tabindex="0">'+rows+'</ul></figure>';
}
function salesChart(name,records){
  const applicable=category==='皮卡'||!['Cab','Bed'].includes(name);
  const amounts=new Map();
  if(applicable)for(const record of records){
    const label=chartDimensions[name](record)||'未登记';
    amounts.set(label,(amounts.get(label)||0)+record.units);
  }
  const entries=[...amounts].filter(([,n])=>n>0);
  const total=entries.reduce((sum,[,n])=>sum+n,0);
  const title='<h3>'+name+'<small>'+total+' 件</small></h3>';
  if(!total)return '<figure class="pie-card">'+title+'<p>'+(applicable?'暂无可计入销量':'该车类不适用')+'</p></figure>';
  if(name==='Bed')return bedBars(entries,title);
  entries.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const slices=entries.slice(0,6);
  const rest=entries.slice(6);
  if(rest.length)slices.push(['其他（'+rest.length+' 项）',rest.reduce((sum,[,n])=>sum+n,0)]);
  let accumulated=0;
  const stops=slices.map(([,n],i)=>{
    const start=100*accumulated/total;
    accumulated+=n;
    const end=100*accumulated/total;
    // Keep the separator narrower than a quarter of even the smallest slice.
    const edge=end-(slices.length>1?Math.min(.5,(end-start)/4):0);
    return pieColors[i]+' '+start+'% '+edge+'%, var(--t-panel,white) '+edge+'% '+end+'%';
  });
  function legendItem([label,n],i){
    return '<li><i aria-hidden="true" style="background:'+pieColors[i]+'"></i><span>'+esc(label)+
      '</span><b>'+n+' 件</b><small>'+(100*n/total).toFixed(1)+'%</small></li>';
  }
  const more=rest.length?'<details class="pie-more"><summary>查看其他 '+rest.length+' 项</summary><ul>'+
    rest.map(item=>legendItem(item,6)).join('')+'</ul></details>':'';
  return '<figure class="pie-card">'+title+'<div class="pie-layout"><div class="pie-disc" aria-hidden="true" style="background:conic-gradient('+
    stops.join(',')+')"></div><div class="pie-legend" tabindex="0" role="region" aria-label="'+name+'销量图例"><ul>'+slices.map(legendItem).join('')+'</ul>'+more+'</div></div></figure>';
}
function update() {
  page=0;
  const pickup=category==='皮卡';
  const f=pickup?filters():{families:[],cabs:[],boxes:[],beds:[],lo:0,hi:Infinity},year=+$('year').value;
  for(const id of ['grain','cab','bed','box','family'])$(id).hidden=!pickup;
  $('composition').textContent=pickup?'规格销量构成':'车身 / 适配规格';
  $('lastCol').textContent=pickup?'组合引用':'参考尺码';
  for(const id of ['cab','bed','box','family'])$(id).querySelector('button').setAttribute('aria-pressed',String(!checked(id).length && (id!=='bed'||(!f.lo&&f.hi===Infinity))));
  const grain=pickup?chosen('grain'):'Model', byCab=grain.includes('Cab'), byBed=grain.includes('Bed');
  $('level').hidden=grain==='Model';
  const activeCount=Number(Boolean(year))+(pickup?f.families.length+f.cabs.length+f.boxes.length+f.beds.length+Number(grain!=='Model')+Number(Boolean(f.lo))+Number(f.hi!==Infinity):0);
  $('openFilters').textContent=activeCount?'筛选（'+activeCount+'）':'筛选';
  const query=$('search').value.trim().toLowerCase();
  const familyLevel=chosen('level')==='family';
  const byKey=new Map();
  function assign(r, type) {
    if(r.category!==category)return;
    if(!r.model.toLowerCase().includes(query))return;
    if(year && !r.intervals.some(([lo,hi])=>lo<=year && year<=hi))return;
    const cs=matchedCabs(r,f);
    const bs=matchedBeds(r,f);
    if(!cs.length||!bs.length)return;
    const coarse=pickup && familyLevel;
    const cabKeys=[...new Set(cs.map(c=>coarse?cabFamily(r.model,c):c))];
    const bedKeys=coarse?[r.bedType||'未标类别']:bs;
    for(const c of byCab?cabKeys:[''])for(const b of byBed?bedKeys:['']){
      const label=[r.model,c,b && (Number(b)?b+' ft':b)].filter(Boolean).join(' · ');
      if(!byKey.has(label))byKey.set(label,{label,model:r.model,c,b,sales:[],refs:[],listings:false,seen:false,bodies:new Set(),sizes:new Set(),configs:new Map(),families:new Set()});
      const g=byKey.get(label);
      if(pickup)for(const cab of cs)g.families.add(cabFamily(r.model,cab));
      if(!pickup){if(r.body)g.bodies.add(r.body);if(r.size)g.sizes.add(r.size);if(type==='catalog')g.configs.set(r.id,r);}
      const complete=cs.length===r.cabs.length && r.beds.every(b=>bs.includes(b)) && !(r.beds.length>1 && f.beds.length) &&
        (!c || cabKeys.length===1) && (!b || coarse || r.beds.length===1) &&
        (!year || r.intervals.every(([lo,hi])=>lo===year && hi===year));
      if(type==='listing' && complete)g.listings=true;
      if(type==='sale'){
        (complete?g.sales:g.refs).push(r);
        if(r.units>0)g.seen=true;
      }
    }
  }
  definition.forEach(r=>assign(r,r.type));
  const start=$('start').value,end=$('end').value;
  const valid=(!start||!end||start<=end) && f.lo>=0 && f.lo<=f.hi;
  if(valid)data.sales.filter(r=>(!start||r.day>=start)&&(!end||r.day<=end)).forEach(r=>assign(r,'sale'));
  groups=valid?[...byKey.values()].filter(g=>scope==='all'||g.seen):[];
  for(const g of groups){
    g.count=units(g.sales);g.reference=units(g.refs);g.segments=new Map();
    for(const r of g.sales){
      const label=spec(r);
      if(!g.segments.has(label))g.segments.set(label,{n:0,family:segmentFamily(r)});
      g.segments.get(label).n+=r.units;
    }
  }
  groups.sort((a,b)=>Number(a.model==='待匹配')-Number(b.model==='待匹配')||b.count-a.count||b.reference-a.reference||a.label.localeCompare(b.label));
  const present=new Set(groups.flatMap(g=>[...g.segments.values()].map(seg=>seg.family)));
  const entries=Object.entries(tones).filter(([label])=>present.has(label));
  $('legend').hidden=!pickup;
  if(!pickup || !present.has(highlightedFamily))highlightedFamily='';
  $('legend').innerHTML=entries.map(([s,color])=>'<button type="button" class="key" value="'+esc(s)+'" title="突出显示'+esc(s)+'"><i class="swatch" style="background:'+color+'"></i>'+esc(s)+'</button>').join('');
  $('status').textContent=valid?groups.filter(g=>g.model!=='待匹配').length+' 个结果 · 已归属 '+groups.filter(g=>g.model!=='待匹配').reduce((s,g)=>s+g.count,0)+' 件 · 待匹配 '+groups.filter(g=>g.model==='待匹配').reduce((s,g)=>s+g.count,0)+' 件':(f.lo<0||f.lo>f.hi?'货箱长度范围无效':'起始日期须早于或等于截止日期');
  if(valid && !data.sales.some(r=>r.category===category))$('status').textContent=groups.length+' 个车型 · 当前尚无该类销售明细';
  const chartSales=groups.filter(g=>g.model!=='待匹配').flatMap(g=>g.sales);
  $('overviewCharts').innerHTML=Object.keys(chartDimensions).map(name=>salesChart(name,chartSales)).join('');
  render();
}
function cardHTML(g,index){
  const tag=(label,family)=>family
    ? '<span class="card-tag card-family" style="--family-tone:'+tones[family]+'">'+esc(label)+'</span>'
    : '<span class="card-tag">'+esc(label)+'</span>';
  const tags=[];
  if(category==='皮卡'){
    const sales=new Map();
    for(const {n,family} of g.segments.values())sales.set(family,(sales.get(family)||0)+n);
    if(sales.size){
      for(const [family,n] of sales)tags.push(tag(family+' '+n+' 件',family));
    }else{
      for(const family of g.families)tags.push(tag(family,family));
    }
    if(g.c&&!g.families.has(g.c))tags.push(tag(g.c));
    if(g.b)tags.push(tag(Number(g.b)?g.b+' ft':g.b));
    if(g.reference)tags.push(tag('组合引用 '+g.reference+' 件'));
  }else{
    for(const body of g.bodies)tags.push(tag(body));
    for(const size of g.sizes)tags.push(tag('尺码 '+size));
  }
  const count=metric(g);
  return '<button type="button" class="sales-card" data-index="'+index+'"><span class="card-rank">'+(index+1)+
    '</span><strong class="card-model">'+esc(g.model)+'</strong><span class="card-count">'+esc(count)+(typeof count==='number'?' 件':'')+
    '</span>'+(tags.length?'<span class="card-tags">'+tags.join('')+'</span>':'')+'</button>';
}
function renderCards(){
  const cards=$('cards');
  if(groups.length<=50){
    cards.innerHTML=groups.map(cardHTML).join('')||'当前条件没有匹配记录';
    return;
  }
  // Keep variable-height rows together in small blocks, retaining their measured height off screen.
  const blockSize=12;
  const observer=new IntersectionObserver(entries=>{
    if(observer!==cardObserver)return;
    for(const {target,isIntersecting} of entries){
      const first=Number(target.dataset.first);
      if(isIntersecting&&!target.childElementCount){
        target.style.height='auto';
        target.innerHTML=groups.slice(first,first+blockSize).map((g,i)=>cardHTML(g,first+i)).join('');
      }else if(!isIntersecting&&target.childElementCount&&!target.contains(document.activeElement)&&!target.contains(restore)){
        target.style.height=target.offsetHeight+'px';
        target.replaceChildren();
      }
    }
  },{rootMargin:'700px'});
  cardObserver=observer;
  for(let i=0;i<groups.length;i+=blockSize){
    const block=document.createElement('div');
    block.dataset.first=i;
    block.style.height=Math.min(blockSize,groups.length-i)*76+'px';
    cards.append(block);observer.observe(block);
  }
}
function render(){
  cardObserver?.disconnect();cardObserver=null;
  $('cards').replaceChildren();
  if(mobile.matches){
    $('ranking').replaceChildren();
    renderCards();
    return;
  }
  const start=page*pageSize, max=Math.max(1,...groups.map(g=>g.count));
  $('ranking').innerHTML=groups.slice(start,start+pageSize).map((g,i)=>{
    const bars=[...g.segments].map(([s,{n,family}])=>{
      const message=s+' ｜ '+n+' 件 · '+(100*n/g.count).toFixed(1)+'%';
      const color=tones[family];
      return '<span class="seg" data-family="'+esc(family)+'" data-tip="'+esc(message)+'" style="background:'+color+';width:'+100*n/max+'%"><b>'+esc(s)+'</b></span>';
    }).join('');
    return '<tr tabindex="0" data-index="'+(start+i)+'"><td>'+(start+i+1)+'</td><td>'+esc(g.label)+'</td><td class="num">'+metric(g)+'</td>'+(category==='皮卡'?'<td class="chart"><div class="bar">'+bars+'</div></td><td class="num ref">'+(g.reference||'—')+'</td>':'<td>'+esc([...g.bodies].join(' / ')||'—')+'</td><td class="num ref">'+esc([...g.sizes].join(' / ')||'—')+'</td>')+'</tr>';
  }).join('')||'<tr><td colspan="5">当前条件没有匹配记录</td></tr>';
  highlightFamily(highlightedFamily);
  layoutColumns();
  $('range').textContent=groups.length?(start+1)+'–'+Math.min(start+pageSize,groups.length)+' / '+groups.length:'0 个结果';
  $('prev').disabled=!page;$('next').disabled=start+pageSize>=groups.length;
}
function fitLabels(){
  const labels=[...$('ranking').querySelectorAll('.seg b')];
  if(!labels.length)return;
  measure.font=getComputedStyle(labels[0]).font || '600 11px system-ui';
  const widths=labels.map(label=>label.parentElement.clientWidth);
  labels.forEach((label,i)=>{
    const full=label.dataset.full ||= label.textContent;
    let text=full;
    if(measure.measureText(full).width+8>widths[i]){
      text=full.replace(/Regular/g,'Reg').replace(/Extended/g,'Ext').replace(/SuperCrew/g,'SCrew')
        .replace(/SuperCab/g,'SCab').replace(/ · (?:LB |SB )?/,' ').replace(/\.0(?= ft)/g,'').replace(' ft','′');
    }
    if(label.textContent!==text)label.textContent=text;
    label.style.visibility=measure.measureText(text).width+6<=widths[i]?'visible':'hidden';
  });
}
// Allocate the space above each column's minimum, leaving the balance to the chart.
const table=$('salesTable'), scrollArea=table.parentElement;
const columns=[...table.querySelectorAll('col')], headers=[...table.tHead.rows[0].cells];
const minimum=[42,116,104,180,86];
const minimumWidth=minimum.reduce((a,b)=>a+b,0);
const minTableWidth=620;
table.style.minWidth=minTableWidth+'px';
const measure=document.createElement('canvas').getContext('2d');
let manualShares=null, columnWidths=[];
function layoutColumns(){
  if(mobile.matches)return;
  const width=Math.max(minTableWidth,scrollArea.clientWidth), spare=width-minimumWidth;
  let widths;
  if(manualShares){
    widths=minimum.map((min,i)=>min+manualShares[i]*spare);
  }else{
    measure.font=getComputedStyle($('ranking')).font || '14px system-ui';
    const rows=[...$('ranking').querySelectorAll('tr[data-index]')];
    const contentWidth=i=>Math.ceil(Math.max(0,...rows.map(row=>measure.measureText(row.cells[i].textContent).width)))+24;
    widths=minimum.slice();
    widths[0]=Math.max(minimum[0],contentWidth(0));
    widths[1]=Math.max(minimum[1],Math.min(contentWidth(1),width*.28));
    widths[4]=Math.max(minimum[4],Math.min(contentWidth(4),width*.16));
    // On narrow screens keep the chart at least as wide as the model column.
    const extra=widths.reduce((sum,n,i)=>sum+n-minimum[i],0);
    const scale=extra?Math.min(1,spare/extra):1;
    widths=widths.map((n,i)=>minimum[i]+(n-minimum[i])*scale);
    widths[3]+=width-widths.reduce((sum,n)=>sum+n,0);
  }
  columnWidths=widths;
  columns.forEach((col,i)=>col.style.width=widths[i]+'px');
  headers.slice(0,-1).forEach((th,i)=>{
    const grip=th.querySelector('.grip');
    grip.setAttribute('aria-valuemin',minimum[i]);
    const partner=i===3?4:3;
    grip.setAttribute('aria-valuemax',Math.round(widths[i]+widths[partner]-minimum[partner]));
    grip.setAttribute('aria-valuenow',Math.round(widths[i]));
  });
  $('autoWidth').hidden=!manualShares;
  fitLabels();
}
function resizePair(i,start,delta){
  const spare=start.reduce((a,b)=>a+b,0)-minimumWidth;
  if(spare<1)return;
  const partner=i===3?4:3;
  const change=Math.max(minimum[i]-start[i],Math.min(start[partner]-minimum[partner],delta));
  if(!change && !manualShares)return;
  const widths=start.slice();
  widths[i]+=change;
  widths[partner]-=change;
  manualShares=widths.map((n,j)=>(n-minimum[j])/spare);
  layoutColumns();
}
function resetWidths(){manualShares=null;layoutColumns();}
$('autoWidth').onclick=()=>{resetWidths();headers[1].querySelector('.grip').focus();};
headers.slice(0,-1).forEach((th,i)=>{
  const grip=document.createElement('span');
  grip.className='grip';
  grip.tabIndex=0;
  grip.setAttribute('role','separator');
  grip.setAttribute('aria-orientation','vertical');
  grip.setAttribute('aria-label','调整第'+(i+1)+'列宽度');
  grip.title='拖动或按左右键调整列宽，双击恢复自动列宽';
  th.append(grip);
  let drag;
  grip.onpointerdown=e=>{
    if(e.button!==0 || !e.isPrimary)return;
    drag={x:e.clientX,widths:columnWidths.slice(),id:e.pointerId};
    grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove=e=>{if(drag?.id===e.pointerId)resizePair(i,drag.widths,e.clientX-drag.x);};
  grip.onlostpointercapture=()=>{drag=null;};
  grip.ondblclick=resetWidths;
  grip.onkeydown=e=>{
    if(e.key!=='ArrowLeft' && e.key!=='ArrowRight')return;
    e.preventDefault();
    resizePair(i,columnWidths,e.key==='ArrowLeft'?-12:12);
  };
});
let measuredWidth=-1;
new ResizeObserver(()=>{
  if(measuredWidth===scrollArea.clientWidth)return;
  measuredWidth=scrollArea.clientWidth;
  layoutColumns();
}).observe(scrollArea);
function metric(g){return g.sales.length||g.listings?g.count:(g.reference?'无独立销量':'未关联');}
function trendSpec(record){
  const bed=record.bed?record.beds.join('–')+' ft':'货箱未登记';
  return [record.cab||'驾驶室未登记',record.bedType,bed].filter(Boolean).join(' · ');
}
function renderDailyTrend(records,initialSpecs){
  const chart=$('dailyTrend');
  const heading='<figcaption><strong>销量趋势</strong>';
  if(!records.length){
    chart.innerHTML=heading+'</figcaption><p>当前选区暂无可计入销量</p>';
    return;
  }
  const byDay=new Map(),bySpec=new Map(),byBedType=new Map();
  const bedNames={LB:'Long Bed',SB:'Short Bed'};
  function addSale(map,key,record){
    if(!map.has(key))map.set(key,{label:key,cab:record.cab||'驾驶室未登记',total:0,days:new Map()});
    const series=map.get(key);
    series.total+=record.units;
    series.days.set(record.day,(series.days.get(record.day)||0)+record.units);
  }
  for(const r of records){
    byDay.set(r.day,(byDay.get(r.day)||0)+r.units);
    if(category!=='皮卡')continue;
    addSale(bySpec,trendSpec(r),r);
    addSale(byBedType,bedNames[r.bedType]||'未标明箱型',r);
  }
  const branches=[...bySpec.values()].sort((a,b)=>b.total-a.total||a.label.localeCompare(b.label));
  const bedGroups=['Long Bed','Short Bed','未标明箱型'].filter(k=>byBedType.has(k)).map(k=>byBedType.get(k));
  const allSeries=[...branches,...bedGroups],modelTotal=units(records);
  // Use UTC for calendar arithmetic; only plot days covered by the sales data.
  const first=Date.parse(($('start').value>dates[0]?$('start').value:dates[0])+'T00:00:00Z');
  const end=$('end').value;
  const last=Date.parse((end&&end<dates[1]?end:dates[1])+'T00:00:00Z');
  const dayMs=86400000;
  const values=[];
  for(let t=first;t<=last;t+=dayMs){
    const day=new Date(t).toISOString().slice(0,10);
    values.push({day,count:byDay.get(day)||0});
  }
  const peak=Math.max(1,...byDay.values()), final=values.length-1;
  const x=i=>final?100*i/final:50;
  const y=i=>100-100*values[i].count/peak;
  function points(getCount){
    const coordinate=i=>100-100*getCount(values[i])/peak;
    if(!final)return '48,'+coordinate(0)+' 52,'+coordinate(0);
    return values.map((_,i)=>x(i)+','+coordinate(i)).join(' ');
  }
  const lines=[],keys=[],bedKeys=[],cabColumns=new Map();
  const grouped=branches.length>=5;
  const patterns=['5 3','2 2','8 3 2 3'];
  const bedColors={'Long Bed':'var(--chart-purple)','Short Bed':'var(--chart-teal)','未标明箱型':'var(--chart-gray)'};
  allSeries.forEach((branch,index)=>{
    const isBed=index>=branches.length;
    const color=isBed?bedColors[branch.label]:pieColors[1+index%(pieColors.length-1)];
    const dash=isBed?'10 2':patterns[Math.floor(index/(pieColors.length-1))%patterns.length];
    const visible=!isBed&&(initialSpecs?initialSpecs.has(branch.label):index<2);
    lines.push('<polyline class="'+(isBed?'bed-type-line':'spec-line')+'" data-series="'+index+'" style="stroke:'+color+'" stroke-dasharray="'+dash+
      '" visibility="'+(visible?'visible':'hidden')+'" points="'+points(v=>branch.days.get(v.day)||0)+
      '" fill="none" vector-effect="non-scaling-stroke"/>');
    const label=grouped&&!isBed?branch.label.slice(branch.cab.length+3):branch.label;
    const button='<button type="button" class="trend-key" data-series="'+index+'" aria-pressed="'+visible+
      '" aria-label="'+esc(branch.label)+'" style="--series-color:'+color+'"><span>'+esc(label)+'</span><small>'+branch.total+' 件</small></button>';
    if(isBed){bedKeys.push(button);return}
    if(grouped){
      if(!cabColumns.has(branch.cab))cabColumns.set(branch.cab,[]);
      cabColumns.get(branch.cab).push(button);
    }else keys.push(button);
  });
  const keyList=grouped?[...cabColumns].map(([cab,items])=>
    '<fieldset><legend>'+esc(cab)+'</legend>'+items.join('')+'</fieldset>').join(''):keys.join('');
  const bedControls=bedKeys.length?'<div class="trend-actions"><span>货箱类型汇总</span></div><div class="trend-keys bed-type-keys" role="group" aria-label="货箱类型汇总">'+bedKeys.join('')+'</div>':'';
  const controls=branches.length?bedControls+'<div class="trend-actions"><span>规格组合</span><button type="button" id="allTrendSpecs">全部显示</button>'+
    '<button type="button" id="onlyTrendTotal">只看总计</button></div><div class="trend-keys'+(grouped?' cab-columns':'')+
    '" role="group" aria-label="显示规格曲线">'+keyList+'</div>':'';
  chart.innerHTML=heading+'<output id="dailyReading" for="dailyCursor"></output></figcaption>'+
    '<div class="trend-total">车型总计（全部规格） · '+modelTotal+' 件</div>'+
    '<div class="trend-body"><div class="trend-scale"><span>'+peak+' 件</span><span>0</span></div>'+
    '<div class="trend-plot"><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">'+
    '<polyline class="total-line" points="'+points(v=>v.count)+'" fill="none" vector-effect="non-scaling-stroke"/>'+lines.join('')+'</svg>'+
    '<i class="trend-marker" aria-hidden="true"></i><input type="range" id="dailyCursor" min="0" max="'+final+
    '" step="1" aria-label="按出单日期查看销量"></div></div>'+
    '<div class="trend-dates"><span>'+values[0].day+'</span>'+(final?'<span>'+values[final].day+'</span>':'')+'</div>'+controls+
    '<div class="bed-day-values" aria-label="所选日期的货箱类型销量"></div><div class="trend-day-values" aria-label="所选日期的规格销量"></div>';
  const buttons=[...chart.querySelectorAll('.trend-key')].sort((a,b)=>Number(a.dataset.series)-Number(b.dataset.series));
  const paths=[...chart.querySelectorAll('polyline[data-series]')];
  function setVisible(index,visible){
    buttons[index].setAttribute('aria-pressed',String(visible));
    paths[index].setAttribute('visibility',visible?'visible':'hidden');
  }
  for(const [index,button] of buttons.entries())button.onclick=()=>{
    setVisible(index,button.getAttribute('aria-pressed')!=='true');selectDay();
  };
  if(buttons.length){
    for(const [id,visible] of [['allTrendSpecs',true],['onlyTrendTotal',false]]){
      $(id).onclick=()=>{buttons.forEach((_,index)=>setVisible(index,visible));selectDay()};
    }
  }
  const cursor=$('dailyCursor'),marker=chart.querySelector('.trend-marker');
  function selectDay(){
    const i=Number(cursor.value),reading=values[i].day+' · '+values[i].count+' 件';
    $('dailyReading').textContent=reading;
    cursor.setAttribute('aria-valuetext',reading);
    function selectedValues(series,offset){
      return series.flatMap((branch,n)=>buttons[offset+n].getAttribute('aria-pressed')==='true'
        ?[branch.label+'：'+(branch.days.get(values[i].day)||0)+' 件']:[]).join(' ｜ ');
    }
    chart.querySelector('.bed-day-values').textContent=selectedValues(bedGroups,branches.length);
    chart.querySelector('.trend-day-values').textContent=selectedValues(branches,0);
    marker.style.left=x(i)+'%';marker.style.top=y(i)+'%';
  }
  cursor.value=final;cursor.oninput=selectDay;selectDay();
}
function details(row){
  restore=row;const g=groups[+row.dataset.index];
  $('detailTitle').textContent=g.label;
  $('detailSpec').parentElement.hidden=category!=='皮卡';
  const f=filters();
  const choices = new Map();
  for(const r of [...g.sales,...g.refs])for(const c of matchedCabs(r,f))for(const b of matchedBeds(r,f)){
    if(g.c && g.c!==c && g.c!==cabFamily(r.model,c))continue;
    if(g.b && g.b!==b && g.b!==(r.bedType||'未标类别'))continue;
    choices.set(c+' · '+b+' ft',[c,b]);
  }
  const picker=$('detailSpec');
  picker.replaceChildren(new Option('当前选区合计',''),...[...choices.keys()].sort().map(k=>new Option(k,k)));
  const year=Number($('year').value),start=$('start').value,end=$('end').value;
  const modelSales=data.sales.filter(r=>r.category===category&&r.model===g.model&&
    (!start||r.day>=start)&&(!end||r.day<=end)&&
    (!year||(r.intervals.length&&r.intervals.every(([lo,hi])=>lo===year&&hi===year))));
  function showDetail(){
  const pair=choices.get(picker.value);
  let direct=g.sales, refs=g.refs;
  if(pair){
    const matches=r=>r.cabs.includes(pair[0]) && (r.beds.includes(pair[1]) || (r.beds.length>1 && +pair[1]>=Math.min(...r.beds.map(Number)) && +pair[1]<=Math.max(...r.beds.map(Number))));
    direct=g.sales.filter(r=>matches(r) && r.cabs.length===1 && r.beds.length===1);
    const directSet=new Set(direct);
    refs=[...g.sales,...g.refs].filter(r=>matches(r) && !directSet.has(r));
  }
  const shown=pair?(direct.length?units(direct):refs.length?'无独立销量':'0'):metric(g);
  const sections=[['计入销量',direct],['组合引用（不计入）',refs]];
  $('detail').innerHTML='<div class="metrics"><span>可计入件数<b>'+shown+'</b></span><span>组合引用<b>'+units(refs)+' 件</b></span></div>'+
  '<figure id="dailyTrend"></figure><div class="detail-charts">'+['Cab','Bed'].map(name=>salesChart(name,direct)).join('')+'</div>'+
  sections.map(([title,rows])=>{
    const bySku=new Map();
    for(const r of rows){const key=[r.store,r.asin,r.sku,r.localSku].join('|');if(!bySku.has(key))bySku.set(key,{r,n:0});const s=bySku.get(key);s.n+=r.units;}
    return '<h3>'+title+'</h3>'+(rows.length?'<table><thead><tr><th>规格 / SKU 来源</th><th>件数</th></tr></thead><tbody>'+[...bySku.values()].sort((a,b)=>b.n-a.n).map(({r,n})=>'<tr><td><strong>'+esc(spec(r))+'</strong> '+esc(r.years)+'<small>'+esc(r.fitment||'')+'</small><small>MSKU · '+esc(r.sku)+'</small>'+((r.localSku && r.localSku!==r.sku)?'<small>本地 SKU · '+esc(r.localSku)+'</small>':'')+'<small>'+esc(r.store)+' · '+esc(r.asin)+'</small>'+esc(r.reason)+'</td><td>'+n+'</td></tr>').join('')+'</tbody></table>':'<small>无对应销售记录</small>');
  }).join('');
  const narrowed=pair||g.c||g.b||f.cabs.length||f.families.length||f.beds.length||f.boxes.length||f.lo||Number.isFinite(f.hi);
  renderDailyTrend(modelSales,narrowed?new Set(direct.map(trendSpec)):null);
  if(category!=='皮卡' && g.configs.size){
    $('detail').insertAdjacentHTML('beforeend','<h3>车型库规格</h3><table><thead><tr><th>车型年</th><th>结构 / 车形</th><th>尺码</th></tr></thead><tbody>'+
      [...g.configs.values()].map(r=>'<tr><td>'+esc(r.years)+'</td><td>'+esc(r.body)+'<small>'+esc(r.shape)+'</small></td><td>'+esc(r.size)+'</td></tr>').join('')+'</tbody></table>');
  }
  }
  picker.onchange=showDetail;showDetail();
  $('tip').hidden=true;$('drawer').showModal();
}
$('cards').onclick=$('ranking').onclick=e=>{const row=e.target.closest('[data-index]');if(row)details(row);};
$('ranking').onkeydown=e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('[data-index]')){e.preventDefault();details(e.target);}};
$('drawer').onclick=e=>{if(e.target!==e.currentTarget)return;const rect=e.currentTarget.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>=rect.right||e.clientY<rect.top||e.clientY>=rect.bottom)e.currentTarget.close();};
$('drawer').onclose=()=>{
  const index=restore?.dataset.index;
  const origin=restore?.isConnected?restore:document.querySelector('[data-index="'+index+'"]');
  (origin||$('search')).focus();restore=null;
};
$('ranking').onpointermove=e=>{const t=$('tip'),s=e.target.dataset.tip;t.hidden=!s;if(s){t.textContent=s;t.style.left=Math.max(0,Math.min(innerWidth-t.offsetWidth-6,e.clientX+9))+'px';t.style.top=Math.min(innerHeight-t.offsetHeight-6,e.clientY+16)+'px';}};
$('ranking').onpointerleave=()=>$('tip').hidden=true;
$('prev').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};
$('categories').onclick=e=>{
  const button=e.target.closest('button');if(!button)return;
  category=button.value;
  for(const b of $('categories').children)b.setAttribute('aria-pressed',String(b===button));
  update();
};
function setScope(value){scope=value;for(const b of $('scope').children)b.setAttribute('aria-pressed',String(b.value===scope));}
$('scope').onclick=e=>{if(e.target.value){setScope(e.target.value);update();}};
function resetAdvanced(){
  $('year').value=$('minFt').value=$('maxFt').value='';
  $('grain').querySelector('input').checked=$('level').querySelector('input').checked=true;
  $('advanced').querySelectorAll('input[type=checkbox]').forEach(el=>el.checked=false);
}
function filtersChanged(){
  if(!draftSnapshot){update();return}
  $('level').hidden=category!=='皮卡'||chosen('grain')==='Model';
  for(const id of ['family','cab','box','bed']){
    const range=id==='bed'&&($('minFt').value||$('maxFt').value);
    $(id).querySelector('button').setAttribute('aria-pressed',String(!checked(id).length&&!range));
  }
}
$('reset').onclick=()=>{
  resetAdvanced();
  if(!draftSnapshot){setScope('all');$('search').value='';[$('start').value,$('end').value]=dates}
  filtersChanged();
};
$('openFilters').onclick=()=>{
  if(!data)return;
  draftSnapshot=[...$('advanced').querySelectorAll('input')].map(el=>[el,el.value,el.checked]);
  $('sheetFields').append($('advanced'));$('reset').textContent='重置高级筛选';
  $('filterSheet').showModal();
};
function finishFilters(apply){
  if(!draftSnapshot)return;
  if(!apply)for(const [el,value,checked] of draftSnapshot){el.value=value;el.checked=checked}
  filtersChanged();draftSnapshot=null;
  $('advancedSlot').append($('advanced'));$('reset').textContent='重置筛选';
  $('filterSheet').close();
  if(apply)update();
}
$('applyFilters').onclick=()=>finishFilters(true);
$('cancelFilters').onclick=()=>finishFilters(false);
$('filterSheet').oncancel=e=>{e.preventDefault();finishFilters(false)};
$('filterSheet').onclick=e=>{
  const r=e.currentTarget.getBoundingClientRect();
  if(e.target===e.currentTarget&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom))finishFilters(false);
};
// Let the browser scroll the contents. Take over only a downward pull begun at the top,
// or a drag on the pinned grip at any scroll position.
function enablePullDown(sheet,dismiss){
  const grip=sheet.querySelector('.sheet-grip');
  let start=null, distance=0, motion=null;

  function begin(x,y){
    if(motion)return;
    start={x,y};distance=0;
  }
  function move(x,y){
    if(!start)return false;
    const dx=x-start.x,dy=y-start.y;
    if(!distance){
      if(Math.max(Math.abs(dx),Math.abs(dy))<6)return false;
      if(dy<=Math.abs(dx)){start=null;return false}
    }
    distance=Math.max(0,dy);
    sheet.style.translate='0 '+distance+'px';
    return true;
  }
  function end(cancelled){
    start=null;
    if(!distance)return;
    const from=distance;
    const closing=!cancelled&&distance>=Math.min(80,sheet.clientHeight*.22);
    distance=0;
    sheet.style.removeProperty('translate');
    if(matchMedia('(prefers-reduced-motion:reduce)').matches){
      if(closing)dismiss();
      return;
    }
    motion=sheet.animate([{translate:'0 '+from+'px'},{translate:closing?'0 100%':'0 0'}],
      {duration:160,easing:'ease-out',fill:'forwards'});
    motion.onfinish=()=>{
      motion.cancel();motion=null;
      if(closing&&sheet.open)dismiss();
    };
  }
  sheet.addEventListener('touchstart',e=>{
    if(e.touches.length!==1){end(true);return}
    if(!sheet.contains(e.target)||e.target===sheet||e.target.closest('input,select,button,label,summary,a'))return;
    if(e.target!==grip&&sheet.scrollTop>1)return;
    begin(e.touches[0].clientX,e.touches[0].clientY);
  },{passive:true});
  sheet.addEventListener('touchmove',e=>{
    if(!e.cancelable){end(true);return}
    if(move(e.touches[0].clientX,e.touches[0].clientY))e.preventDefault();
  },{passive:false});
  sheet.addEventListener('touchend',()=>end(false));
  sheet.addEventListener('touchcancel',()=>end(true));
  grip.onpointerdown=e=>{
    if(e.pointerType==='touch'||e.button!==0)return;
    begin(e.clientX,e.clientY);grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))move(e.clientX,e.clientY)};
  grip.onpointerup=e=>{if(grip.hasPointerCapture(e.pointerId))end(false)};
  grip.onlostpointercapture=()=>end(true);
  sheet.addEventListener('close',()=>{
    start=null;distance=0;motion?.cancel();motion=null;sheet.style.removeProperty('translate');
    sheet.scrollTop=0;
  });
}
enablePullDown($('drawer'),()=>$('drawer').close());
enablePullDown($('filterSheet'),()=>finishFilters(false));
$('sheetFields').onchange=filtersChanged;
mobile.addEventListener('change',()=>{finishFilters(false);if(data)render()});
const optionsButton=$('toggleOptions');
optionsButton.onclick=()=>{
  const expanded=optionsButton.getAttribute('aria-expanded')!=='true';
  optionsButton.setAttribute('aria-expanded',String(expanded));
  if(expanded)window.scrollTo({top:0,behavior:'instant'});
};
$('download').onclick=()=>{const rows=[['车型 / 规格','可计入销量','组合引用'],...groups.map(g=>[g.label,metric(g),g.reference])];
  if(category!=='皮卡'){
    rows[0]=['车型','可计入销量','车身','参考尺码','组合引用'];
    groups.forEach((g,i)=>{rows[i+1]=[g.label,metric(g),[...g.bodies].join('/'),[...g.sizes].join('/'),g.reference];});
  }
  const csv=rows.map(r=>r.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='销量BI-'+category+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
async function init(){
  const response=await fetch('data/generated/pickup-sales.json');if(!response.ok)throw new Error('销量接口 '+response.status);
  data=await response.json();data.sales=data.sales.map(prepare);
  definition=[...data.catalog.map(r=>({...prepare(r),type:'catalog'})),...data.listings.map(r=>({...prepare(r),type:'listing'}))];
  const records=[...definition,...data.sales].filter(r=>r.category==='皮卡');
  if(data.sales.some(r=>r.category==='待归类')){
    const button=document.createElement('button');button.value=button.textContent='待归类';
    button.setAttribute('aria-pressed','false');$('categories').append(button);
  }
  const options=values=>values.map(value=>[value,value]);
  picker('family',options(['单排','加长','双排']));
  picker('box',[['SB','SB 短箱'],['LB','LB 长箱'],['未标类别','未标类别']]);
  picker('cab',options([...new Set(records.flatMap(r=>r.cabs))].filter(c=>c!=='未登记').sort()));
  picker('bed',[...new Set(records.flatMap(r=>r.beds))].filter(b=>Number(b)).sort((a,b)=>a-b).map(b=>[b,b+' ft']));
  const days=data.sales.map(r=>r.day).sort();dates=[days[0],days.at(-1)];[$('start').value,$('end').value]=dates;
  document.querySelector('.controls').onchange=filtersChanged;$('search').oninput=update;update();
}
init().catch(e=>{$('status').textContent='读取失败：'+e.message;});

