(function () {
  "use strict";
  const D = window.BatchFitmentData;
  const R = window.BatchFitmentReport;
  const e = R.escape;
  const labels = {PENDING:"待解析", PARSING:"解析中", READY:"待确认", NEEDS_REVIEW:"待修改",
    CONFIRMED:"已确认", EXCLUDED:"已排除", CUSTOM_SKIPPED:"定制 · 暂不分析"};
  const pending = new Set(["PENDING", "PARSING", "READY", "NEEDS_REVIEW"]);
  const modeLabel = mode => mode === "auto" ? "自动尺码匹配分析" : "已有尺码分析";
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const appScript = document.currentScript.src;
  const encoder = new TextEncoder();
  let dialog, content, status, stage = 0, data, batch, preview, file, fileRead = 0, filter = "", page = 0;
  let reportFilter, lastFocus, changed = false, message = "", resources;
  const shardCache = new Map();

  async function json(url, expected) {
    const response = await fetch(url, {cache: "no-cache"});
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    const bytes = await response.arrayBuffer();
    const sha = await D.hash(bytes);
    if (expected && sha !== expected) throw new Error(`VERSION_MISMATCH · 分片版本已更新，请刷新页面后重新导入 · ${url}`);
    return {value: JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes)), sha};
  }

  async function load() {
    const names = ["batch-fitment", "size-match-data", "size-rules", "store-groups", "vehicle-names"];
    const [config, manifest, rules, shelves, vehicleNames] = await Promise.all(names.map(name => json(`data/generated/${name}.json`)));
    config.value.vehicleNames = vehicleNames.value;
    if (JSON.stringify(vehicleNames.value.origin) !== JSON.stringify(manifest.value.origin)) {
      throw new Error("VERSION_MISMATCH · 名称映射与车型数据版本不一致，请刷新后重试。");
    }
    if (manifest.value.origin.a0_version !== rules.value.source.version || rules.value.source.version !== shelves.value.source.version) {
      throw new Error("VERSION_MISMATCH · 车型和规则版本不一致，请刷新后重试。");
    }
    if (!config.value.maxRows || !config.value.zones.at(-1) || config.value.zones.at(-1).max !== null ||
        !manifest.value.sources.every(source => source.make_groups.every(group => /^[a-f\d]{64}$/.test(group.sha256 || "")))) {
      throw new Error("批量配置或分片校验信息缺失，请刷新后重试。");
    }
    const neighborRules = window.SizeViewerRules.createRuleIndex({sourceGroup: name =>
      manifest.value.sources.find(source => source.name === name)?.group || name});
    neighborRules.load(rules.value, shelves.value);
    return {config: config.value, manifest: manifest.value, rules: rules.value, shelves: shelves.value,
      neighborRules,
      provenance:{data: {...manifest.value.origin, sha256:manifest.sha}, rules:{...rules.value.source, sha256:rules.sha},
        shelvesSha256:shelves.sha, configSha256:config.sha, vehicleNamesSha256:vehicleNames.sha}};
  }

  async function recordsFor(source, make) {
    const groups = source.make_groups.filter(group => D.key(group.make) === D.key(make));
    if (!groups.length) return null;
    const lists = await Promise.all(groups.map(group => {
      if (!shardCache.has(group.sha256)) {
        const promise = json(`data/generated/${group.records_path}`, group.sha256).then(({value}) => {
          if (value.name !== source.name || value.make !== group.make || value.kind !== group.kind ||
              value.records.length !== group.record_count) throw new Error("VERSION_MISMATCH · 分片清单与记录不符");
          return value.records.map(record => ({...record, years:D.parseYears(record.year)}));
        }).catch(error => { shardCache.delete(group.sha256); throw error; });
        shardCache.set(group.sha256, promise);
      }
      return shardCache.get(group.sha256);
    }));
    return lists.flat();
  }

  D.queryVehicle = async (query,market,history,signal,photo)=>{
    if(query.length>500)throw Error("AI 查询最多 500 个字符。");
    if(history.length>=8)throw Error("已连续筛选八次，请重新查询。");
    const aliases={美国:"US",俄罗斯:"RU",欧洲:"EU"};
    const mentions=new Set([...query.toUpperCase().matchAll(/\b(?:US|EU|RU|TM|HNT)\b|美国|俄罗斯|欧洲/g)].map(([t])=>aliases[t]||t));
    if(mentions.has("TM"))mentions.delete("US");
    if(mentions.size>1)throw Error("请一次查询一个市场或店铺。");
    const source=[...mentions][0]||market||"US";
    if(history.length&&source!==market)throw Error("跨市场请先取消追问。");
    const text=query.replace(/\b(?:US|EU|RU|TM)\b|美国|俄罗斯|欧洲|店铺/gi," ").trim();
    if(!photo&&!text)throw Error("请补充车型或筛选条件。");
    const {value:manifest}=await json("data/generated/size-match-data.json");
    if(!manifest.sources.some(s=>s.name===source))throw Error("当前站点没有该市场或店铺的全量表。");
    const headers={"X-Car-Query":"1"};
    let body;
    if(photo){
      body=new FormData();
      body.set("photo",photo,"vehicle");
      body.set("text",text);
    }else{
      headers["Content-Type"]="application/json";
      body=JSON.stringify({text});
    }
    const response=await fetch("/listing-checker/api/"+(photo?"vehicle-photo":"vehicle-plan"),{
      method:"POST",headers,body,signal
    });
    const payload=await response.json().catch(()=>null);
    if(!response.ok)throw Error(typeof payload?.detail==="string"?payload.detail:"AI 查询失败，请稍后重试。");
    const plan=D.validateQuery(photo?payload.plan:payload);
    if(!photo)return {source,plans:[...history,plan],query};
    const name=payload.make+" "+payload.model;
    return {source,plans:[...history,plan],query:name,
      evidence:"图片候选 · "+name+"　"+(payload.evidence||"")+" 请核对年款和配置后再选码。"};
  };

  function fields(mode) {
    return Object.keys(data.config.fields).filter(field => mode === "existing" || field !== "尺码");
  }
  const bySource = name => data.manifest.sources.find(source => source.name === name);
  const options = (values, value) => values.map(item =>
    `<option value="${e(item[0])}" ${item[0] === value ? "selected" : ""}>${e(item[1])}</option>`).join("");
  const actions = (id, name, extra = "") => `<button type="button" data-action="${id}" ${extra}>${name}</button>`;

  function flash(text) {
    message = text || "";
    status.textContent = message;
  }
  function setStage(index, clearMessage = true) {
    stage = index;
    if (clearMessage) flash("");
    if (!data) return;
    if (stage === 0) renderImport();
    if (stage === 1) content.innerHTML = `<p>正在核对车型身份与年份范围。</p><progress data-progress></progress>${actions("cancel", "取消解析")}`;
    if (stage === 2) renderReview();
    if (stage === 3) content.innerHTML = `<p>正在生成报告…</p>`;
    if (stage === 4) renderReport();
    content.scrollTop = 0;
  }

  let mode = "existing", sourceName = "US", pasted = "";
  function renderImport() {
    content.innerHTML = `<section class="bf-import">
      <label class="bf-paste">车型清单<textarea rows="5" data-paste placeholder="Buick Roadmaster 1950-1953/1955-1957/1992-1996&#10;Buick Roadmaster 1954/1958">${e(pasted)}</textarea></label>
      <div class="bf-actions"><label>数据来源 <select data-source>${options(data.manifest.sources.map(item => [item.name,item.label]),sourceName)}</select></label>
        ${actions("preview","解析车型",'class="bf-primary"')}
        ${batch ? actions("resume","返回本批次") : ""}</div>
      <details class="bf-file-options"><summary>导入表格或指定尺码</summary><div class="bf-actions">
        <label>分析方式 <select data-mode>${options([["existing",modeLabel("existing")],["auto",modeLabel("auto")]],mode)}</select></label>
        <label>编码 <select data-encoding><option value="utf-8">UTF-8</option><option value="gb18030">GB18030</option></select></label>
        <label>上传 CSV / TSV <input type="file" accept=".csv,.tsv" data-upload></label>
        ${actions("template","下载模板")}</div></details>
      <div data-preview></div></section>`;
    const encoding = content.querySelector("[data-encoding]");
    if (file?.encoding) encoding.value = file.encoding;
    renderPreview();
  }

  async function importText(text, name, bytes) {
    const names = text.replace(/^\uFEFF/, "").split(/\r?\n/).map(line => line.trim());
    const headers = Object.entries(data.config.fields).flatMap(([field, aliases]) => [field, ...aliases]).map(D.key);
    const plain = name === "粘贴表格" && names.some(Boolean) && !/[,\t"]/.test(text) &&
      !headers.includes(D.key(names.find(Boolean)));
    let parsed;
    if (plain) {
      let records = names.map((value, i) => ({line:i+1, fields:[value]})).filter(row => row.fields[0]);
      if (records.every(row => /^\|[^|]*\|$/.test(row.fields[0]))) {
        records.forEach(row => { row.fields[0] = row.fields[0].slice(1,-1).trim(); });
        if (/^:?-{3,}:?$/.test(records[1]?.fields[0] || "")) {
          records.splice(1,1);
          if (headers.includes(D.key(records[0].fields[0]))) records.shift();
        }
        records = records.filter(row => row.fields[0]);
      }
      if (!records.length) throw new Error("请提供至少一行车型。");
      parsed = {headers:["车型"], records};
    } else {
      parsed = D.parse(text, data.config.maxRows);
    }
    if (parsed.records.length > data.config.maxRows) throw new Error("超出单批行数，请分批导入。");
    const mapping = {};
    for (const [field, aliases] of Object.entries(data.config.fields)) {
      const matches = parsed.headers.map((header, i) => [D.key(header), i]).filter(([header]) =>
        [field, ...aliases].map(D.key).includes(header));
      mapping[field] = matches.length === 1 ? matches[0][1] : -1;
    }
    const sha = await D.hash(bytes || encoder.encode(text));
    return {...parsed, plain, name, mapping, sha};
  }

  function renderPreview() {
    const node = content.querySelector("[data-preview]");
    if (!node || !preview) return;
    const columns = preview.headers.map((header, index) => [String(index), `${index + 1} · ${header}`]);
    const selected = [...fields(mode)];
    if (mode === "auto") selected.push("尺码");
    const sizes = preview.mapping["尺码"] >= 0 && preview.records.some(row => D.clean(row.fields[preview.mapping["尺码"]]));
    node.innerHTML = `<h3>${e(preview.name)} · ${preview.records.length} 行</h3>
      <div class="bf-actions">${selected.map(field => `<label>${field}${field === "尺码" && mode === "auto" ? "（检测列）" : ""}
        <select data-map="${field}">${options([["-1",field === "车厂" ? "从车型自动识别" : "未映射"], ...columns],String(preview.mapping[field]))}</select></label>`).join("")}</div>
      <div class="bf-table"><table><thead><tr>${preview.headers.map(header => `<th>${e(header)}</th>`).join("")}</tr></thead>
      <tbody>${preview.records.slice(0, 5).map(row => `<tr>${preview.headers.map((_,i) => `<td>${e(row.fields[i])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${mode === "auto" && sizes ? '<label><input type="checkbox" data-ignore-size> 忽略已有尺码列，保留“定制”记录为暂不分析</label>' : ""}
      ${batch ? "<p>替换后，新批次将重新解析。原批次的修改与确认可以先下载备份。</p>" : ""}
      ${actions("begin", batch ? "替换本批次并解析" : "开始解析", 'class="bf-primary"')}`;
  }

  async function readFile(selected, encoding) {
    const request = ++fileRead;
    try {
      const bytes = await selected.arrayBuffer();
      const text = new TextDecoder(encoding, {fatal:true}).decode(bytes);
      const parsed = await importText(text, selected.name, bytes);
      if (request !== fileRead || stage !== 0) return;
      preview = parsed;
      file = {selected, encoding};
      flash("");
      renderPreview();
    } catch (error) {
      if (request === fileRead) flash(error instanceof TypeError ? "文件解码失败，请选择 UTF-8 或 GB18030 重新预览。" : error.message);
    }
  }

  function audit(action, row, detail = {}) {
    batch.audit.push({action, line:row?.line, time:new Date().toISOString(), detail});
  }
  function invalidate() {
    batch.revision++;
    batch.analysis = null;
    changed = true;
  }

  function regionInfo() {
    return [data.rules.regions[batch.source.group], data.shelves.stores[batch.source.name]];
  }

  async function parseRow(active, row, token) {
    const revision = ++row.revision;
    row.status = "PARSING";
    const normalized = D.normalizeVehicle(row.input, data.config);
    const input = normalized.input;
    row.input = input;
    let result;
    let outcome = "NEEDS_REVIEW";
    const issue = value => ({issue:value, candidates:[], missing:[], members:[]});
    if (D.clean(input["尺码"]) === "定制") { result = issue(""); outcome = "CUSTOM_SKIPPED"; }
    else if (active.mode === "existing" && !D.clean(input["尺码"])) result = issue("MISSING_SIZE · 请补填尺码或切换流程");
    else if (normalized.issue) result = issue(normalized.issue);
    else if (!D.clean(input["车厂"])) result = issue("MISSING_MAKE · 无法唯一识别车厂，请填写车厂");
    else {
      try {
        const records = await recordsFor(active.source, D.makeFor(input["车厂"], data.config));
        result = records ? D.resolve(input, records, data.config) : issue("UNKNOWN_MAKE · 请核对车厂或地区");
        if (!result.issue && active.mode === "existing" && !D.knowsSize(...regionInfo(), input["尺码"])) {
          result = {...result, issue:"UNKNOWN_SIZE · 请核对所选地区或店铺的尺码"};
        }
        if (!result.issue) outcome = "READY";
      } catch (error) {
        result = issue(error.message.startsWith("VERSION_MISMATCH") ? error.message : `LOAD_FAILED · 分片加载失败，可重试 · ${error.message}`);
      }
    }
    if (batch !== active || row.revision !== revision || active.parseToken !== token) return;
    Object.assign(row, result, {status:outcome});
  }

  async function parseBatch(rows = batch.rows) {
    const active = batch, token = ++active.parseToken;
    for (const row of rows) row.status = "PENDING";
    setStage(1);
    let done = 0;
    for (let start = 0; start < rows.length; start += 30) {
      if (batch !== active || token !== active.parseToken) return;
      await Promise.all(rows.slice(start, start + 30).map(row => parseRow(active, row, token)));
      if (batch !== active || token !== active.parseToken) return;
      done = Math.min(start + 30, rows.length);
      const progress = content.querySelector("[data-progress]");
      progress.max = rows.length;
      progress.value = done;
      flash(`已解析 ${done} / ${rows.length}`);
      await tick();
    }
    filter = active.rows.some(row => row.status === "NEEDS_REVIEW") ? "NEEDS_REVIEW" : "";
    page = 0;
    setStage(2);
  }

  function beginBatch() {
    const mapped = fields(mode).filter(field => !["车厂","年份","结构"].includes(field) || preview.mapping[field] >= 0).map(field => preview.mapping[field]);
    if (mapped.includes(-1) || new Set(mapped).size !== mapped.length) {
      throw new Error("请为每个必填字段选择不同的原始列。");
    }
    if (mode === "auto" && mapped.includes(preview.mapping["尺码"])) throw new Error("尺码检测列须独立于必填字段。");
    const check = content.querySelector("[data-ignore-size]");
    if (check && !check.checked) throw new Error("请切换已有尺码流程，或明确确认忽略尺码列。");
    const rows = preview.records.map(record => {
      const raw = Object.fromEntries(Object.entries(preview.mapping).filter(([,index]) => index >= 0)
        .map(([key,index]) => [key, record.fields[index] || ""]));
      const input = {...raw};
      if (mode === "auto" && D.clean(input["尺码"]) !== "定制") delete input["尺码"];
      return {line:record.line, raw:{mapped:raw, cells:record.fields}, input, revision:0, status:"PENDING"};
    });
    const counts = new Map();
    const rowKey = row => Object.values(row.input).map(D.key).join("\0");
    rows.forEach(row => counts.set(rowKey(row), (counts.get(rowKey(row)) || 0) + 1));
    rows.forEach(row => { row.duplicate = counts.get(rowKey(row)) > 1; });
    batch = {plain:preview.plain, mode, source:bySource(sourceName), name:preview.name, sha:preview.sha, rows, audit:[], revision:0, parseToken:0,
      provenance:{headers:preview.headers, mapping:preview.mapping, ignoredSize:!!check?.checked}};
    audit("导入并解析", null, {mode, source:sourceName, rows:rows.length});
    changed = true;
    preview = null;
    file = null;
    return parseBatch();
  }

  function downloadInputs(template) {
    const headings = fields(template ? mode : batch.mode);
    if (!template && batch.mode === "auto" && batch.rows.some(row => row.input["尺码"] === "定制")) headings.push("尺码");
    const lines = [headings.join(",")];
    if (!template) lines.push(...batch.rows.map(row => headings.map(field => R.csvCell(row.input[field])).join(",")));
    R.download(template ? `车型匹配简表-${mode === "auto" ? "自动匹配" : "已有尺码"}.csv` : "车型匹配简表-修正后.csv",
      "\uFEFF" + lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8");
  }

  const rowsInReview = () => batch.rows.filter(row => !filter || row.status === filter);
  function renderReview() {
    const rows = rowsInReview();
    page = Math.min(page, Math.max(0, Math.ceil(rows.length / 30) - 1));
    const columns = fields(batch.mode);
    const unresolved = batch.rows.filter(row => pending.has(row.status)).length;
    const counts = Object.fromEntries(Object.keys(labels).map(label => [label, batch.rows.filter(row => row.status === label).length]));
    if (batch.plain && batch.rows.every(row => row.status === "READY")) {
      content.innerHTML = `<h3>确认解析结果</h3><div class="bf-table"><table><thead><tr><th>车型</th><th>年份</th><th>匹配记录</th></tr></thead><tbody>
        ${rows.slice(page*30,page*30+30).map(row => `<tr><td>${e([row.input.车厂,row.input.车型,row.input.结构,row.input.尺码].filter(Boolean).join(" "))}</td><td>${e(row.input.年份 || "全部年份")}</td><td>${row.members.length}</td></tr>`).join("")}</tbody></table></div>
        ${rows.length>30 ? actions("page-prev","上一页",page?"":"disabled")+actions("page-next","下一页",(page+1)*30<rows.length?"":"disabled") : ""}
        <div class="bf-actions">${actions("confirm-report","确认并查看报告",'class="bf-primary"')}${actions("import","修改输入")}</div>`;
      return;
    }
    content.innerHTML = `<div class="bf-actions"><strong>${e(batch.name)}</strong>
      <span>${modeLabel(batch.mode)} · ${e(batch.source.label)} · 修订 ${batch.revision} · ${batch.rows.length} 行</span></div>
      <div class="bf-actions">${Object.entries(counts).map(([value, count]) => count ? `<span>${labels[value]} ${count}</span>` : "").join("")}</div>
      <div class="bf-actions">
        <label>审核状态 <select data-filter>${options([["","全部"], ...Object.entries(labels)],filter)}</select></label>
        ${actions("confirm-all","确认全部明确匹配项", counts.READY ? "" : "disabled")}
        ${counts.READY && unresolved === counts.READY ? actions("confirm-report","确认并查看报告",'class="bf-primary"') : ""}
        ${actions("retry","重新解析待处理项", counts.NEEDS_REVIEW || counts.PENDING ? "" : "disabled")}
        ${actions("exclude-all","查看并排除待处理项", unresolved ? "" : "disabled")}
      </div>
      <div class="bf-table"><table><thead><tr><th>原行</th>${columns.map(field => `<th>${field}</th>`).join("")}
        <th>审核状态</th><th>解析摘要</th><th>操作</th></tr></thead><tbody>
        ${rows.slice(page * 30, page * 30 + 30).map(row => `<tr><td>${row.line}</td>${columns.map(field => `<td>${e(row.input[field])}</td>`).join("")}
          <td>${labels[row.status]}${row.duplicate ? "<br><small>重复输入</small>" : ""}</td>
          <td>${e(row.reason || row.issue || (row.members?.length ? `${row.members.length} 个尺寸记录` : ""))}</td>
          <td><button data-open-row="${row.line}">详情／编辑</button>
          ${row.status === "READY" ? `<button data-confirm-row="${row.line}">确认</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <div class="bf-actions">${actions("page-prev","上一页", page ? "" : "disabled")}<span>${page + 1} / ${Math.max(1,Math.ceil(rows.length/30))}</span>
        ${actions("page-next","下一页",(page + 1) * 30 < rows.length ? "" : "disabled")}</div>
      <section data-row-detail aria-live="polite"></section>
      <div class="bf-actions">${actions("import","返回重新上传")}${actions("corrected","下载修正后简表")}
        ${batch.analysis ? actions("report","查看当前报告") : ""}
        ${actions("analyze",counts.CONFIRMED ? "生成分析" : "生成审核清单", `class="bf-primary" ${unresolved ? "disabled" : ""}`)}</div>`;
  }

  const recordSummary = record => [record.make, record.model, record.values["结构"], record.cab,
    record.bed, record.values["版本"], record.year].filter(Boolean).join(" · ");

  function openRow(row) {
    const detail = content.querySelector("[data-row-detail]");
    const candidates = row.candidates?.slice(0,40) || [];
    const fieldsToEdit = fields(batch.mode);
    if (batch.mode === "auto" && row.status === "CUSTOM_SKIPPED") fieldsToEdit.push("尺码");
    detail.innerHTML = `<article class="bf-row-edit"><h3>第 ${row.line} 行 · ${labels[row.status]}</h3>
      <p>${e(row.issue || row.reason || "")}</p>
      <form data-row-edit="${row.line}">
        <div class="bf-actions">${fieldsToEdit.map(field => `<label>${field} <input name="${field}" value="${e(row.input[field])}"></label>`).join("")}
          <button class="bf-primary">保存并重新解析</button></div></form>
      <details><summary>原始与当前输入</summary><pre>${e(JSON.stringify({原始:row.raw.mapped, 当前:row.input}, null, 2))}</pre></details>
      ${row.missing?.length ? `<p>缺口 · ${e(row.missing.join("；"))}</p>` : ""}
      ${candidates.length ? `<h4>候选配置 · ${row.candidates.length} 项</h4><div class="bf-candidates">
        ${candidates.map((record, index) => `<div><span>${e(recordSummary(record))}</span>
          <button data-candidate="${index}" data-line="${row.line}">填入此配置</button></div>`).join("")}</div>` : ""}
      ${row.members?.length ? `<h4>覆盖的尺寸记录</h4><div class="bf-candidates">${row.members.map(member =>
        `<div>${e(recordSummary(member.record))} · ${e(member.years.join("、"))} · ${e(member.id)}</div>`).join("")}</div>` : ""}
      <div class="bf-actions">
        ${row.status === "CONFIRMED" || row.status === "EXCLUDED" ? `<button data-restore="${row.line}">恢复审核</button>` :
          `<label>排除原因 <input data-reason></label><button data-exclude="${row.line}">排除此行</button>`}
      </div></article>`;
    detail.querySelector("h3").scrollIntoView({block:"nearest"});
  }

  function confirmRow(row) {
    if (row.status !== "READY") return;
    row.status = "CONFIRMED";
    audit("确认", row, {members:row.members.map(item => [item.id,item.years])});
  }

  function excludeRow(row, reason) {
    row.revision++;
    row.reason = reason;
    row.status = "EXCLUDED";
    audit("排除", row, {reason});
  }

  async function analyze() {
    if (batch.rows.some(row => pending.has(row.status))) return;
    if (batch.analysis) return setStage(4);
    const active = batch, rev = batch.revision;
    setStage(3);
    const [region,shelf] = regionInfo();
    const rows = [];
    for (let start = 0; start < active.rows.length; start += 30) {
      if (batch !== active || active.revision !== rev || stage !== 3) return;
      for (const row of active.rows.slice(start,start + 30)) {
        const evaluated = row.status === "CONFIRMED" ? row.members.map(member => {
          const item = D.evaluate(member, row.input["尺码"], region, shelf, data.config, active.source.name, active.mode);
          if (item.ruleId) {
            const record = {...member.record, values:{...member.record.values, 规则ID:item.ruleId}};
            item.comparison = data.neighborRules.neighbors(record, active.source.name).comparisonBands || [];
          }
          return item;
        }) : [];
        rows.push({line:row.line, raw:row.raw, input:{...row.input}, status:row.status, reason:row.reason,
          issue:row.issue, missing:row.missing, evaluated});
      }
      flash(`已分析 ${rows.length} / ${active.rows.length}`);
      await tick();
    }
    const confirmed = rows.filter(row => row.status === "CONFIRMED").map(row =>
      [row.line, row.input, row.evaluated.map(item => [item.id,item.years])]);
    const sha = await D.hash(encoder.encode(JSON.stringify(confirmed)));
    if (batch !== active || active.revision !== rev || stage !== 3) return;
    const makes = new Set(rows.map(row => D.key(D.makeFor(row.input["车厂"], data.config))));
    const shards = active.source.make_groups.filter(group => makes.has(D.key(group.make)))
      .map(group => ({file:group.records_path, sha256:group.sha256}));
    audit("生成分析", null, {confirmed:confirmed.length, revision:rev});
    active.analysis = {mode:active.mode, modeLabel:modeLabel(active.mode), source:active.source.name, file:active.name,
      total:rows.length, time:new Date().toISOString(), rows, config:data.config, audit:structuredClone(active.audit),
      provenance:{...data.provenance, ...active.provenance, shards, inputSha256:active.sha, confirmedSha256:sha}};
    setStage(4);
  }

  function renderReport() {
    content.innerHTML = `<div class="bf-actions">${actions("apply-table","应用当前筛选并返回表格",'class="bf-primary"')}
      <details class="bf-more"><summary>更多</summary><div class="bf-actions">
        ${batch.plain ? actions("import","修改输入") : actions("review","返回审核")}
        ${actions("export","导出完整 HTML")}${actions("export-filtered","导出当前筛选 HTML")}${actions("csv","下载筛选明细 CSV")}
      </div></details></div><section data-report></section>`;
    reportFilter = R.mount(content.querySelector("[data-report]"), batch.analysis);
  }

  async function exportReport(filtered) {
    const active = batch, report = active.analysis;
    const scope = filtered ? reportFilter() : null;
    if (!resources) {
      resources = Promise.all(["batch-fitment.css","batch-fitment-data.js"].map(async name => {
        const url = new URL(appScript);
        url.pathname = url.pathname.replace(/[^/]+$/, name);
        const response = await fetch(url);
        if (!response.ok) throw new Error(`无法读取离线报告资源 ${name}`);
        return response.text();
      })).catch(error => { resources = null; throw error; });
    }
    const [css,script] = await resources;
    if (batch !== active || active.analysis !== report || stage !== 4) return;
    R.exportHtml(scope ? {...report,...scope} : report, css, script);
    if (!filtered) changed = false;
    flash("离线 HTML 已生成。");
  }

  function findRow(line) {
    return batch.rows.find(row => row.line === +line);
  }

  async function handleClick(event) {
    const button = event.target.closest("button");
    if (!button) return;
    const {action, openRow:line, confirmRow:confirmLine, candidate, restore, exclude} = button.dataset;
    if (line) openRow(findRow(line));
    if (confirmLine) { confirmRow(findRow(confirmLine)); invalidate(); renderReview(); }
    if (candidate !== undefined) {
      const row = findRow(button.dataset.line), selected = row.candidates[+candidate];
      const form = content.querySelector("[data-row-edit]");
      form.elements["车厂"].value = selected.make;
      form.elements["车型"].value = selected.model;
      form.elements["结构"].value = [selected.values["结构"],selected.cab && `CAB:${selected.cab}`,
        selected.bed && `BED:${selected.bed}`,selected.values["版本"] && `版本:${selected.values["版本"].split("/")[0].trim()}`].filter(Boolean).join("; ");
      flash("候选已填入，原年份保留。请检查范围后保存。");
    }
    if (restore) {
      const row = findRow(restore);
      audit("恢复审核", row);
      row.reason = "";
      invalidate();
      return parseBatch([row]);
    }
    if (exclude) {
      const reason = content.querySelector("[data-reason]").value.trim();
      if (!reason) throw new Error("请填写排除原因。");
      excludeRow(findRow(exclude), reason);
      invalidate();
      renderReview();
    }
    switch (action) {
      case "template": return downloadInputs(true);
      case "corrected": return downloadInputs(false);
      case "preview": {
        const request = ++fileRead;
        const result = await importText(pasted, "粘贴表格");
        if (request !== fileRead || stage !== 0) return;
        preview = result; file = null; if (result.plain) { mode = "auto"; return beginBatch(); } flash(""); return renderPreview();
      }
      case "begin": return beginBatch();
      case "import": mode = batch.mode; sourceName = batch.source.name; return setStage(0);
      case "resume": return setStage(batch.analysis ? 4 : 2);
      case "retry": invalidate(); return parseBatch(batch.rows.filter(row => ["PENDING","NEEDS_REVIEW"].includes(row.status)));
      case "cancel":
        batch.parseToken++;
        batch.rows.filter(row => row.status === "PARSING").forEach(row => { row.status = "PENDING"; });
        return setStage(2);
      case "apply-table": {
        const scope = reportFilter();
        document.dispatchEvent(new CustomEvent("batch-fitment-table", {detail:{source:batch.source.name, scope:scope.scope, items:scope.rows.flatMap(row => row.evaluated)}}));
        changed = false;
        return dialog.close();
      }
      case "confirm-report":
        batch.rows.forEach(confirmRow);
        invalidate();
        return analyze();
      case "confirm-all":
        batch.rows.forEach(confirmRow);
        invalidate(); filter = ""; page = 0; return renderReview();
      case "exclude-all": {
        const rows = batch.rows.filter(row => pending.has(row.status));
        const reasons = new Map();
        rows.forEach(row => { const key = row.issue || labels[row.status]; reasons.set(key, (reasons.get(key) || 0) + 1); });
        const panel = content.querySelector("[data-row-detail]");
        panel.innerHTML = `<article class="bf-row-edit"><h3>将排除 ${rows.length} 行</h3><ul>${[...reasons].map(([key,count]) =>
          `<li>${e(key)} · ${count} 行</li>`).join("")}</ul>${actions("exclude-apply","确认排除并继续")}</article>`;
        panel.scrollIntoView({block:"nearest"}); return;
      }
      case "exclude-apply":
        batch.rows.filter(row => pending.has(row.status)).forEach(row => excludeRow(row,row.issue || labels[row.status]));
        invalidate(); filter = "EXCLUDED"; return renderReview();
      case "page-prev": page--; return renderReview();
      case "page-next": page++; return renderReview();
      case "analyze": return analyze();
      case "reanalyze": batch.analysis = null; return analyze();
      case "review": filter = ""; page = 0; return setStage(2);
      case "report": return setStage(4);
      case "csv": return content.querySelector("[data-report-csv]").click();
      case "export": return exportReport(false);
      case "export-filtered": return exportReport(true);
    }
  }

  function mount() {
    dialog = document.createElement("dialog");
    dialog.className = "bf-dialog";
    dialog.setAttribute("aria-labelledby","bf-heading");
    dialog.innerHTML = `<header class="bf-header"><h2 id="bf-heading">批量车型与尺码分析</h2>
      <div class="bf-actions"><button data-close>关闭</button></div></header>

      <div class="bf-status" role="status" aria-live="polite"></div><main class="bf-content"></main>`;
    document.body.append(dialog);
    content = dialog.querySelector("main");
    status = dialog.querySelector(".bf-status");
    dialog.querySelector("[data-close]").onclick = () => dialog.close();
    dialog.onclose = () => lastFocus?.focus();
    content.addEventListener("click", event => handleClick(event).catch(error => flash(error.message)));
    content.addEventListener("input", event => { if (event.target.matches("[data-paste]")) pasted = event.target.value; });
    content.addEventListener("change", event => {
      const field = event.target;
      if (field.matches("[data-mode]")) { mode = field.value; renderPreview(); }
      if (field.matches("[data-source]")) sourceName = field.value;
      if (field.matches("[data-filter]")) { filter = field.value; page = 0; renderReview(); }
      if (field.dataset.map) { preview.mapping[field.dataset.map] = +field.value; renderPreview(); }
      if (field.matches("[data-upload]") && field.files[0]) {
        const selected = field.files[0];
        const encoding = content.querySelector("[data-encoding]").value;
        file = {selected, encoding};
        field.value = "";
        readFile(selected, encoding);
      }
      if (field.matches("[data-encoding]") && file) readFile(file.selected, field.value);
    });
    content.addEventListener("submit", event => {
      const form = event.target;
      if (!form.dataset.rowEdit) return;
      event.preventDefault();
      const row = findRow(form.dataset.rowEdit);
      const before = row.input;
      row.input = Object.fromEntries(new FormData(form));
      if (batch.mode === "auto" && D.clean(row.input["尺码"]) !== "定制") delete row.input["尺码"];
      row.reason = "";
      const hadReport = !!batch.analysis;
      invalidate();
      audit("修改输入",row,{before,after:row.input});
      parseBatch([row]).then(() => {
        if (stage === 2) openRow(row);
        if (hadReport) flash("输入已变更，需重新确认并分析。");
      }).catch(error => flash(error.message));
    });
    window.addEventListener("beforeunload", event => {
      if (changed) { event.preventDefault(); event.returnValue = ""; }
    });
  }

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-batch-fitment]");
    if (!button) return;
    lastFocus = button;
    if (!dialog) mount();
    dialog.showModal();
    if (data) return;
    content.textContent = "正在加载车型与尺码规则清单…";
    try { data = await load(); setStage(0); }
    catch (error) { content.textContent = "关闭后可重试。"; flash(error.message); }
  });
})();
