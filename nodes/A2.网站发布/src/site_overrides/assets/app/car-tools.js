// Adapt sibling car tools without duplicating their data loaders or exports.
(() => {
  const tool=document.currentScript.dataset.tool;
  const mobile=window.CarMobile;
  if(!mobile)return;
  const narrow=matchMedia("(max-width:760px)");
  const continuous=()=>narrow.matches && self===top;
  window.CarTools={continuous};
  const $=selector=>document.querySelector(selector);
  const all=selector=>[...document.querySelectorAll(selector)];
  const text=selector=>$(selector)?.textContent.trim()||"";
  const labels={ref:"尺码参考",batch:"批次尺码适配",charts:"尺码表",eu:"EU 车型代际",sales:"销量 BI"};
  const original={ref:"[data-ref-query]",batch:"#q",eu:"#query",sales:"#search"};
  const counters={ref:".ref-count",batch:"#count",eu:"#status",charts:".size-charts-panel",sales:"#status"};
  const stash=document.createElement("div");
  stash.hidden=true;
  document.body.append(stash);
  const trigger=(name,run)=>{
    const b=document.createElement("button");
    b.type="button";
    b.setAttribute("aria-label",name);
    b.onclick=run;
    stash.append(b);
    return b;
  };
  const filter=trigger("筛选",openFilters),more=trigger("高级操作",openMore);
  more.innerHTML=SiteUI.icon("more",22);
  function selectText(sel){return $(sel)?.selectedOptions[0]?.textContent||""}
  function status(){
    switch(tool){
      case "ref":return [text(".ref-scope.is-current strong"),text(".ref-count").split("/")[0].trim()+" 条"].join(" · ");
      case "batch":return [text("#title"),text("#count")].join(" · ");
      case "charts":return [selectText("[data-chart-market]"),selectText("[data-chart-store]")].join(" · ");
      case "sales":return [text('#categories [aria-pressed="true"]'),text("#status").split("·")[0]].join(" · ");
      case "eu":return selectText("#scope")+" · "+text("#status");
    }
  }
  function update(){
    if(!continuous()||!$(counters[tool]))return;
    document.documentElement.dataset.carTool=tool;
    const search=original[tool]?$(original[tool]):null;
    const info={ref:".ref-source",batch:"#note",eu:".sheet thead",sales:"#status",charts:".size-chart-filters span"};
    mobile.list({title:labels[tool],subtitle:status(),info:[text(info[tool])],filter,more,search});
  }
  function field(d,selector,label){
    const ctrl=$(selector);
    if(!ctrl)return;
    const row=document.createElement("label");
    row.className="tool-field";
    row.textContent=label;
    const copy=ctrl.cloneNode(true);
    copy.removeAttribute("id");
    for(const key of Object.keys(copy.dataset))delete copy.dataset[key];
    copy.value=ctrl.value;
    copy.setAttribute("aria-label",label);
    const apply=()=>{
      ctrl.value=copy.value;
      ctrl.dispatchEvent(new Event(ctrl.oninput?"input":"change",{bubbles:true}));
      update();
    };
    if(ctrl.localName==="input")copy.oninput=apply;
    else copy.onchange=apply;
    row.append(copy);
    d.append(row);
  }
  function action(d,label,run){
    const b=document.createElement("button");
    b.className="mw-action";b.textContent=label;
    b.onclick=()=>{d.close();run?.();update()};
    d.append(b);
  }
  function choices(d,selector){
    const group=document.createElement("div");
    group.className="tool-choices";
    for(const ctrl of all(selector)){
      const b=document.createElement("button");
      b.type="button";
      b.textContent=ctrl.querySelector("strong")?.textContent||ctrl.textContent.trim();
      b.setAttribute("aria-pressed",String(ctrl.matches('[aria-pressed=true],[aria-current=page]')));
      b.onclick=()=>{d.close();ctrl.click();update()};
      group.append(b);
    }
    d.append(group);
  }
  function openFilters(){
    if(tool==="sales")return $("#openFilters").click();
    const d=mobile.sheet("筛选");
    const controls={
      ref:[["[data-ref-category]","车型分类"],["[data-ref-order]","排序"]],
      batch:[["#year","年款"],["#size","尺码"],["#status","结果状态"]],
      eu:[["#scope","核对范围"]]
    };
    for(const [sel,label] of controls[tool])field(d,sel,label);
    const row=document.createElement("div");
    row.className="tool-controls";
    const reset=document.createElement("button");
    reset.textContent="重置";
    reset.onclick=()=>{
      if(tool==="eu"){
        $("#query").value="";$("#scope").value="all";$("#scope").dispatchEvent(new Event("input"));
      }else $(tool==="ref"?"[data-ref-reset]":"#reset").click();
      d.close();update();
    };
    const done=document.createElement("button");
    done.textContent="查看结果";
    done.onclick=()=>d.close();
    row.append(reset,done);d.append(row);
  }
  function openMore(){
    const d=mobile.sheet("高级操作");
    if(tool==="ref"){
      choices(d,".ref-scope");
      action(d,"查看尺码表",()=>location.assign("size-chart.html?store="+(new URLSearchParams(location.search).get("store")||"US")));
    }
    if(tool==="batch"){
      choices(d,"[data-batch]");
      action(d,"导出筛选结果",()=>$("#export").click());
    }
    if(tool==="eu")action(d,"返回欧洲车型",()=>location.assign("size-match.html?market=EU"));
    if(tool==="charts"){
      field(d,"[data-chart-market]","国家与市场");
      field(d,"[data-chart-store]","批次");
      d.querySelector('[aria-label="国家与市场"]')?.addEventListener("change",()=>{
        const store=d.querySelector('[aria-label="批次"]');
        if(!store)return;
        const current=$("[data-chart-store]");
        store.closest("label").remove();
        if(current)field(d,"[data-chart-store]","批次");
      });
      choices(d,"[data-chart-scale]");
      action(d,"查看图表",null);
    }
    if(tool==="sales"){
      choices(d,"#categories button");
      choices(d,"#scope button");
      for(const [key,name] of [["start","起始日期"],["end","结束日期"],["year","车型年款"]])field(d,"#"+key,name);
      action(d,"导出 CSV",()=>$("#download").click());
      action(d,"重置筛选",()=>$("#reset").click());
    }
    const theme=document.createElement("div");
    theme.className="mw-theme";
    theme.innerHTML=SiteUI.modes();
    d.append(theme);
    SiteUI.bindModes(theme);
  }
  function mount(){
    let counter;
    const watch=new MutationObserver(update);
    function attach(){
      const current=$(counters[tool]);
      if(!current||current===counter)return;
      counter=current;
      watch.disconnect();
      watch.observe(current,{childList:true,characterData:true,subtree:true});
      update();
    }
    attach();
    if($("#app"))new MutationObserver(attach).observe($("#app"),{childList:true,subtree:true});
    const table=tool==="batch"?$(".grid"):tool==="eu"?$(".sheet"):null;
    if(table){
      let busy=false;
      table.addEventListener("scroll",()=>{
        if(!continuous())return;
        mobile.follow(table.scrollTop);
        if(busy||$("#next").disabled||table.scrollHeight-table.clientHeight-table.scrollTop>320)return;
        busy=true;
        $("#next").click();
        requestAnimationFrame(()=>busy=false);
      },{passive:true});
      for(const input of [$(original[tool]),$("#scope")])input?.addEventListener("input",()=>table.scrollTop=0);
    }
    narrow.addEventListener("change",()=>{
      if(!narrow.matches)delete document.documentElement.dataset.carTool;
      if(table)$(original[tool]).dispatchEvent(new Event("input"));
      update();
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);
  else mount();
})();
