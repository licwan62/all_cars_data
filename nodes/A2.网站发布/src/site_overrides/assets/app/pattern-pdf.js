/* Build in the signed-in browser. No model data or assets leave this origin. */
window.PatternPDF=function({get,overview,exportFile,pdfArchive,pdfURL,selected,scope,rules,canExport,updateExports}){
  const current=get("reportCurrent"),batch=get("reportBatch"),status=get("pdfStatus"),stop=get("stopReport");
  const eligible=()=>scope().filter(r=>overview.cases(r).length);
  const merge=get('reportMerge');
  let job;
  function update(){
    const count=eligible().length;
    const unavailable=!!job||!canExport()||!overview.ready()||!rules();
    current.hidden=!selected();
    current.disabled=unavailable||!overview.cases(selected()).length;
    merge.disabled=batch.disabled=unavailable||!count;
    batch.textContent="批量集成 PDF（"+count+"）";
    if(job)for(const id of ["pdfBatch","pattern-batch"])get(id).disabled=true;
    stop.hidden=!job;
  }
  async function library(){
    if(!window.PDFLib)await new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="assets/vendor/pdf-lib/pdf-lib-1.17.1.min.js";
      script.onload=resolve;
      script.onerror=()=>reject(Error("PDF 组件加载失败，请刷新重试"));
      document.head.append(script);
    });
    return window.PDFLib.PDFDocument;
  }
  async function read(url,signal){
    const res=await fetch(url,{signal,credentials:"same-origin",redirect:"error"});
    if(!res.ok)throw Error("图片或图纸读取失败，请重试");
    return res.blob();
  }
  async function bitmap(url,signal){
    const blob=await read(url,signal);
    if(!blob.type.startsWith("image/"))throw Error("图片不可用，请刷新后重试");
    const img=new Image();
    img.src=URL.createObjectURL(blob);
    try{await img.decode();return img}
    finally{URL.revokeObjectURL(img.src)}
  }
  function sheet(canvas,record,item,index,total,version){
    const ctx=canvas.getContext("2d"),f=record.fitment;
    const v=item.vehicle||{},relation=item.links?.[0]?.type;
    const ink="#142b45",muted="#506780",blue="#1659ac",line="#d7e1eb";
    const box=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
    function text(s,x,y,max,size=22,color=ink,bold=false){
      ctx.font=(bold?"600 ":"400 ")+size+'px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.fillStyle=color;
      ctx.fillText(s,x,y,max);
    }
    ctx.setTransform(canvas.width/1800,0,0,canvas.height/1273,0,0);
    ctx.imageSmoothingQuality="high";
    box(0,0,1800,1273,"white");
    box(55,40,8,86,blue);
    text("套车模拟    /    "+record.id+"    /    "+(record.project==="hail"?"防冰雹通用":record.vehicle),88,65,1230,23,blue,true);
    text(overview.title(item),88,119,1350,39,ink,true);
    text("套车板   "+(index+1)+" / "+total,1500,65,230,23,ink,true);
    text(overview.status(item),1500,117,235,23,relation==="精确模拟"?blue:"#935313",true);
    box(55,149,1690,103,"#eff4fb");
    const facts=[["版型侧片长 × 高",[f.side_panel_length||"—",f.side_panel_height||"—"].join(" × ")+" "+(f.dimension_unit||"cm")],
      [relation==="精确模拟"?"标准车长 × 宽 × 高":"参考车长 × 宽 × 高",v.length_mm?FitLinks.dimensions(v):"未关联"],
      ["模拟原码",SizeCodes.label(item.size,item.market)||"待核"],["数据库推荐",SizeCodes.label(v.auto_size,v.market)||"—"]];
    for(const [i,[name,value]] of facts.entries()){
      const x=[82,496,1085,1435][i],w=[390,555,316,286][i];
      text(name,x,185,w,20,muted);
      text(value,x,228,w,28,ink,true);
    }
    const limits=rules().filter(r=>overview.sizes(record).includes(r["尺码"])).map(r=>SizeCodes.label(r["尺码"])+" "+r["分类"]+" ≤ "+FitLinks.cm(r["长上限"])+" cm");
    text("版型尺码参考    "+(limits.join("   /   ")||"暂无规则"),58,292,1020,21,muted,true);
    const mismatch=v.auto_size&&FitMatch.size(item.size)!==FitMatch.size(v.auto_size);
    text(mismatch?"模拟尺码与数据库推荐不同，保留原始试套结果":"模拟效果仅供参考，实车适配需另行核验",1170,292,565,21,mismatch?"#985013":muted,true);
    const project=version.meta?.project||"";
    const note=item.note||"裁片："+(item.cloth||"未登记");
    const split=note.indexOf("；模拟年款：");
    text(split<0?note:note.slice(0,split),58,1145,1120,22,ink,true);
    text([project,version.meta?.frame!=null?"第 "+version.meta.frame+" 帧":"",item.id.slice(0,8)].filter(Boolean).join("   ·   "),1180,1145,550,18,muted);
    text(split<0?(item.hint?"裁片与图纸关联待核":v.dimension_id||"未关联标准配置"):note.slice(split+1),58,1190,1675,21,muted);
    text("版次 "+f.pdf_sha256.slice(0,16)+"     /     模拟版本 "+item.current.slice(0,12)+"     /     实车"+(item.road_status||"未验证"),58,1239,1610,18,muted);
    return (img,label,i)=>{
      const x=55+(i%3)*570,y=314+Math.floor(i/3)*396;
      box(x,y,550,2,line);
      text(label,x+4,y+32,400,20,muted,true);
      if(!img){text("无此视角",x+202,y+206,190,20,muted);return}
      const scale=Math.min(540/img.width,342/img.height);
      const dw=img.width*scale,dh=img.height*scale;
      ctx.drawImage(img,x+(550-dw)/2,y+40+(342-dh)/2,dw,dh);
    };
  }
  async function report(PDF,record,items,signal,progress,book){
    const original=await (await read(pdfURL(record),signal)).arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",original)),v=>v.toString(16).padStart(2,"0")).join("");
    if(hash!==record.fitment.pdf_sha256)throw Error("图纸版次已变更，请刷新重试");
    const doc=book?.doc||await PDF.create(),source=await PDF.load(original);
    if(!book)doc.setTitle(record.id+" · 版型与套车效果");
    // Insert all vector drawings before all six-view boards, even in a multi-pattern book.
    const font=await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    for(const originalPage of source.getPages()){
      const region=originalPage.getCropBox();
      const form=await doc.embedPage(originalPage,{left:region.x,bottom:region.y,right:region.x+region.width,top:region.y+region.height});
      const sheetSize=region.width>=region.height?[841.89,595.28]:[595.28,841.89];
      const page=book?doc.insertPage(book.front++,sheetSize):doc.addPage(sheetSize);
      const [w,h]=sheetSize,scale=Math.min((w-18)/form.width,(h-40)/form.height);
      page.drawPage(form,{x:(w-form.width*scale)/2,y:26+(h-26-form.height*scale)/2,width:form.width*scale,height:form.height*scale});
      const f=record.fitment;
      const spec=[record.id,f.side_panel_length+" x "+f.side_panel_height+" "+(f.dimension_unit||"cm"),items.length+" CASE"+(items.length===1?"":"S")].join("     /     ");
      page.drawText(spec.replace(/厘米/g,"cm").replace(/[^ -~]/g,""),{x:18,y:10,size:10,font,color:PDFLib.rgb(.09,.24,.4)});
    }
    const canvas=document.createElement("canvas");
    canvas.width=2700;canvas.height=1910;
    try{
      for(const [i,item] of items.entries()){
        progress(i);
        const version=await overview.version(item,signal);
        const draw=sheet(canvas,record,item,i,items.length,version);
        let count=0;
        const entries=Object.entries(overview.angles);
        for(let j=0;j<entries.length;j+=2){
          await Promise.all(entries.slice(j,j+2).map(async ([key,label],n)=>{
            const asset=version.assets[key];
            const img=asset?await bitmap(FitLinks.asset(asset),signal):null;
            if(img)count++;
            draw(img,label,j+n);
          }));
        }
        if(!count)throw Error("该案例缺少套车视图");
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.94));
        if(!blob)throw Error("图像生成失败，请减少导出数量");
        const jpg=await doc.embedJpg(await blob.arrayBuffer());
        doc.addPage([841.89,595.28]).drawImage(jpg,{x:0,y:0,width:841.89,height:595.28});
      }
      return book?null:doc.save();
    }finally{canvas.width=canvas.height=0}
  }
  // Each case contributes its current version only. Separate exports of the
  // same vehicle can also exist as independent cases under one drawing.
  const preferences=new Map();
  let choosing=false;
  function chooseCases(rows){
    const grouped=rows.map(([record,items])=>{
      const groups=new Map();
      for(const f of items){
        const ids=(f.links||[]).map(l=>l.vehicle_id).sort();
        const name=(f.model_name||"").trim().replace(/\.[0-9]{3,}$/,"");
        const key=JSON.stringify([record.id,f.edition,f.series,f.size,f.market,ids,name||f.id]);
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(f);
      }
      return [record,[...groups.values()]];
    });
    const count=grouped.reduce((n,[,sets])=>n+sets.length,0);
    const conflicts=grouped.flatMap(([r,sets])=>sets.filter(g=>g.length>1).map(g=>[r,g]));
    if(!conflicts.length)return Promise.resolve(rows);
    choosing=true;
    const dialog=document.createElement("dialog");
    dialog.id="fitExportChoices";
    dialog.setAttribute("aria-labelledby","fitExportHeading");
    function add(parent,tag,text){
      const el=document.createElement(tag);
      if(text)el.textContent=text;
      parent.append(el);
      return el;
    }
    const header=add(dialog,"header");
    add(header,"h2","选择套车版本").id="fitExportHeading";
    add(header,"p",conflicts.length+" 组同款试套，每组只选一条。仅导出所选案例的当前展示版。");
    const body=add(dialog,"div");
    const picks=new Map();
    const footer=add(dialog,"footer");
    add(footer,"span",rows.length+" 款 · "+count+" 组模拟");
    const cancel=add(footer,"button","取消"),ok=add(footer,"button","确认导出");
    const refresh=()=>{ok.disabled=picks.size!==conflicts.length};
    for(const [index,[r,group]] of conflicts.entries()){
      const field=add(body,"fieldset");
      add(field,"legend",r.id+" · "+overview.title(group[0]));
      const key=JSON.stringify(group.map(f=>[f.id,f.current]).sort());
      for(const f of group){
        const label=add(field,"label");
        const input=add(label,"input");
        input.type="radio";input.name="case-"+index;input.value=f.id;
        const thumb=f.thumbs?.LEFT||f.thumbs?.LEFT_FRONT_HIGH;
        if(thumb){
          const image=add(label,"img");
          image.src=FitLinks.asset(thumb);image.alt="";
        }
        const info=add(label,"span");
        add(info,"b",f.model_name||overview.title(f));
        add(info,"small",[f.cloth,f.id.slice(0,6)].filter(Boolean).join(" · "));
        add(info,"small",overview.status(f));
        if(preferences.get(key)===f.id){input.checked=true;picks.set(group,{key,f})}
        input.onchange=()=>{picks.set(group,{key,f});refresh()};
      }
    }
    refresh();
    return new Promise(resolve=>{
      const trigger=document.activeElement;
      cancel.onclick=()=>dialog.close();
      ok.onclick=()=>dialog.close("export");
      dialog.onclick=e=>{
        const b=dialog.getBoundingClientRect();
        if(e.target===dialog&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dialog.close();
      };
      dialog.onclose=()=>{
        choosing=false;
        dialog.remove();trigger?.focus({preventScroll:true});
        if(dialog.returnValue!=="export"){resolve(null);return}
        for(const {key,f} of picks.values())preferences.set(key,f.id);
        resolve(grouped.map(([r,sets])=>[r,sets.map(g=>g.length===1?g[0]:picks.get(g).f)]));
      };
      document.body.append(dialog);
      dialog.showModal();
    });
  }
  async function run(multiple,chosen,combine=false){
    if(job||choosing||!canExport())return;
    const rows=await chooseCases(chosen||(multiple?eligible():[selected()]).map(r=>[r,overview.cases(r)]));
    if(!rows||job||!canExport())return;
    const files=[];
    job=new AbortController();
    const signal=job.signal;
    update();
    status.textContent="正在准备图纸和套车视图…";
    let name="";
    try{
      const PDF=await library();
      const book=combine?{doc:await PDF.create(),front:0}:null;
      if(book)book.doc.setTitle('版型图与套车板');
      for(const [i,[record,items]] of rows.entries()){
        name=record.id;
        const bytes=await report(PDF,record,items,signal,n=>{
          status.textContent=name+" · 版型 "+(i+1)+"/"+rows.length+" · 套车 "+(n+1)+"/"+items.length;
        },book);
        if(!book)files.push({name:name+"-版型与套车效果.pdf",bytes});
      }
      if(signal.aborted)return;
      if(book)exportFile(await book.doc.save(),"application/pdf","版型图与套车板-"+rows.length+"款.pdf");
      else if(multiple)exportFile(pdfArchive(files),"application/zip","版型与套车效果-"+files.length+"份.zip");
      else exportFile(files[0].bytes,"application/pdf",files[0].name);
      status.textContent="已导出 "+rows.length+" 个版型，共 "+rows.reduce((n,[,items])=>n+items.length,0)+" 组模拟，版型图在前";
    }catch(error){
      status.textContent=name+" 导出失败："+error.message;
    }finally{
      if(signal.aborted)status.textContent="已取消集成导出";
      job=null;
      updateExports();
    }
  }
  stop.onclick=()=>job?.abort();
  window.addEventListener("fit-export",event=>{
    const ids=new Set(event.detail);
    const rows=overview.selectedGroups(ids);
    if(!overview.ready()||!rules()||rows.reduce((n,[,items])=>n+items.length,0)!==ids.size){
      status.textContent="有案例未对应当前图纸版次或资料尚未加载，请核对后重试";
      return;
    }
    run(true,rows);
  });
  merge.onclick=()=>run(true,null,true);
  current.onclick=()=>run(false);
  batch.onclick=()=>run(true);
  return {update};
};
