(() => {
const paths={
grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
list:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
table:'M3 4h18v16H3zM3 9h18M3 14.5h18M9 9v11',
scatter:'M3 3v18h18M7 14h.1M11 10h.1M16 12h.1M19 5h.1M12 16h.1M7 8h.1',
search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15.5 15.5l5 5',
down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',
arrow:'M4 12h16m-6-6 6 6-6 6',go:'M5 19 19 5M7 5h12v12',
sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
moon:'M20.7 14.5A9 9 0 0 1 9.5 3.3 9 9 0 1 0 20.7 14.5Z',
filter:'M3 6h4m4 0h10M3 17h10m4 0h4M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
close:'M6 6l12 12M6 18 18 6',check:'M4 12l5 5L20 6',
world:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
car:'M3 11 6 5h12l3 6v7H3zm0 0h18M6 14h2m8 0h2M5 18v2m14-2v2',
chart:'M4 20V10m8 10V4m8 16v-7',trend:'M3 19V4M3 19h18M6 14l4-5 4 3 6-7M16 5h4v4',
export:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
copy:'M9 8h11v13H9zM15 5V3H4v12h2',
measure:'m3 15 12-12 6 6L9 21zM7 11l3 3m0-6 2 2m1-5 3 3',
box:'m3 7 9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M8 4.3l9 5',
tag:'M3 3h9l10 10-9 9L3 12ZM8 8h.1',
image:'M3 4h18v16H3zM3 17l6-6 6 6m-2-2 4-4 4 4M15 8h.1',
pen:'m5 19 3-13 13-4-3 14zm0 0 7-8m3-2a2 2 0 1 1-4 0 2 2 0 1 1 4 0M3 17l4 4',
shop:'M4 12v8h16v-8M3 9l2-6h14l2 6c0 4-5 4-6 1-1 3-5 3-6 0-1 3-6 3-6-1ZM10 20v-5h4v5',
compare:'M9 4H3v16h6zM21 4h-6v16h6z',sew:'M3 20 17 4c4-4 7 0 3 4Zm13-13 2-2M5 9c-6 2 4 7 11 10 5 2 7-2 1-4',
scan:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 12l3 3 7-7',
reset:'M4 11a8 8 0 1 1 2 7M4 4v7h7',sort:'M7 20V4L3 8m14-4v16l4-4',
file:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h6',
badge:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6l5 9-5-2-5 2Z',
target:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12l9-9'
};
function icon(id,s=18){return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${id==='more'||id==='scatter'?3:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`}
const mark=`<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="10" fill="#4278ff"/><path d="M5 22 12 10h4L9 22zm7 0 7-12h4l-7 12z" fill="white"/><path d="m19 22 5-8 3 5-2 3Z" fill="#a7d9ff"/></svg>`;
function silhouette(type){
 let k=/Pickup/i.test(type)?3:/suv|wagon|van/i.test(type)?1:/hatch/i.test(type)?2:0;
 let roof=['L41 11Q45 9 61 10L82 19','L40 6Q50 4 78 6L92 18','L40 8Q56 5 74 9L87 19','L40 7H62L64 18H98'][k];
 let windows=['M29 19 43 12H52L51 19ZM55 12 62 13 76 19H54Z','M29 18 42 8H53L52 18ZM56 8H76L87 18H55Z','M29 19 42 10H54L53 19ZM57 10H72L82 18H56Z','M29 18 42 9H49V18ZM52 9H60L61 18H52Z'][k];
 return `<svg class="car" viewBox="0 0 104 42" aria-hidden="true"><path d="M3 31 5 24Q9 21 24 19${roof}L99 22 101 31 95 33H7Z" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path fill="currentColor" opacity=".72" d="${windows}"/><path d="M29 29H73M9 25h7M92 25h6M53 22v6" stroke="currentColor" stroke-width="1.5"/>${[20,82].map(x=>`<circle cx="${x}" cy="32" r="6" fill="var(--t-panel,#fff)" stroke="currentColor" stroke-width="2.7"/><circle cx="${x}" cy="32" r="2" fill="currentColor"/>`).join('')}</svg>`
}
if(window.SiteUI)return;
  const groups = [
    ['车型与尺码', [
      ['car','尺码配对','/car/size-match.html','查尺寸、配对尺码、查看车型看板','车型与尺码 size match Dashboard 长度余量 追踪车系年款与尺寸变化'],
      ['measure','尺码参考','/car/size-ref.html','查地区规则、尺寸上限与发货尺码','店铺分组 US-TM'],
      ['table','店铺尺码表','/car/size-chart.html','按市场和车型预览尺码图','Size Chart'],
      ['pen','定制&通用版型','/car/custom-analysis.html','版型图、适配尺寸、套车效果与车型分析报告','定制与通用版型 定制版型 通用版型 定制分析 Blender 套车效果 图库 HAIL 六视图 模拟尺码'],
      ['file','批次明细','/car/product-fitment.html','按商品核对适配年款与车型'],
      ['compare','多车型对比','/car/model-compare.html','并排核对尺寸和适配差异','BI']
    ]],
    ['商品与运营', [
      ['box','商品中心','/product-center/','查看商品资料、图片和批次历史'],
      ['car','车型与相关车衣','/car-cover-asins/','按车型对比 ASIN、价格和适配'],
      ['chart','广告词分析','/keyword-analysis/','查看搜索词表现与投放效率','Keyword Analysis Amazon Ads'],
      ['target','关键词检查','/keyword-inspector/','检索关键词、反查与分类报告'],
      ['tag','FBA 标签','/fba-labels/','检查源文件、匹配 SKU 并生成标签'],
      ['shop','Tozaroa 品牌店铺','/brand-store/','按品牌、车型浏览车衣']
    ]],
    ['设计与交付', [
      ['sew','自动套车','/fit-cloud/','审核模型、选择版型与对比模拟结果'],
      ['pen','画板导出工作台','/ai-artboards/','预览画板并导出 PDF、SVG 或 PLT'],
      ['sew','车缝工作台','/ai-artboards/sewing/','优化并导出缝纫 SVG','缝纫'],
      ['image','俄罗斯车型图交付','/ru-delivery/','查找、预览和下载车型图片','车型交付 图库'],
      ['scan','上架图片检查','/listing-checker/','管理检查批次与问题图片'],
      ['badge','汽车品牌 Logo 库','/car-logos/','浏览与比较不同版本的车标','车标']
    ]]
  ];
  const root=document.documentElement;
  const media=matchMedia('(prefers-color-scheme: dark)');
  const key='ecs-appearance-v1',legacy='car-site-theme-v1';
  const colors=['blue','green','paper','iris'];
  function read(name){try{return localStorage.getItem(name)}catch{return null}}
  function write(name,value){try{localStorage.setItem(name,value)}catch{}}
  function preferences(){
    let value={};
    try{value=JSON.parse(read(key))||{}}catch{}
    const old=read(legacy);
    const mode=['light','dark','auto'].includes(value.mode)?value.mode:
      old==='night'?'dark':colors.includes(old)?'light':'auto';
    return {mode,color:colors.includes(value.color)?value.color:colors.includes(old)?old:'blue'};
  }
  let pref=preferences();
  function apply(){
    const dark=pref.mode==='dark'||pref.mode==='auto'&&media.matches;
    const theme=dark?'night':pref.color;
    root.dataset.siteMode=pref.mode;
    root.dataset.siteColor=pref.color;
    root.dataset.siteTheme=dark?'dark':'light';
    if(root.hasAttribute('data-car-theme'))root.dataset.carTheme=theme;
    window.dispatchEvent(new CustomEvent('site-appearance',{detail:{...pref,theme,dark}}));
    // Embedded charts also work when storage is unavailable.
    for(const frame of document.querySelectorAll('iframe')){
      try{frame.contentWindow?.SiteUI?.sync(pref)}catch{}
    }
  }
  function set(mode,color=pref.color){
    if(!['auto','light','dark'].includes(mode)||!colors.includes(color))return;
    pref={mode,color};
    write(key,JSON.stringify(pref));
    if(mode==='auto'){try{localStorage.removeItem(legacy)}catch{}}
    else write(legacy,mode==='dark'?'night':color);
    apply();
  }
  media.addEventListener('change',()=>{if(pref.mode==='auto')apply()});
  window.addEventListener('storage',e=>{
    if(e.key===key||e.key===legacy||e.key===null){pref=preferences();apply()}
  });
  const references=new Map([
    ['/car/size-ref.html','rules'],['/car/size-chart.html','charts'],['/car/product-fitment.html','batch']
  ]);
  function directory({match=false}={}){
    const current=location.pathname.replace(/index\.html$/,'').replace('size-charts.html','size-chart.html');
    return `<div class="ui-dir-top">
      <a class="ui-dir-home" href="/">${icon('grid',18)}<span>站点导航</span></a>
      <label class="ui-dir-find">${icon('search',16)}<input type="search" placeholder="搜索站点或工具" aria-label="查找导航入口" autocomplete="off"></label>
      <button class="ui-dir-close" type="button" aria-label="关闭导航">${icon('close',17)}</button>
    </div>
    <div class="ui-dir-groups">${groups.map(([title,items],i)=>`<div class="ui-dir-column" data-section="${i}">
      <h3>${title}</h3>
      ${items.map(([symbol,name,path,info])=>{
        const tool=match&&references.get(path);
        const active=current===path||(match&&path==='/car/size-match.html');
        return `<a class="ui-entry" href="${path}" title="${info}" data-path="${path}"
          ${tool?'data-reference="'+tool+'"':''} ${active?'aria-current="page"':''}>
          ${icon(symbol,18)}<span>${name}</span>${active?icon('check',15):''}
        </a>`;
      }).join('')}
    </div>`).join('')}</div>
    <div role="status" class="ui-dir-empty" hidden>没有匹配的入口</div>`;
  }
  function bindDirectory(menu,close){
    const query=menu.querySelector('.ui-dir-find input');
    const columns=Array.from(menu.querySelectorAll('.ui-dir-column'));
    function filter(){
      const q=query.value.trim().toLowerCase();
      let total=0;
      columns.forEach((column,i)=>{
        const [title,items]=groups[i];
        let count=0;
        column.querySelectorAll('.ui-entry').forEach((entry,j)=>{
          entry.hidden=!(title+' '+items[j].join(' ')).toLowerCase().includes(q);
          if(!entry.hidden)count++;
        });
        total+=count;
        column.hidden=!count;
      });
      menu.querySelector('.ui-dir-empty').hidden=total>0;
    }
    query.addEventListener('input',filter);
    menu.querySelector('.ui-dir-close').onclick=close;
    menu.addEventListener('click',event=>{
      if(event.target.closest('.ui-entry[aria-current=page]')&&!event.ctrlKey&&!event.metaKey){
        event.preventDefault();
        close();
      }
    });
    menu.addEventListener('keydown',event=>{
      if(event.isComposing)return;
      const links=Array.from(menu.querySelectorAll('.ui-entry:not([hidden])'));
      const current=links.indexOf(document.activeElement);
      if(event.target===query&&event.key==='Enter'&&links.length){
        event.preventDefault();
        links[0].click();
      }
      if(['ArrowDown','ArrowUp'].includes(event.key)&&links.length){
        event.preventDefault();
        const next=event.key==='ArrowDown'?current+1:current<0?links.length-1:current-1;
        links[(next+links.length)%links.length].focus();
      }
    });
    return ()=>{query.value='';filter();menu.scrollTop=0};
  }
  function installSwitcher({car=false}={}){
    if(document.getElementById('site-switcher')||self!==top)return;
    const shell=document.createElement('div');
    shell.id='site-switcher';
    shell.innerHTML=`<button type="button" class="ui-switch" title="站点导航" aria-label="站点导航" aria-controls="site-directory" aria-expanded="false">${mark}<span>站点导航</span>${icon('down',14)}</button>
      <div role="navigation" id="site-directory" hidden aria-label="站点导航" class="ui-directory">${directory()}</div>${car?'':modes()}`;
    const legacy=document.querySelector('ecs-site-switcher');
    if(legacy)legacy.replaceWith(shell);else document.body.prepend(shell);
    if(!car)bindModes(shell);
    const menu=shell.querySelector('.ui-directory'),toggle=shell.querySelector('.ui-switch');
    const dismiss=()=>{show(false);toggle.focus({preventScroll:true})};
    const reset=bindDirectory(menu,dismiss);
    function show(open){
      if(open)reset();
      menu.hidden=!open;
      toggle.setAttribute('aria-expanded',open);
      if(open)menu.querySelector('.ui-dir-home').focus({preventScroll:true});
    }
    toggle.onclick=()=>show(menu.hidden);
    const outside=event=>{
      if(!menu.hidden&&!menu.contains(event.target)&&!toggle.contains(event.target))show(false);
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    shell.onkeydown=e=>{if(e.key==='Escape'&&!menu.hidden)dismiss()};
  }
  function modes(){
    return `<div class="ui-modes" role="group" aria-label="明暗模式">${[['auto','系统','reset'],['light','日间','sun'],['dark','夜间','moon']].map(([id,name,symbol])=>`<button type="button" data-ui-mode="${id}" aria-pressed="${pref.mode===id}" title="${id==='auto'?'跟随系统':name}">${icon(symbol,16)}${name}</button>`).join('')}</div>`;
  }
  function bindModes(container){
    container.addEventListener('click',e=>{
      const option=e.target.closest('[data-ui-mode]');
      if(option)set(option.dataset.uiMode);
    });
    const sync=()=>container.querySelectorAll('[data-ui-mode]').forEach(e=>e.setAttribute('aria-pressed',e.dataset.uiMode===pref.mode));
    window.addEventListener('site-appearance',sync);
  }
  window.SiteUI={groups,icon,mark,silhouette,directory,bindDirectory,installSwitcher,modes,bindModes,set,read,write,
    get pref(){return {...pref}},get dark(){return root.dataset.siteTheme==='dark'},
    sync(value){pref={...value};apply()}};
  try{if(self!==top&&parent.SiteUI)pref=parent.SiteUI.pref}catch{}
  apply();
})();

(() => {
if(window.__siteHost)return;
 window.__siteHost=true;
 const ui=window.SiteUI,{icon}=ui,root=document.documentElement;
 function home(){
   const by=id=>document.getElementById(id),q=by('directory-query');
   by('site-title').insertAdjacentHTML('afterbegin',ui.mark);
   q.previousElementSibling.innerHTML=icon('search');
   const layout=by('directory-layout'),trigger=by('directory-theme'),panel=by('directory-modes');
   const appearance=()=>{trigger.innerHTML=icon(ui.dark?'sun':'moon',20)};
   appearance();window.addEventListener('site-appearance',appearance);
   panel.innerHTML=ui.modes();ui.bindModes(panel);
   function toggle(open){panel.hidden=!open;trigger.setAttribute('aria-expanded',open)}
   trigger.onclick=()=>toggle(panel.hidden);
   document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))toggle(false)});
   document.addEventListener('keydown',e=>{
     if(e.key==='Escape'&&!panel.hidden){toggle(false);trigger.focus()}
     if(e.key==='/'&&e.target!==q&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();q.focus()}
   });
   let list=ui.read('ecs-nav-layout')==='list';
   layout.innerHTML=[['grid','分组网格'],['list','紧凑列表']].map(([id,name])=>
     `<button data-layout="${id}" aria-label="${name}" title="${name}">${icon(id)}</button>`).join('');
   const featured=by('featured'),[,name,href,desc]=ui.groups[0][1][0];
   featured.innerHTML=`<a href="${href}"><img src="/vehicle-sketch.png" alt="" width="540" height="216"><small>${icon('car')}车型与尺码</small><h1>${name}</h1><p>${desc}</p><span>进入配对 ${icon('arrow')}</span></a>`;
   function render(){
     root.dataset.layout=list?'list':'grid';
     layout.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.layout===root.dataset.layout));
     const key=q.value.trim().toLowerCase();
     let count=0;
     const sections=ui.groups.map(([group,entries],i)=>{
       const matches=entries.filter(item=>(group+' '+item.join(' ')).toLowerCase().includes(key));
       count+=matches.length;
       const items=matches.filter(x=>list||x[2]!==href);
       if(i===0)featured.hidden=list||!matches.includes(entries[0]);
       if(!items.length)return '';
       return `<section data-group="${i}"><h2>${group} <small>${items.length}</small></h2><div>${items.map(([symbol,label,url,info])=>
         `<a href="${url}"><i>${icon(symbol,21)}</i><span><strong>${label}</strong><small>${info}</small></span>${icon('right',16)}</a>`).join('')}</div></section>`;
     });
     by('sites').innerHTML=sections.join('');
     by('directory-status').textContent=key?(count?`找到 ${count} 个入口`:'未找到匹配的站点，试试“车型”或“图片”'):'';
   }
   layout.onclick=e=>{const b=e.target.closest('button');if(b){list=b.dataset.layout==='list';ui.write('ecs-nav-layout',b.dataset.layout);render()}};
   q.oninput=render;render();
 }
 function mount(){
   const legacy=document.querySelector('ecs-site-switcher');
   if(self!==top||root.hasAttribute('data-site-home')||document.querySelector('script[src*="match-ui.js"]')){
     legacy?.remove();
     if(root.hasAttribute('data-site-home'))home();
     return;
   }
   const path=location.pathname.split('/')[1];
   root.dataset.siteApp=path;
   ui.installSwitcher({car:!!root.dataset.carTheme});
   const nativeTheme=document.querySelector('select[data-control=theme]');
   if(path==='keyword-analysis'&&nativeTheme){
     const sync=()=>{
       const next=ui.dark?'night':ui.pref.color==='paper'?'comfort':'light';
       if(nativeTheme.value===next)return;
       nativeTheme.value=next;
       nativeTheme.dispatchEvent(new Event('change',{bubbles:true}));
     };
     nativeTheme.addEventListener('change',()=>{
       if(nativeTheme.value==='night'){if(!ui.dark)ui.set('dark')}
       else if(ui.dark||(ui.pref.color==='paper')!==(nativeTheme.value==='comfort')){
         ui.set('light',nativeTheme.value==='comfort'?'paper':'blue');
       }
     });
     sync();
     window.addEventListener('site-appearance',sync);
   }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();


// Shared ECS workspace. Existing pages own their forms, requests and permissions.
(() => {
  "use strict";
  if(self!==top || window.__ecsWorkspace)return;
  const root=document.documentElement;
  const path=location.pathname;
  const key=path==="/"?"home":path.startsWith("/ai-artboards/sewing/")?"sewing":path.split("/")[1];
  const ui=window.SiteUI,phone=matchMedia("(max-width:760px)"),reduced=matchMedia("(prefers-reduced-motion:reduce)");
  if(!ui||key==="car")return;
  const groupNames=["车型与尺码","商品与运营","设计与交付"];
  const icons=["car","box","pen"];
  const apps={
    home:["工作台",-1,"#directory-query","搜索站点或工具"],
    "product-center":["商品中心",1,"#query","搜索 SKU、ASIN 或车型"],
    "car-cover-asins":["车型与相关车衣",1,"#filter","搜索车型、标题或 ASIN"],
    "keyword-analysis":["广告词分析",1,"[data-control=query]","搜索客户搜索词或 ASIN"],
    "keyword-inspector":["关键词检查",1,"#search","搜索项目页面"],
    "fba-labels":["FBA 标签",1,"#mapping-search","搜索 FNSKU 或 SKU"],
    "brand-store":["Tozaroa 品牌店铺",1,"#store-query","搜索品牌或车型"],
    "ai-artboards":["画板导出",2,"#search","搜索文件名或路径"],
    sewing:["车缝工作台",2],
    "fit-cloud":["自动套车",2,"#q","搜索模型或版型"],
    "ru-delivery":["车型图交付",2,"#model-search","搜索品牌、车型或编号"],
    "listing-checker":["上架图片检查",2,"#batch-search","搜索批次名称、ZIP 或编号"],
    "car-logos":["汽车品牌 Logo 库",2,"#search","搜索品牌"]
  };
  if(!Object.hasOwn(apps,key))return;
  window.__ecsWorkspace=true;
  const [title,group,query,placeholder]=apps[key];
  const here=key==="home"?"/":key==="sewing"?"/ai-artboards/sewing/":"/"+key+"/";
  const $=(selector,node=document)=>node?.querySelector(selector);
  const all=(selector,node=document)=>Array.from(node?.querySelectorAll(selector)||[]);
  const icon=(name,size=20)=>name==="plus"?'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>':ui.icon(name,size);
  const animations=()=>!reduced.matches;
  function node(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function button(title,cls,symbol,run,text){
    const el=node("button",cls);
    el.type="button";
    el.title=title;el.setAttribute("aria-label",title);
    if(symbol)el.innerHTML=icon(symbol);
    if(text)el.append(node("span","",text));
    el.onclick=run;
    return el;
  }
  const text=el=>el?.textContent.trim().replace(/\s+/g," ")||"";
  const frame=()=>key==="keyword-inspector"?$("#report"):null;
  function report(){
    try{return frame()?.contentDocument || (key==="keyword-inspector"&&!$("#shell")?document:null)}catch{return null}
  }
  function input(){
    if(key==="listing-checker"&&$("#results:not([hidden])")&&$("#search"))return $("#search");
    if(key==="keyword-inspector")return $("#query,#asin-query,#keyword-query",report())||$("#search");
    return query?$(query):null;
  }
  const host=node("div","sx-root");
  host.id="sx";
  const head=node("div","sx-top"),dock=node("div","sx-dock"),bar=node("div","sx-search");
  const drawer=node("dialog","sx-overlay");
  const left=button("站点导航","sx-icon sx-menu","list",()=>open("nav"));
  left.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.9"><path d="M4 8h16M4 16h10"/></svg>';
  const center=button("当前页面","sx-title","",()=>open("page"));
  const titleLabel=node("strong","",title),sub=node("small");
  center.append(titleLabel,sub);
  center.insertAdjacentHTML("beforeend",icon("down",15));
  const more=button("更多操作","sx-icon sx-more","more",()=>open("more"));
  const filter=button("筛选与选项","sx-filter","filter",()=>open("filter"));
  const search=node("input","sx-input");
  search.type="search";search.autocomplete="off";search.enterKeyHint="search";
  const lens=node("span","sx-lens");lens.innerHTML=icon("search",19);
  const clear=button("清空搜索","sx-clear","close",()=>{search.value="";submit();search.focus()});
  const quick=button("主要操作","sx-quick",null,()=>quick.target?.click());
  const suggestions=node("div","sx-suggestions");suggestions.hidden=true;
  const tabs=node("div","sx-tabs");tabs.setAttribute("role","navigation");tabs.setAttribute("aria-label","业务分组");
  groupNames.forEach((name,i)=>{
    const item=button(name,"sx-tab",icons[i],()=>open("group",i),name.replace("与",""));
    if(i===group)item.setAttribute("aria-current","page");
    tabs.append(item);
  });
  bar.append(filter,lens,search,clear,suggestions);
  head.append(left,center,more);
  dock.append(tabs);
  host.append(head,bar,quick,dock,drawer);
  const recentKey="ecs-workspace-recents-v1";
  const catalog=ui.groups.flatMap(g=>g[1]);
  function recents(){
    try{
      const values=JSON.parse(ui.read(recentKey)||"[]");
      return [...new Set(values)].filter(path=>catalog.some(x=>x[2]===path)).slice(0,6);
    }catch{return []}
  }
  const remember=paths=>ui.write(recentKey,JSON.stringify(paths.slice(0,6)));
  function routeLink(entry){
    const [symbol,name,url,hint]=entry;
    const link=node("a","sx-entry");
    link.href=url;link.title=hint;
    if(here===url)link.setAttribute("aria-current","page");
    link.innerHTML=icon(symbol,20);
    link.append(node("span","",name));
    link.dataset.filter=entry.join(" ").toLowerCase();
    return link;
  }
  function directory(box,only){
    const full=only==null;
    let find;
    if(full){
      find=node("input","sx-find");find.type="search";find.placeholder="搜索站点或工具";find.setAttribute("aria-label",find.placeholder);
      box.append(find);
    }
    const groups=node("div","sx-groups");
    ui.groups.forEach(([label,entries],i)=>{
      if(!full&&i!==only)return;
      const section=node("div","sx-section");section.dataset.group=String(i);
      if(full)section.append(node("h3","",label));
      const list=node("div","sx-grid");
      entries.forEach(entry=>list.append(routeLink(entry)));
      section.append(list);groups.append(section);
    });
    box.append(groups);
    if(!full)return;
    const empty=node("p","sx-hint","未找到匹配的工具");empty.hidden=true;
    const history=node("div","sx-history");
    box.append(empty,history);
    function recent(){
      history.replaceChildren();
      const items=recents().filter(url=>url!==here);
      if(!items.length)return;
      const title=node("div","sx-history-title");
      const erase=button("清空最近浏览","",null,()=>{remember([]);recent()},"清空");
      title.append(node("h3","","最近浏览"),erase);
      history.append(title);
      for(const url of items){
        const row=node("div","sx-recent"),entry=catalog.find(x=>x[2]===url);
        const link=node("a","",entry[1]);link.href=url;
        row.append(link,button("删除 "+entry[1],"","close",()=>{remember(recents().filter(x=>x!==url));recent()}));
        history.append(row);
      }
    }
    recent();
    find.oninput=()=>{
      const q=find.value.trim().toLowerCase();
      for(const section of all(".sx-section",groups)){
        const title=text($("h3",section));
        for(const item of all(".sx-entry",section))item.hidden=!(title+item.dataset.filter).includes(q);
        section.hidden=!$(".sx-entry:not([hidden])",section);
      }
      history.hidden=!!q;
      empty.hidden=!!$(".sx-section:not([hidden])",groups);
    };
    find.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)$(".sx-entry:not([hidden])",groups)?.click()};
  }

  let opener;
  function dismiss(){
    if(!drawer.open)return;
    drawer.close();
    opener?.focus({preventScroll:true});
  }
  function open(type,index){
    if(drawer.open)dismiss();
    opener=document.activeElement;
    drawer.className="sx-overlay "+(type==="nav"?"sx-nav":"sx-panel");
    const heading=node("div","sx-panel-head");
    const label=({nav:"站点导航",page:title,filter:"筛选与选项",more:"更多操作",group:groupNames[index]})[type];
    const home=node("a","sx-home","首页");home.href="/";
    if(type==="nav")heading.append(home);
    heading.append(node("strong","",label),button("关闭","sx-close","close",dismiss));
    const box=node("div","sx-content");
    drawer.replaceChildren(heading,box);
    drawer.setAttribute("aria-label",label);
    if(type==="nav"||type==="group")directory(box,index);
    else{
      panelContent(box,type);
      if(type==="more"){
        box.append(node("h3","","外观"));
        const modes=node("div","sx-modes");
        for(const [k,label,sym] of [["auto","系统","reset"],["light","日间","sun"],["dark","夜间","moon"]]){
          const b=button(label,"",sym,()=>{
            ui.set(k);for(const o of modes.children)o.setAttribute("aria-pressed",String(o===b));
          },label);
          b.setAttribute("aria-pressed",String(k===ui.pref.mode));modes.append(b);
        }
        box.append(modes);
      }
    }
    drawer.showModal();
    heading.querySelector(".sx-close").focus({preventScroll:true});
    if(!phone.matches&&type==="nav")$(".sx-find",box).focus();
  }
  drawer.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!e.isComposing){e.preventDefault();e.stopPropagation();dismiss()}
  });
  drawer.oncancel=e=>{e.preventDefault();dismiss()};
  drawer.onclick=e=>{
    const link=e.target.closest("a[href]");
    if(link){
      if(e.ctrlKey||e.metaKey||e.shiftKey)return;
      if(marker?.dialog===drawer&&history.state?.sxOpen===marker.id){
        e.preventDefault();marker=null;dismiss();location.replace(link.href);return;
      }
      dismiss();return;
    }
    const r=drawer.getBoundingClientRect();
    if(e.target===drawer&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom))dismiss();
  };
  // Proxy existing controls without moving them out of native forms or changing their IDs.
  function change(el,value){
    if(!el)return;
    if(el.type==="checkbox")el.checked=value;else el.value=value;
    for(const event of ["input","change"])el.dispatchEvent(new el.ownerDocument.defaultView.Event(event,{bubbles:true}));
  }
  function panelContent(box,type){
    const page=type==="page",advanced=type==="more",filters=type==="filter";
    const section=label=>box.append(node("h3","",label));
    const hint=value=>{if(value)box.append(node("p","sx-hint",value))};
    const run=(label,action,symbol="right",pressed=false)=>{
      const b=button(label,"sx-action",symbol,()=>{dismiss();action()},label);
      if(pressed)b.setAttribute("aria-current","true");
      box.append(b);
      return b;
    };
    function action(selector,label,symbol,scope=document){
      const el=typeof selector==="string"?$(selector,scope):selector;
      if(!el||el.closest("[hidden]"))return;
      const b=run(label||text(el)||el.title||el.getAttribute("aria-label"),()=>el.click(),symbol,el.matches(".on,.active,.selected,[aria-current=true],[aria-current=page],[aria-current=step],[aria-pressed=true]"));
      b.disabled=el.disabled;
    }
    function field(selector,label,scope=document){
      const el=$(selector,scope);
      if(!el||el.closest("[hidden]")||el.type==="file")return;
      const wrap=node("label","sx-control",label);
      const proxy=el.cloneNode(true);proxy.removeAttribute("id");proxy.removeAttribute("name");proxy.removeAttribute("style");proxy.removeAttribute("class");
      for(const attribute of [...proxy.attributes])if(/^(on|data-)/.test(attribute.name))proxy.removeAttribute(attribute.name);
      proxy.value=el.value;proxy.checked=el.checked;
      proxy.onchange=()=>{
        change(el,proxy.type==="checkbox"?proxy.checked:proxy.value);
        if(proxy.localName==="select"||proxy.type==="checkbox")refreshPanel();
      };
      if(["text","search"].includes(proxy.type))proxy.oninput=()=>change(el,proxy.value);
      wrap.append(proxy);box.append(wrap);
    }
    function refreshPanel(){
      const y=box.scrollTop,modes=$(".sx-modes",box);
      const appearance=modes?.previousElementSibling;
      box.replaceChildren();panelContent(box,type);
      if(modes)box.append(appearance,modes);
      box.scrollTop=y;
    }
    const jump=(selector,label)=>{if($(selector))run(label,()=>$(selector).scrollIntoView({block:"start",behavior:animations()?"smooth":"auto"}),"down")};
    if(page){
      const entry=catalog.find(x=>x[2]===here);
      hint(entry?.[3]||"按业务分组选择工具，或搜索站点名称。");
    }
    switch(key){
      case "home":
        if(page)groupNames.forEach((name,i)=>run(name,()=>open("group",i),icons[i]));
        if(advanced)for(const b of all("#directory-layout button"))action(b,b.getAttribute("aria-label"),b.dataset.layout);
        break;
      case "product-center":
        if(filters){field("#filter","分组");field("#stockFilter","备货状态");field("#syncFilter","子体核对")}
        if(advanced)for(const b of all("#actions button:not([data-op=next],[data-op=prev])"))action(b,null,"box");
        if(page){hint(text($("#count")));all("#tabs button").forEach(b=>action(b))}
        break;
      case "car-cover-asins":
        if(advanced){action("#copy");action("#currentExport",null,"export");action("#download",null,"export")}
        if(filters||page){
          field("#batch","数据批次");field("#vehicle","车型分类");
          if(filters){
            for(const [id,name] of [["kind","链接类型"],["fourthKind","商品类目"],["specialCover","特殊车罩"],["copyScope","复制范围"],["omitTitle","排除标题词"],["reviewAll","全选当前列表"]])field("#"+id,name);
            action("#includeWords");action("#excludeWords");
          }
          if(page){
            section("车型与关键词");
            const find=node("input","sx-find");
            find.type="search";find.placeholder="查找 ASIN、关键词或车型";find.setAttribute("aria-label",find.placeholder);
            find.value=$("#find")?.value||"";
            const list=node("div","sx-index");
            const update=()=>{
              list.replaceChildren();
              for(const option of all("aside nav button")){
                const b=button(text(option),"sx-index-row",null,()=>{dismiss();option.click();scrollTo(0,0)});
                b.append(node("strong","",option.firstChild?.textContent||text(option)),node("small","",text($("small",option))));
                if(option.getAttribute("aria-current")==="true")b.setAttribute("aria-current","true");
                list.append(b);
              }
              if(!list.childElementCount)list.textContent="无匹配车型";
            };
            find.oninput=()=>{change($("#find"),find.value);update()};
            box.append(find,list);update();
          }
        }
        break;
      case "keyword-analysis":
        if(advanced){hint(text($("#report-status")));action('[data-act=report-upload]',null,"file");action('[data-act=report-default]');all("[data-act=view]").forEach(b=>action(b))}
        if(filters){
          field("[data-control=sort]","搜索词排序");
          field("[data-control=chart-target]","图表目标");field("[data-control=bubble-size]","气泡大小");
          section("词组范围");
          all("[data-act=filter]").forEach(b=>run(text(b),()=>{b.click();$("#terms")?.scrollIntoView()},"filter",b.matches(".active,[aria-pressed=true]")));
        }
        if(page){hint(text($("#report-status")));jump(".metrics","概览");jump(".overview","趋势与当前词");jump("#terms","搜索词明细")}
        break;
      case "keyword-inspector":{
        const doc=report();
        if(page&&frame()){
          section("项目页面");
          const search=node("input","sx-find");
          search.type="search";search.placeholder="搜索项目页面";search.setAttribute("aria-label",search.placeholder);
          box.append(search);
          const projectLinks=all("#tree a");
          const links=projectLinks.map(a=>run(text(a),()=>a.click(),"file",a.hasAttribute("aria-current")));
          search.oninput=()=>links.forEach(b=>b.hidden=!text(b).toLowerCase().includes(search.value.trim().toLowerCase()));
        }
        if(filters&&doc){
          for(const [id,label] of [["anchor","锚点 ASIN"],["only-anchor","仅看锚点反查返回的词"],["min-volume","最低搜索量"],["min-cps","最低 CPS"],["coverage","计分覆盖"],["conflict","排名冲突"],["scope","关键词范围"],["stratum-filter","分层"],["complete-only","仅完整记录"],["keyword-asin","ASIN"],["keyword-placement","位置"],["target","目标"],["catalog-type","商品类型"],["catalog-status","状态"]])field("#"+id,label,doc);
          action("#reset","清除筛选","reset",doc);
        }
        if(advanced){
          action("#reload","刷新项目","reset");action("#external","打开原页","go");
          for(const b of all('#export-all,#export-filtered',doc))action(b,null,"export");
        }
        break;
      }
      case "fba-labels":
        if(page)for(const step of all(".step[data-view]"))action(step,step.textContent.trim().replace(/^0\d\s*/,""));
        if(advanced){action("#refresh-files","刷新源文件","reset");action("#pick-file","上传 PDF","file");action(".step.archive-link","批次存档","layers")}
        if(filters){action("#missing-filter");action("#paste-open");action("#add-row")}
        break;
      case "brand-store":
        if(!advanced)for(const a of all("#nav a.menu-overview,#nav>a"))action(a);
        if(advanced){run("店铺首页",()=>location.hash="#/","shop");jump(".product-grid","推荐商品")}
        break;
      case "ai-artboards":
        if(page||advanced){action("#addFiles","添加 AI / PDF","file");action("#addDirectory","添加目录","layers")}
        if(filters||advanced){
          field("#format","导出格式");field("#mode","输出方式");field("#pltWidth","线宽 (mm)");
          action("#download",null,"export");action("#saveAs");action("#reset");
          if(advanced)run("车缝工作台",()=>location.assign("/ai-artboards/sewing/"),"sew");
        }
        if(page){hint(text($("#details")));action("#overview","全部文件");all("#files button.name").forEach(b=>action(b))}
        break;
      case "sewing":
        if(advanced){action("section a[href$='.zip']","下载桌面脚本","export");run("画板导出工作台",()=>location.assign("/ai-artboards/"),"pen")}
        if(page){hint(text($("#status")));action("#files","选择 SVG 文件","file");action("#folder","选择目录","layers")}
        break;
      case "ru-delivery":
        if(filters){
          section("市场与清单");
          all("#markets button").forEach(b=>action(b,text(b),"world"));
          field("#list-field","车型清单");field("#range","图片范围");
          if(!phone.matches)field("#columns","每行列数");
          action("#reset","重置筛选","reset");
        }
        if(advanced){action("#allrows","全部车型","car");action("#reset","重置筛选","reset");field("#range","图片范围")}
        if(page){
          hint(text($("#summary")));action("#allrows","全部车型","car");
          const list=node("div","sx-index");
          for(const el of all("#rowlist .brand-group")){
            const link=button(text($("summary",el)),"sx-index-row",null,()=>{
              el.open=true;
              queueMicrotask(()=>{
                const entries=all(".model-row",el);
                if(!entries.length)return;
                list.replaceChildren();
                const back=button("全部品牌","sx-action","left",()=>refreshPanel(),"全部品牌");
                list.append(back);
                for(const item of entries)list.append(button(text(item),"sx-index-row","",()=>{dismiss();item.click()},text(item)));
                box.scrollTop=0;
              });
            });
            link.append(node("span","",text($("summary span",el))),node("small","",text($("summary small",el))));
            list.append(link);
          }
          box.append(list);
        }
        break;
      case "listing-checker":
        if(page||advanced){action("#new-batch","新建批次","file");action("#batch-trash",null,"layers")}
        if(advanced){action("#edit-model",null,"layers");action("#edit-vocabulary",null,"list");action("#purge-trash")}
        if(filters){
          field("#batch-state","批次状态");field("#status","图片状态");field("#dir-search","搜索目录");
          if(input()!==$("#batch-search"))field("#batch-search","搜索批次");
          action("#batch-trash");
        }
        if(page)hint(text($("#message")));
        break;
      case "car-logos":
        if(page)hint(text($("#directory-status")));
        if(advanced)run("返回品牌列表顶部",()=>scrollTo({top:0,behavior:animations()?"smooth":"auto"}),"list");
        break;
    }
    if(filters)run("完成",()=>{},"check").classList.add("sx-done");
  }

  function submit(){
    const src=input();
    if(!src||src.disabled)return;
    if(src.value!==search.value)change(src,search.value);
    clear.hidden=!search.value;
    if(key==="keyword-analysis"&&search.value)$("#terms")?.scrollIntoView({block:"start"});
    if(key==="brand-store")suggest();
    if(key==="product-center"||key==="car-cover-asins"||key==="car-logos")window.scrollTo(0,0);
    showBar(true);
  }
  function suggest(){
    const results=all("#store-results a");
    suggestions.replaceChildren();
    for(const a of results.slice(0,8)){
      const link=node("a","",a.children.length>1?Array.from(a.children).map(text).join(" · "):text(a));link.href=a.href;
      link.onclick=()=>{suggestions.hidden=true;search.blur()};
      suggestions.append(link);
    }
    suggestions.hidden=!search.value.trim()||!suggestions.childElementCount;
  }
  search.addEventListener("input",e=>{if(!e.isComposing)submit()});
  search.addEventListener("compositionend",submit);
  search.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==="Escape"){
      if(search.value){search.value="";submit()}else search.blur();
    }
    if(e.key==="Enter"){
      e.preventDefault();submit();
      if(!suggestions.hidden)$("a",suggestions)?.click();
      search.blur();
    }
  };
  document.addEventListener("pointerdown",e=>{if(!bar.contains(e.target))suggestions.hidden=true});
  document.addEventListener("keydown",e=>{
    if(e.key!=="/"||e.ctrlKey||e.altKey||e.metaKey||e.target.closest("input,textarea,select,[contenteditable=true]")||$("dialog[open]")||bar.hidden)return;
    e.preventDefault();e.stopImmediatePropagation();showBar(true);search.focus();
  },true);
  function showBar(on){
    host.classList.toggle("sx-away",!on&&!bar.contains(document.activeElement)&&suggestions.hidden);
  }
  const positions=new WeakMap();
  function scroll(event){
    if(!phone.matches||drawer.open)return;
    const area=event.target.nodeType===9?event.target.scrollingElement:event.target;
    if(!area||area.closest?.("#sx,dialog"))return;
    const before=positions.get(area)||0,y=Math.max(0,area.scrollTop);
    if(y<38||y<before-5){showBar(true);positions.set(area,y)}
    else if(y>before+9){if(y>90)showBar(false);positions.set(area,y)}
  }
  document.addEventListener("scroll",scroll,{capture:true,passive:true});
  function keyboard(){
    const field=document.activeElement?.matches("input:not([type=button],[type=file],[type=checkbox],[type=radio]),textarea");
    const viewport=window.visualViewport;
    const lift=viewport?Math.max(0,innerHeight-viewport.height-viewport.offsetTop):0;
    host.style.setProperty("--sx-keyboard",Math.round(lift)+"px");
    host.classList.toggle("sx-typing",!!field && phone.matches&&(lift>55||search===document.activeElement));
    if(field)showBar(true);
  }
  visualViewport?.addEventListener("resize",keyboard);
  document.addEventListener("focusin",keyboard);
  document.addEventListener("focusout",()=>requestAnimationFrame(keyboard));
  // Keep complete search coverage by handing all values to each site's own search.
  function label(){
    switch(key){
      case "product-center":return text($("#tabs .on"))+" · "+(text($("#count")).split(" ·")[0]||"");
      case "car-cover-asins":return text($("#heading"))||"车型与关键词";
      case "keyword-analysis":return "搜索词与投放表现";
      case "keyword-inspector":return text($("#path"))||document.title;
      case "brand-store":return text($("#app h1"))||"Tozaroa";
      case "fba-labels":return text($("#breadcrumb"))||"生成流程";
      case "ai-artboards":return (text($("#fileCount"))||"0")+" 个文件";
      case "sewing":return "SVG 优化与导出";
      case "ru-delivery":return text($("#gallery-title"))||"车型图库";
      case "listing-checker":return text($("#batch-title"))||text($("#batch-count"))||"检查批次";
      case "car-logos":return text($("#directory-status"));
      case "home":return "站点导航";
    }
  }
  let lastSource,observedFrame;
  const fast={
    "product-center":["#actions .primary","新增商品","box"],
    "car-cover-asins":["#currentExport","导出当前车型","export"],
    "keyword-analysis":['[data-act="report-upload"]',"导入 CSV","file"],
    "ai-artboards":["#addFiles","添加文件","file"],
    "listing-checker":["#new-batch","新建批次","file"]
  }[key];
  function sync(){
    if(frame()&&frame()!==observedFrame){
      observedFrame=frame();
      observedFrame.addEventListener("load",connectReport);connectReport();
    }
    const src=input();
    if(src!==lastSource){lastSource=src;showBar(true)}
    const has=!!src&&!src.closest("[hidden]");
    bar.hidden=!has;
    root.dataset.sxSearch=has?"on":"off";
    if(has){
      search.placeholder=placeholder||src.placeholder||"搜索";
      if(key==="keyword-inspector"||key==="listing-checker")search.placeholder=src.placeholder||placeholder;
      search.setAttribute("aria-label",search.placeholder);
      search.disabled=src.disabled;
      if(document.activeElement!==search&&search.value!==src.value)search.value=src.value;
      clear.hidden=!search.value;
    }
    const filterable=["product-center","car-cover-asins","keyword-analysis","ai-artboards","ru-delivery","listing-checker","fba-labels"].includes(key)
      ||key==="keyword-inspector"&&!!$("#anchor,#scope,#stratum-filter,#catalog-type,#keyword-asin",report());
    filter.hidden=!filterable;lens.hidden=filterable;
    const subtitle=label()||groupNames[group];
    if(sub.textContent!==subtitle)sub.textContent=subtitle;
    center.setAttribute("aria-label",title+"，"+subtitle);
    quick.hidden=true;
    if(fast){
      const target=$(fast[0]);
      if(target&&!target.closest("[hidden]")){
        quick.target=target;quick.hidden=false;
        const caption=key==="product-center"?text(target):fast[1];
        if(quick.title!==caption){
          quick.title=caption;quick.setAttribute("aria-label",caption);
          quick.innerHTML=icon(["product-center","ai-artboards","listing-checker"].includes(key)?"plus":fast[2],18);quick.append(node("span","",caption));
        }
        quick.disabled=target.disabled;
      }
    }
    root.toggleAttribute("data-sx-quick",!quick.hidden);
    if(key==="product-center")productRows();
    if(key==="car-cover-asins")asinRows();
    if(key==="listing-checker")listingRows();
    watchPage();
  }
  function connectReport(){
    const doc=report();
    if(!doc||!doc.body||doc.getElementById("sx-frame-styles"))return;
    const style=doc.createElement("style");
    style.id="sx-frame-styles";
    style.textContent=`
      @media screen{
        html{--sx-card:#fff;--sx-bg:#f1f4f9;--sx-text:#162539;--sx-line:#dce3ed}
        html[data-sx-night]{--sx-card:#161f2d;--sx-bg:#0e141e;--sx-text:#eef4ff;--sx-line:#33435a;color-scheme:dark}
        html body{background:var(--sx-bg);color:var(--sx-text)}
        html :is(.panel,table,td,aside,dialog,select,input,main>.head,.filters,.anchor-panel){color:var(--sx-text);background-color:var(--sx-card);border-color:var(--sx-line)}
        body #query,body #keyword-query,body #asin-query{display:none}
        body label:has(>#query),body label:has(>#keyword-query),body label:has(>#asin-query){display:none}
        body .panel{border-radius:16px}
        html body :is(th,th button){background:#1c385c;color:white}
        html[data-sx-night] body :is(.toolbar,.anchor-bar,.controls,.stat,.table-wrap,.table-scroll,.pagebar,.pager,.note,.summary,tbody td){background:var(--sx-card);color:var(--sx-text);border-color:var(--sx-line)}
        html[data-sx-night] body :is(label,small,summary,p,h1,h2,h3,input,select,td a,td button,.hint,.muted){color:var(--sx-text)}
        html[data-sx-night] body :is(button:not(.primary),input,select){color:var(--sx-text);background:var(--sx-bg);border-color:var(--sx-line)}
        body tbody tr:hover td{background:var(--sx-bg)}
      }
      @media(max-width:760px){
        html body{min-width:0;margin:0}
        html main{padding:6px;min-width:0;max-width:100vw}
        body .hero:has(#export-all),body .toolbar:has(#min-volume),body .anchor-bar:has(#anchor),body .filters:has(#min-volume),body .anchor:has(#anchor),body .anchor-panel:has(#anchor){display:none!important}
        body .panel:has(#column-filter-row) .pagination,body .context:has(#count) span:nth-child(2){display:none}
        body .panel:has(#column-filter-row) .table-scroll{max-height:calc(100dvh - 100px);height:auto;overscroll-behavior:contain}
        body :is(.table-wrap,.table-scroll,.grid){max-width:100%;overflow:auto}
        body :is(td,th){font-size:13px;padding-block:9px}
        body :is(.drawer,dialog[open]){inset:auto 0 0;margin:0;width:100%;max-width:100vw;max-height:88dvh;border-radius:20px 20px 0 0}
      }`;
    doc.head.append(style);doc.documentElement.toggleAttribute("data-sx-night",ui.dark);
    doc.addEventListener("scroll",scroll,{capture:true,passive:true});
    const table=$(".table-scroll:has(#column-filter-row) tbody",doc);
    if(table)new MutationObserver(schedule).observe(table,{childList:true});
    doc.addEventListener("input",schedule);
    doc.addEventListener("click",schedule);
    schedule();
  }
  function productRows(){
    for(const tr of all("#content tbody tr:not([data-sx-ready])")){
      const open=$("button[data-op]",tr);
      if(!open)continue;
      tr.dataset.sxReady=open.dataset.op;
      tr.tabIndex=0;
      tr.onclick=e=>{if(!e.target.closest("button,input,a,select")){tr.focus({preventScroll:true});open.click()}};
      tr.onkeydown=e=>{if(e.target===tr&&["Enter"," "].includes(e.key)){e.preventDefault();open.click()}};
    }
    const modal=$("#modal");
    if(!modal?.open)return;
    for(const item of all("#body .fields label:not([data-sx-field])")){
      item.dataset.sxField="";
      if(text($("b",item))==="—")item.classList.add("sx-missing");
    }
    for(const h of all("#body h2")){
      if(h.nextElementSibling?.matches("h2")||/图片\s*·\s*0$/.test(text(h)))h.classList.add("sx-missing");
    }
  }
  function asinRows(){
    for(const tr of all("main tbody tr:not([data-sx-ready])")){
      const cells=[...tr.cells];
      if(cells.length<6)continue;
      tr.dataset.sxReady="asin";
      for(const [i,name] of [[0,"code"],[-5,"title"],[-4,"brand"],[-2,"price"],[-1,"rank"]])cells.at(i).dataset.sxCell=name;
    }
  }
  function listingRows(){
    for(const tr of all("#batch-list tr:not([data-sx-ready])")){
      tr.dataset.sxReady="listing";
      if(!tr.querySelector("button"))continue;
      tr.addEventListener("click",event=>{
        if(!event.target.closest("button,input,a,select,summary")&&!tr.hasAttribute("tabindex")){
          const open=all("button",tr).find(b=>/查看|打开/.test(text(b)));
          if(open&&!open.disabled)open.click();
        }
      });
    }
  }
  // Retain previous rendered rows when an existing pager appends the next batch.
  // Selecting a new filter invokes the original renderer and discards old results.
  let watched,observer,busy=false;
  function paging(){
    if(key==="keyword-inspector"){
      const doc=report();
      return [$(".table-scroll:has(#column-filter-row) tbody",doc),$("#next",doc)];
    }
    if(key==="product-center")return [$("#content tbody,#content .grid"),$('#actions [data-op=next]')];
    if(key==="car-cover-asins")return [$("main tbody"),$("#next")];
    if(key==="ru-delivery")return [$("#content"),$("#toolbar button:last-child")];
    if(key==="listing-checker")return [$("#results:not([hidden]) #rows"),$("#next")];
    return [];
  }
  function watchPage(){
    if(!["keyword-inspector","product-center","car-cover-asins","ru-delivery","listing-checker"].includes(key)||!("IntersectionObserver" in window))return;
    const [list,next]=paging();
    const last=phone.matches&&!next?.disabled&&next&&list?.lastElementChild;
    if(last===watched)return;
    observer?.disconnect();watched=last;
    if(!last)return;
    observer=new IntersectionObserver(entries=>{
      if(!entries.some(r=>r.isIntersecting)||!last.isConnected||busy||!phone.matches||next.disabled||document.querySelector("dialog[open]"))return;
      if(paging()[0]!==list||paging()[1]!==next)return;
      busy=true;observer.disconnect();
      const rows=Array.from(list.children);
      const scroller=list.closest(".table-scroll"),pos=scroller?.scrollTop;
      const y=window.scrollY,focus=document.activeElement;
      next.click();
      const [more]=paging();
      if(more&&more.children.length&&!more.contains(last)){
        more.prepend(...rows);
        if(scroller)scroller.scrollTop=pos;
        if(key==="product-center")$("#count").textContent=text($("#count")).replace(/^\d+–/,"1–");
        if(key==="listing-checker")$("#page-info").textContent=text($("#page-info")).replace(/^\d+–/,"1–");
        if(key==="ru-delivery"&&focus?.isConnected)focus.focus({preventScroll:true});
        window.scrollTo({top:y,behavior:"instant"});
      }
      busy=false;watched=null;schedule();
    },{rootMargin:"0px 0px 280px"});
    observer.observe(last);
  }
  let queued=false;
  function schedule(){
    if(queued)return;
    queued=true;requestAnimationFrame(()=>{queued=false;sync()});
  }
  function nativeDismiss(dialog){
    if(dialog===drawer)return dismiss();
    if(dialog.dataset.sxEdited==="true")return;
    if(dialog.requestClose)dialog.requestClose();else dialog.close();
  }
  function bindDrag(dialog){
    if(dialog.dataset.sxGestures)return;
    dialog.dataset.sxGestures="yes";
    let drag;
    dialog.addEventListener("pointerdown",e=>{
      if(!phone.matches||!e.isPrimary||e.button!==0||e.target.closest("button,input,summary,textarea,select,form,.canvas"))return;
      if(e.target.closest("a")&&!dialog.classList.contains("sx-nav"))return;
      if(dialog!==drawer&&e.clientY>dialog.getBoundingClientRect().top+54)return;
      drag={x:e.clientX,y:e.clientY,id:e.pointerId,side:dialog.classList.contains("sx-nav")};
    });
    dialog.addEventListener("pointermove",e=>{
      if(drag?.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.abs(dx)+Math.abs(dy)<9)return;
      if(drag.side?Math.abs(dx)<Math.abs(dy):Math.abs(dx)>Math.abs(dy)){dialog.style.removeProperty("translate");drag=null;return}
      if(!dialog.hasPointerCapture(e.pointerId))dialog.setPointerCapture(e.pointerId);
      if(animations())dialog.style.translate=drag.side?Math.min(0,dx)+"px 0":"0 "+Math.max(0,dy)+"px";
    });
    function end(e){
      if(drag?.id!==e.pointerId)return;
      const distance=drag.side?drag.x-e.clientX:e.clientY-drag.y;
      dialog.style.removeProperty("translate");drag=null;
      if(e.type!=="pointerup")return;
      if(distance>65){
        if(dialog.classList.contains("sx-high"))dialog.classList.remove("sx-high");
        else nativeDismiss(dialog);
      }else if(distance< -52&&!dialog.classList.contains("sx-nav"))dialog.classList.add("sx-high");
    }
    dialog.addEventListener("pointerup",end);
    dialog.addEventListener("pointercancel",end);
    dialog.addEventListener("input",e=>{
      if(dialog!==drawer&&e.target.matches('textarea,input:not([type=search]),select'))dialog.dataset.sxEdited="true";
    });
    dialog.addEventListener("close",()=>{delete dialog.dataset.sxEdited;dialog.classList.remove("sx-high")});
    if(dialog!==drawer)dialog.addEventListener("click",e=>{
      if(!dialog.open||e.target!==dialog)return;
      const b=dialog.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)nativeDismiss(dialog);
    });
    const grip=node("button","sx-grip");
    if(dialog!==drawer&&dialog.id!=="lightbox"){
      grip.type="button";grip.setAttribute("aria-label","展开或恢复高度");
      grip.onclick=()=>dialog.classList.toggle("sx-high");
      dialog.prepend(grip);
      grip.addEventListener("pointerdown",e=>{
        if(e.isPrimary)drag={x:e.clientX,y:e.clientY,id:e.pointerId,side:false};
      });
      grip.addEventListener("pointerup",e=>{
        if(drag?.id===e.pointerId&&drag.y-e.clientY>48)dialog.classList.add("sx-high");
      });
    }
  }

  // Isolate same-document Back while a transient navigation panel or preview is open.
  let marker,sequence=0;
  function mark(dialog){
    if(marker||!phone.matches||location.protocol==="file:"||dialog.classList.contains("picture-sheet"))return;
    if(dialog!==drawer&&dialog.querySelector("form,textarea,input[type=file]"))return;
    const id=Date.now()+"-"+(++sequence);
    const href=location.href;
    try{history.pushState({...history.state,sxOpen:id},"")}catch{return}
    marker={dialog,id,href};
    dialog.addEventListener("close",()=>{
      if(marker?.id!==id)return;
      if(history.state?.sxOpen===id&&location.href===href)history.back();
      else marker=null;
    },{once:true});
  }
  window.addEventListener("popstate",event=>{
    if(!marker||history.state?.sxOpen===marker.id)return;
    const {dialog,href}=marker;marker=null;
    if(location.href===href)event.stopImmediatePropagation();
    if(dialog.open)nativeDismiss(dialog);
  },true);
  document.addEventListener("toggle",e=>{
    const d=e.target;
    if(e.newState!=="open"||!d.matches("dialog[open]")||d.classList.contains("record-sheet"))return;
    bindDrag(d);mark(d);
  },true);

  // Zoom around the two-finger midpoint. The original delivery page still owns the
  // current file, permission checks, captions and previous/next selection.
  function deliveryZoom(){
    const viewer=$("#lightbox"),canvas=$("#lightbox .canvas"),image=$("#original");
    if(!canvas||!viewer||!image)return;
    const points=new Map();
    let start,origin,x=0,y=0,z=1;
    function reset(){x=y=0;z=1;image.style.removeProperty("transform");points.clear();start=null}
    function pair(){
      const [a,b]=points.values(),rect=canvas.getBoundingClientRect();
      return {x:(a.x+b.x-rect.left-rect.right)/2,y:(a.y+b.y-rect.top-rect.bottom)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    canvas.addEventListener("pointerdown",e=>{
      if(!phone.matches||points.size>=2)return;
      canvas.setPointerCapture(e.pointerId);
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(points.size===2){origin={...pair(),z,tx:x,ty:y};start=null}
      else start={x:e.clientX,y:e.clientY,tx:x,ty:y,time:e.timeStamp};
    });
    canvas.addEventListener("pointermove",e=>{
      if(!points.has(e.pointerId))return;
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(points.size===2){
        const p=pair();z=Math.max(1,Math.min(6,origin.z*p.d/origin.d));
        x=p.x-(origin.x-origin.tx)*z/origin.z;y=p.y-(origin.y-origin.ty)*z/origin.z;
      }else if(start){x=start.tx+e.clientX-start.x;y=start.ty+e.clientY-start.y}
      const clamp=(v,m)=>Math.min(m,Math.max(-m,v));
      x=clamp(x,canvas.clientWidth*(z-1)/2);y=clamp(y,canvas.clientHeight*(z-1)/2);
      image.style.transform="translate("+x+"px,"+y+"px) scale("+z+")";
    });
    function end(e){
      if(!points.delete(e.pointerId)||points.size||!start)return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      if(e.type==="pointerup"){
        if(dy>75&&dy>Math.abs(dx)*1.25&&(z<=1.01||e.timeStamp-start.time<340))viewer.close();
        else if(z<=1.01&&Math.abs(dx)>Math.max(Math.abs(dy)*1.3,44))$(dx>0?"#prev":"#next").click();
      }
      start=null;
    }
    canvas.addEventListener("pointerup",end);canvas.addEventListener("pointercancel",end);
    viewer.addEventListener("close",reset);image.addEventListener("load",reset);canvas.ondblclick=reset;
  }
  function pictures(){
    if(!["product-center","brand-store","listing-checker","car-logos","ai-artboards"].includes(key))return;
    const base="/car/assets/app/car-sheet.";
    const css=node("link");css.rel="stylesheet";css.href=base+"css?v=1c4ae09caf6e";
    const script=node("script");script.src=base+"js?v=603dca27d87e";
    document.head.append(css,script);
    document.addEventListener("click",e=>{
      if(!phone.matches||!window.CarSheet?.photos||e.ctrlKey||e.metaKey||e.shiftKey)return;
      const trigger=e.target.closest("a.logo-preview,#modal #body>img,#detail-body img,#detail .sheet img,.product-gallery img,.product-detail img");
      if(!trigger)return;
      const row=trigger.closest(".brand-row");
      const list=row?all("a.logo-preview",row):[trigger];
      const items=list.map(el=>{
        const img=el.matches("img")?el:$("img",el);
        return {preview:img?.currentSrc||img?.src,full:el.href||img?.src,label:row?text($("h2",row)):img?.alt||title,
          note:row?all(".logo-caption p",el.parentElement).map(text).join(" · "):""};
      });
      if(items.every(x=>x.preview)&&CarSheet.photos(trigger,items,list.indexOf(trigger))){
        e.preventDefault();e.stopImmediatePropagation();
      }
    },true);
  }
  function install(){
    if(!document.body||$("#sx"))return;
    if(key==="keyword-inspector"&&!$("#shell"))connectReport();
    if(key==="home"&&!$("#directory-query"))return;
    if(group>=0)remember([here,...recents().filter(p=>p!==here)]);
    document.body.append(host);root.dataset.workspace=key;
    if(key==="ru-delivery")deliveryZoom();
    if(key==="sewing"){
      all("#convert input[type=file]").forEach((field,i)=>{
        const label=field.closest("label");
        label.classList.add("sx-upload");
        label.firstChild.textContent="";
        const copy=node("strong","",i?"选择目录":"选择 SVG 文件");
        copy.insertAdjacentHTML("afterbegin",icon(i?"layers":"file",22));
        label.prepend(copy);
        const result=node("small","",i?"批量处理子目录":"支持多选");
        label.append(result);
        field.addEventListener("change",()=>{
          for(const input of all(".sx-upload input")){
            const n=input.files.length;
            $("small",input.parentElement).textContent=n===1?input.files[0].name:n?n+" 个文件":input.id==="folder"?"批量处理子目录":"支持多选";
          }
        });
      });
    }
    function appearance(){
      const doc=report();
      if(doc&&doc!==document)doc.documentElement?.toggleAttribute("data-sx-night",ui.dark);
      if(key==="fba-labels"){
        const theme=ui.dark?"dark":"light";
        if(document.documentElement.dataset.theme!==theme)$('.theme-switch [data-theme="'+theme+'"]')?.click();
      }
    }
    appearance();window.addEventListener("site-appearance",appearance);
    pictures();sync();
    const updates=new MutationObserver(records=>{
      if(records.some(item=>!host.contains(item.target)&&!item.target.closest?.(".picture-sheet")))schedule();
    });
    updates.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden","disabled","aria-current","aria-pressed"]});
    window.addEventListener("resize",schedule);
    phone.addEventListener("change",()=>{dismiss();keyboard();showBar(true);schedule()});
    window.addEventListener("pageshow",()=>{showBar(true);schedule()});
    document.addEventListener("change",e=>{if(!host.contains(e.target))schedule()});
    document.addEventListener("click",e=>{if(!host.contains(e.target))schedule()});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
})();
