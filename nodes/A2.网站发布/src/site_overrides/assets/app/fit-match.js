/* Suggestions only. Never promote a simulated fit to a verified vehicle link. */
(() => {
  const {sizes,patterns,makes}=window.FitCatalog;
  const norm=s=>String(s||"").normalize("NFKC").toUpperCase().replace(/[\s_./–—-]+/g,"");
  const size=value=>{
    const key=norm(value);
    if(key==="4L")return sizes.includes("4L-0")?"4L-0":"";
    return sizes.find(code=>norm(code)===key)||"";
  };
  const pattern=id=>patterns.find(r=>r.id===id);
  const path=params=>"size-match.html?"+new URLSearchParams({view:"full",...params});
  function patternLink(item){
    if(item?.size)return path({q:`SIZE="${item.size}"`});
    if(!item?.model)return "";
    return path({q:item.make+" "+item.model,make:item.make,model:item.model,pattern:item.id});
  }
  const patternsFor=v=>patterns.filter(item=>{
    if(v?.market!=="US")return false;
    if(item.size)return item.basis==="同码" && item.size===size(v.auto_size);
    return item.make===v.make && item.model===v.model && (!item.years.length||item.years.some(y=>v.year>=+y.start&&v.year<=+y.end));
  });
  const files=new Map();
  async function records(make){
    const data=await Promise.all(makes[make].map(file=>{
      if(!files.has(file)){
        const pending=fetch("data/generated/"+file).then(r=>{
          if(!r.ok)throw new Error("车型数据不可用");
          return r.json();
        }).catch(err=>{files.delete(file);throw err});
        files.set(file,pending);
      }
      return files.get(file);
    }));
    return data.flatMap(d=>d.records);
  }
  // A year in parentheses after the model year is a file annotation, not a range end.
  function primaryYearName(name){
    return String(name||"").normalize("NFKC").replace(/\b((?:19|20)\d\d)\s*\(\s*(?:19|20)\d\d\s*\)/g,"$1");
  }
  function parse(name){
    const clean=primaryYearName(name).replace(/\.\d{3}$/,"").replace(/[_\s]+/g," ").toUpperCase()
      .replace(/\b(?:CHEVY|CHEVOLET)\b/g,"CHEVROLET").replace(/\bODESSEY\b/,"ODYSSEY")
      .replace(/\bGRAN TURISMO\b/,"GT").replace(/\bSUPERCREW\b/,"CREW")
      .replace(/\bREG\b/,"REGULAR").replace(/\bLB(?=\d)/,"BED ");
    const years=clean.match(/\b(?:19|20)\d\d\b/g)?.map(Number)||[];
    const tokens=clean.replace(/\b(?:19|20)\d\d\b/g," ").replace(/[()]/g," ").trim();
    const key=norm(tokens);
    const make=Object.keys(makes).filter(m=>key.startsWith(norm(m))).sort((a,b)=>b.length-a.length)[0];
    const cab=clean.match(/\b(CREW|SUPERCAB|REGULAR|EXTENDED|KING)\b/)?.[1];
    const bed=clean.match(/\b(?:BED|CREW|REGULAR|EXTENDED|SUPERCAB|KING)\s+(\d(?:\.\d)?)\b/)?.[1];
    return {make,key:key.slice(norm(make).length),years,cab,bed,clean};
  }
  function modelScore(raw,r){
    const model=norm(r.model);
    if(raw.key===model)return 200+model.length;
    if(raw.key.startsWith(model))return 100+model.length;
    if(r.make==="Mercedes-Benz" && model.endsWith("CLASS") && raw.key===model.slice(0,-5))return 90;
    if(model==="F250F350SUPERDUTY" && /^F(?:250|350)/.test(raw.key))return 95;
    return 0;
  }
  function score(raw,r){
    const trim=norm(r.values["版本"]);
    if(raw.cab && norm(r.cab).replace("SUPERCREW","CREW")!==raw.cab)return -1;
    if(raw.bed && Number(raw.bed)!==Number(r.bed))return -1;
    const body=raw.clean.match(/\b(COUPE|SEDAN|SUV|HATCHBACK)\b/)?.[1];
    if(body && body!==norm(r.type))return -1;
    if(/\bRAPTOR R\b/.test(raw.clean)&&trim!=="R")return -1;
    if(/\bGT\b/.test(raw.clean)&&trim!=="GT")return -1;
    return trim && raw.key.endsWith(trim)?2:1;
  }
  async function suggest(f){
    if(f.vehicle?.vehicle_id || f.links?.length || f.market!=="US" || !f.model_name)return null;
    const raw=parse(f.model_name);
    if(!raw.make||!raw.key)return null;
    const all=await records(raw.make);
    const best=Math.max(0,...all.map(r=>modelScore(raw,r)));
    if(!best)return null;
    const family=all.filter(r=>modelScore(raw,r)===best);
    if(new Set(family.map(r=>r.model)).size!==1)return null;
    const model=family[0].model;
    const years=family.flatMap(r=>r.years).filter(y=>!raw.years.length || (y>=raw.years[0] && y<=raw.years.at(-1)));
    const year=years.length && raw.years.length?Math.max(...years):null;
    const choices=family.filter(r=>!year||r.years.includes(year));
    const top=Math.max(0,...choices.map(r=>score(raw,r)));
    const matches=choices.filter(r=>score(raw,r)===top);
    const winner=year && top && matches.length===1?matches[0]:null;
    const query=[year,raw.make,model].filter(Boolean).join(" ");
    const params={q:query,make:raw.make,model,kind:family[0].type==="Pickup"?"pick":"nonpick"};
    if(winner)params.dimension=winner.values["DIMENSION-ID"];
    const detail=winner?[winner.cab,winner.bed,winner.values["版本"],winner.type].filter(Boolean).join(" · "):"";
    const status=winner?"配置建议":!years.length?"年款待核":!top?"规格待核":"同车系";
    return {model,year,query,detail,status,href:path(params),dimension:params.dimension};
  }
  async function enrich(item){
    try{item.suggestion=await suggest(item)}catch{item.suggestion=null}
    return item;
  }
  window.FitMatch={records,primaryYearName,norm,size,pattern,patternLink,patternsFor,suggest,enrich};
})();
