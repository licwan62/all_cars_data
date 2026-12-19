// Codes are for display and search only. Preserve source SIZE, rule IDs and API payloads.
(() => {
  const {codes,aliases}=/*SIZE_CATALOG*/null;
  const byCode=new Map(Object.entries(codes).map(([size,code])=>[code,size]));
  const key=value=>String(value??"").trim().toUpperCase();
  function code(value,market){
    const size=key(value);
    return codes[aliases[market]?.[size]||size]||"";
  }
  function raw(value,market){
    const generic=byCode.get(key(value));
    if(!generic)return "";
    const local=aliases[market]||{};
    return Object.keys(local).find(size=>local[size]===generic)||(local[generic]?"":generic);
  }
  const isCode=value=>byCode.has(key(value));
  function label(value,market){
    const id=code(value,market);
    return id?value+" · "+id:value;
  }
  function badge(value,market){
    const id=code(value,market);
    return id?'<span class="size-code-tag">'+id+'</span>':"";
  }
  function query(value,market){
    // Multiword vehicle names (Audi S3, Citroën C3) keep their model semantics.
    const q=value.trim();
    if(isCode(q))return 'SIZE="'+(raw(q,market)||key(q))+'"';
    return value.replace(/(^|[\s,，])(?:SIZE|尺码代码|尺码|适配尺码)\s*[=＝]\s*["“]?([a-z]\d)["”]?(?=$|[\s,，])/gi,
      (all,prefix,id)=>isCode(id)?prefix+'SIZE="'+(raw(id,market)||key(id))+'"':all);
  }
  const patternSizes=item=>item?.size?[item.size]:item?.references||[];
  const isQuery=value=>isCode(value)||/(?:^|[\s,，])(?:SIZE|尺码代码|尺码|适配尺码)\s*[=＝]\s*["“]?([a-z]\d)["”]?(?=$|[\s,，])/i.test(value);
  window.SizeCodes={code,raw,isCode,label,badge,query,patternSizes,isQuery};
})();
