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
