(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BatchFitmentData = api;
})(globalThis, function () {
  const clean = value => String(value ?? "").normalize("NFKC").trim();
  const key = value => clean(value).toLowerCase().replace(/[’′]/g, "'").replace(/\s+/g, " ");
  const unique = values => [...new Set(values)];
  const number = value => clean(value) && Number.isFinite(Number(value)) ? Number(value) : null;

  function parse(text, limit) {
    text = text.replace(/^\uFEFF/, "");
    const separator = /^[^\r\n]*\t/.test(text) ? "\t" : ",";
    const records = [];
    let fields = [], value = "", quoted = false, closed = false, line = 1, start = 1;
    function finish() {
      fields.push(value);
      if (fields.some(field => field.trim())) {
        records.push({line: start, fields});
        if (records.length > limit + 1) throw new Error(`超过 ${limit} 行，请分批导入。`);
      }
      fields = [];
      value = "";
      closed = false;
    }
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { value += '"'; i++; }
        else if (ch === '"') { quoted = false; closed = true; }
        else { value += ch; if (ch === "\n" || (ch === "\r" && text[i + 1] !== "\n")) line++; }
      } else if (ch === separator) {
        fields.push(value); value = ""; closed = false;
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        finish(); start = ++line;
      } else if (ch === '"' && !value && !closed) quoted = true;
      else if (closed || ch === '"') throw new Error(`第 ${line} 行的引号格式有误。`);
      else value += ch;
    }
    if (quoted) throw new Error(`第 ${start} 行有未闭合的引号。`);
    if (value || fields.length || closed) finish();
    if (records.length < 2) throw new Error("请提供表头及至少一行车型。");
    const headers = records.shift().fields;
    if (records.some(row => row.fields.length > headers.length)) throw new Error("部分记录的列数超过表头，请检查分隔符和引号。");
    return {headers, records};
  }

  function parseYears(value) {
    const years = [];
    for (const span of clean(value).split(/[;/]/)) {
      const match = span.trim().match(/^(\d{4})(?:\s*[-–—~至]\s*(\d{4}|\d{2}))?$/);
      if (!match) return [];
      const start = +match[1];
      const end = match[2]?.length === 2 ? Math.floor(start / 100) * 100 + Number(match[2]) : Number(match[2] || start);
      if (start < 1886 || end > 2150 || end < start) return [];
      for (let year = start; year <= end; year++) years.push(year);
    }
    return unique(years).sort((a, b) => a - b);
  }

  function makeFor(value, config) {
    if (config.vehicleNames) {
      const matches = Object.entries(config.vehicleNames.makes).filter(([make, aliases]) =>
        [make, ...aliases].some(alias => nameKey(alias) === nameKey(value)));
      if (matches.length === 1) return matches[0][0];
    }
    return Object.hasOwn(config.makes, clean(value)) ? config.makes[clean(value)] : clean(value);
  }

  const nameKey = value => key(value).replace(/[\s._-]+/g, "");
  const nameIndexes = new WeakMap();
  function nameIndex(names) {
    if (nameIndexes.has(names)) return nameIndexes.get(names);
    const index = new Map();
    const add = (name, vehicle) => {
      const k = nameKey(name);
      if (!index.has(k)) index.set(k, new Map());
      index.get(k).set(`${vehicle.make}\0${vehicle.model}`, vehicle);
    };
    for (const vehicle of names.vehicles || []) {
      const rule = names.models.find(rule => nameKey(rule.make) === nameKey(vehicle.make) &&
        nameKey(rule.model) === nameKey(vehicle.model));
      const makes = [vehicle.make, ...(names.makes[vehicle.make] || [])];
      for (const model of [vehicle.model, ...(rule?.aliases || [])]) {
        add(model, vehicle);
        for (const make of makes) add(`${make} ${model}`, vehicle);
      }
    }
    nameIndexes.set(names, index);
    return index;
  }

  function normalizeVehicle(input, config) {
    const make = makeFor(input["车厂"], config);
    if (!config.vehicleNames) return {input: {...input, "车厂": make}, issue: ""};
    const index = nameIndex(config.vehicleNames);
    let vehicles = index.get(nameKey(input["车型"]));
    if (!vehicles) {
      const suffix = clean(input["车型"]).match(/^(.+?)\s+(\d{4}[\d\s/;–—~至-]*)$/);
      if (suffix) {
        vehicles = index.get(nameKey(suffix[1]));
        if (vehicles) {
          const years = parseYears(suffix[2]);
          if (!years.length) return {input, issue:"INVALID_YEAR · 请核对车型后的年份"};
          if (clean(input["年份"]) && years.join() !== parseYears(input["年份"]).join()) {
            return {input, issue:"YEAR_CONFLICT · 车型后的年份与年份列不一致"};
          }
          input = {...input, "车型":suffix[1], "年份":clean(input["年份"]) || suffix[2]};
        }
      }
    }
    const all = [...(vehicles?.values() || [])];
    const matches = all.filter(vehicle => !make || nameKey(vehicle.make) === nameKey(make));
    if (matches.length === 1) return {input: {...input, "车厂": matches[0].make, "车型": matches[0].model}, issue: ""};
    if (matches.length > 1) return {input, issue: "AMBIGUOUS_NAME · 车型对应多个车厂，请填写车厂"};
    if (all.length && make) return {input, issue: "MAKE_MODEL_CONFLICT · 车厂与车型名称不一致"};
    return {input: {...input, "车厂": make}, issue: ""};
  }

  const tokens = value => clean(value).split(/\s*\/\s*/).filter(Boolean).map(key);
  const bedKey = value => {
    const text = key(value);
    const match = text.match(/^(?:[a-z]+\s*\(\s*)?(\d+(?:\.\d+)?)\s*(?:'|ft|英尺)?\s*\)?$/);
    return match ? `${Number(match[1])}'` : text;
  };
  const modelParts = (value, records) => records.some(rec => key(rec.model) === key(value)) ?
    [key(value)] : clean(value).split(/[\/、;；]/).map(key).filter(Boolean);

  function structureMatch(rec, group, config) {
    const v = rec.values;
    return group.split(/\s*[;；,，]\s*/).filter(Boolean).every(part => {
      const match = part.match(/^(版本|version|cab|bed|门数|车身)[:：=]\s*(.+)$/i);
      const field = key(match?.[1]), raw = clean(match?.[2] ?? part);
      const term = key(Object.hasOwn(config.structure, raw) ? config.structure[raw] : raw);
      const shape = key(v["结构"]);
      const baseShape = shape.replace(/\s+[2-6]\s*(?:dr|doors?|门)$/, "");
      const doors = term.match(/^(\d)\s*(?:门|dr|doors?)$/);
      if (doors) return [shape, key(v["门数"])].some(value => value === doors[1] ||
        new RegExp(`(?:^|\\W)${doors[1]}\\s*(?:dr|doors?|门)(?:\\W|$)`).test(value));
      if (field === "版本" || field === "version") return tokens(v["版本"]).includes(term);
      if (field === "cab") return key(rec.cab) === term;
      if (field === "bed") return bedKey(rec.bed) === bedKey(term);
      if (field === "车身") return shape === term || baseShape === term;
      return shape === term || baseShape === term || (term === "pickup" && rec.kind === "pick") ||
        (key(rec.cab) && key(rec.cab) === term) ||
        (key(rec.bed) && bedKey(rec.bed) === bedKey(term)) ||
        tokens(v["版本"]).includes(term);
    });
  }

  function resolve(input, records, config) {
    const normalized = normalizeVehicle(input, config);
    if (normalized.issue) return {issue:normalized.issue, candidates:[], missing:[], members:[]};
    input = normalized.input;
    const make = nameKey(input["车厂"]);
    records = records.filter(rec => nameKey(rec.make) === make);
    const years = parseYears(input["年份"]);
    const result = (issue, candidates = [], missing = []) => ({issue, candidates, missing, members: []});
    if (!clean(input["车厂"]) || !clean(input["车型"])) return result("MISSING_FIELDS · 请填写车厂与车型");
    if (clean(input["年份"]) && !years.length) return result("INVALID_YEAR · 请填写如 2019-2021;2024");
    const models = modelParts(input["车型"], records);
    const allBodies = !clean(input["结构"]);
    const matchesModel = (rec, model) => key(rec.model) === model ||
      (allBodies && tokens(rec.model).includes(model));
    const exact = records.filter(rec => models.some(model => matchesModel(rec, model)));
    if (!exact.length) {
      const query = key(input["车型"]);
      return result("UNKNOWN_MODEL · 请核对车型名称", records.filter(rec => key(rec.model).includes(query) ||
        query.includes(key(rec.model))).slice(0, 25));
    }
    const overlapping = !years.length ? exact : exact.filter(rec => rec.years.some(year => years.includes(year)));

    // “或”分隔完整配置；多车型、多配置必须分别成行以保留对应关系。
    const groups = clean(input["结构"]).split(/\s*(?:或|\s\/\s|\|)\s*/).filter(Boolean);
    if (groups.length > 1 && models.length > 1) return result("AMBIGUOUS_CONFIG · 请分行指定各车型对应的结构", overlapping);
    const matched = [];
    const missing = [];
    for (const model of models) {
      if (allBodies) {
        const hits = overlapping.filter(rec => matchesModel(rec, model));
        for (const year of years) if (!hits.some(rec => rec.years.includes(year))) missing.push(model + " · " + year);
        matched.push(...hits);
        continue;
      }
      for (const group of groups) {
        const matching = overlapping.filter(rec => key(rec.model) === model && structureMatch(rec, group, config));
        const ordinary = matching.filter(rec => !clean(rec.values["版本"]));
        const explicit = matching.some(rec => tokens(rec.values["版本"]).some(version =>
          group.split(/[;；,，]/).some(part => key(part).replace(/^(版本|version)\s*[:=]\s*/, "") === version)));
        const selected = explicit ? matching : ordinary;
        if (!selected.length && matching.length) return result("VERSION_REQUIRED · 请明确填写版本", matching);
        const shapes = unique(selected.map(rec => [rec.values["结构"], rec.cab, bedKey(rec.bed)].map(key).join("|")));
        if (shapes.length > 1) return result("AMBIGUOUS_CONFIG · 请补充具体车身、门数、CAB 或 BED", selected);
        if (!matching.length && overlapping.some(rec => key(rec.model) === model)) {
          return result("STRUCTURE_MISMATCH · 请核对车身、CAB、BED 和版本", overlapping);
        }
        for (const year of years) if (!selected.some(rec => rec.years.includes(year))) missing.push(`${model} · ${group} · ${year}`);
        matched.push(...selected);
      }
    }
    if (missing.length) return result("YEAR_GAP · 数据缺少年份或配置，请核对范围", matched.length ? matched : overlapping, missing);
    if (!matched.length || matched.some(rec => !rec.values["DIMENSION-ID"])) {
      return result("MISSING_IDENTITY · 缺少尺寸身份", matched);
    }
    const byId = new Map();
    for (const rec of matched) {
      const id = rec.values["DIMENSION-ID"];
      const prior = byId.get(id);
      if (prior && prior.record !== rec && JSON.stringify(prior.record.values) !== JSON.stringify(rec.values)) {
        return result("IDENTITY_CONFLICT · 同一尺寸身份有不同数据", matched);
      }
      byId.set(id, {id, record: rec, years: years.length ? rec.years.filter(year => years.includes(year)) : rec.years});
    }
    return {issue: "", candidates: [], missing: [], members: [...byId.values()]};
  }

  function zone(delta, config) {
    if (delta === null) return "";
    return config.zones.find(item => item.max === null || delta < item.max ||
      (item.inclusive && delta === item.max)).label;
  }

  function whitelist(rule, record) {
    const match = clean(rule["车型白名单"]).match(/^(?:仅\s+)?(.+?)\s+(\d{4})(?:-(\d{4}))?(?:\s+(.+))?$/);
    return !!match && match[1] === `${record.make} ${record.model}` &&
      record.years.length > 0 && record.years.every(year => year >= +match[2] && year <= +(match[3] || match[2])) &&
      (!match[4] || match[4].split("/").map(clean).includes(record.values["结构"]));
  }

  const categories = rule => clean(rule["分类"]).split("|").map(clean);
  const ruleSize = rule => rule["尺码"] || rule["亚马逊尺码"];
  const named = (rule, size, mapped) => mapped.has(key(ruleSize(rule))) ||
    [ruleSize(rule), rule["发货尺码"], rule["OZON尺码"]].some(value => key(value) === key(size));
  function mappedSizes(shelf, size) {
    return new Set((shelf || []).filter(item => key(item["发货尺码"]) === key(size)).map(item => key(item["匹配尺码"])));
  }
  function knowsSize(region, shelf, size) {
    const mapped = mappedSizes(shelf, size);
    return region.rows.some(rule => named(rule, size, mapped));
  }

  function evaluate(member, size, region, shelf, config, source, mode) {
    const record = member.record, v = record.values, ru = source === "RU";
    const published = v["规则ID"] ? (shelf ? v["匹配尺码"] : v["匹配尺码"] || v["自动尺码"]) || "" : "";
    const shipping = v["规则ID"] ? (ru ? v["发货尺码"] : v["自动尺码"]) || "" : "";
    const length = number(v["L-MM"]);
    const matchingLength = number(v["匹配车长-MM"]) ?? length;
    const lengthLimit = rule => number(rule[ru ? "长_mm" : "长上限"]);
    const withResult = (status, rule, delta, reasons) => ({
      ...member, published, shipping, size, status, ruleId: rule?.["规则ID"] || "", rule: rule || null,
      delta, zone: zone(delta, config), reasons
    });
    if (mode === "auto") {
      if (!published) return withResult("未匹配", null, null, [v["原因"] || v["自动尺码"] || "未发布匹配结果"]);
      const rule = region.rows.find(item => item["规则ID"] === v["规则ID"]);
      if (!rule || length === null || lengthLimit(rule) === null) {
        return withResult("依据不足", rule, null, ["无法核对发布匹配及长度余量"]);
      }
      return withResult("通过", rule, lengthLimit(rule) - length, []);
    }

    const store = key(source);
    const exclusion = region.shape_exclusions;
    const restricted = exclusion?.shapes.includes(clean(v.SHAPE));
    const denied = new Set(restricted ? exclusion.sizes.map(key) : []);
    if (restricted) {
      for (const item of shelf || []) {
        if (denied.has(key(item["发货尺码"]))) denied.add(key(item["匹配尺码"]));
      }
      if (denied.has(key(size))) return withResult("不通过", null, null, [`${v.SHAPE} 排除 4 系列尺码`]);
    }
    const hasStoreRules = region.rows.some(rule => store && key(rule["店铺"]) === store);
    const enabled = region.rows.filter(rule => {
      const owner = key(rule["店铺"]), flag = key(rule["使用"]);
      return (hasStoreRules ? owner === store : !owner) && (!flag || flag === "y") &&
        !denied.has(key(ruleSize(rule))) && !denied.has(key(rule["发货尺码"]));
    });
    const category = v["分类"];
    if (!category) return withResult("依据不足", null, null, ["缺少车辆分类"]);
    const mapped = mappedSizes(shelf, size);
    const requested = enabled.filter(rule => named(rule, size, mapped));
    const specials = enabled.filter(rule => whitelist(rule, record));
    const version = /DRW/i.test(v["版本"] || "") ? "DRW" : clean(v["版本"]);
    const cab = clean(v.CAB);
    const poolKey = rule => {
      const ruleCab = clean(rule.CAB), ruleVersion = clean(rule["版本"]);
      if (!ruleCab && !ruleVersion) return true;
      return !!ruleVersion && ruleVersion === version && (!ruleCab || ruleCab === cab);
    };
    const regular = enabled.filter(rule => !rule["车型白名单"] && poolKey(rule));
    let effective = category;
    const sedans = regular.filter(rule => categories(rule).includes("三厢车")).map(lengthLimit).filter(value => value !== null);
    if (!ru && !hasStoreRules && category === "三厢车" && length !== null && sedans.length && Math.max(...sedans) < length) effective = "跑车";
    const direct = regular.filter(rule => categories(rule).includes(effective));
    const applicable = specials.length ? specials.filter(rule => !rule["分类"] || categories(rule).includes(category)) :
      regular.filter(rule => direct.includes(rule) || (!ru && rule["分类"] && rule["尺码池"] && direct.some(row =>
        row["尺码池"] === rule["尺码池"] && clean(row.CAB) === clean(rule.CAB) && clean(row["版本"]) === clean(rule["版本"]))));
    const candidates = requested.filter(rule => applicable.includes(rule));
    if (!candidates.length) return withResult("不通过", null, null, ["尺码不在该车型的分类、版本或白名单适用范围"]);
    const checked = candidates.map(rule => {
      const limits = ru ? [["L-MM", "长_mm"], ["W-MM", "宽_mm"], ["H-MM", "高_mm"]] :
        [["L-MM", "长上限"], ["插片指数", "插片指数上限"]];
      const upper = lengthLimit(rule);
      const delta = length === null || upper === null ? null : upper - length;
      const cap = number(rule["余量长上限_mm"]) ?? number(region.length_tolerance);
      const lower = number(rule["插片指数下限"]);
      const missing = [], failures = [];
      for (const [dataField, ruleField] of limits) {
        const value = dataField === "L-MM" ? matchingLength : number(v[dataField]), maximum = number(rule[ruleField]);
        if (value === null || maximum === null) missing.push(`缺少 ${dataField} 或 ${ruleField}`);
        else if (value > maximum) failures.push(`${dataField} 超上限 ${maximum}`);
      }
      const lengthFloor = number(rule["长下限"]);
      if (lengthFloor !== null && matchingLength !== null && matchingLength < lengthFloor) failures.push(`匹配车长低于下限 ${lengthFloor}`);
      if (lower !== null && number(v["插片指数"]) !== null && number(v["插片指数"]) <= lower) failures.push(`插片指数须大于 ${lower}`);
      if (cap === null) missing.push("缺少长度容差");
      else if (delta > cap) failures.push(`长度余量超过 ${cap} mm`);
      return withResult(missing.length ? "依据不足" : failures.length ? "不通过" : "通过", rule, delta, [...missing, ...failures]);
    });
    if (checked.length === 1) return checked[0];
    const passed = checked.filter(item => item.status === "通过");
    if (passed.length === 1 && checked.every(item => item.status !== "依据不足")) return passed[0];
    return withResult("依据不足", null, null, ["无法唯一确定适用规则", ...checked.map(item => `${item.ruleId} · ${item.status} · ${item.reasons.join("；")}`)]);
  }

  function summarize(rows, config) {
    const pairs = new Map(), vehicles = new Map(), sizes = new Map();
    const risk = item => item.zone ? config.riskOrder.indexOf(item.zone) : Infinity;
    for (const row of rows) for (const item of row.evaluated || []) {
      const identity = `${item.record.values.SOURCE}\0${item.id}`;
      const size = item.size || item.shipping || item.published;
      const pair = `${identity}\0${key(size)}`;
      if (!pairs.has(pair) || risk(item) < risk(pairs.get(pair))) pairs.set(pair, item);
      if (!sizes.has(identity)) sizes.set(identity, new Set());
      if (size) sizes.get(identity).add(key(size));
      if (["通过", "不通过"].includes(item.status) && item.delta !== null &&
          (!vehicles.has(identity) || risk(item) < risk(vehicles.get(identity)))) vehicles.set(identity, item);
    }
    const gray = [...vehicles.values()].filter(item => item.zone === "灰度").length;
    return {gray, pairs: [...pairs.values()], count: vehicles.size, total: sizes.size,
      multi: [...sizes.values()].filter(values => values.size > 1).length,
      grayRows: rows.filter(row => row.evaluated?.some(item => item.zone === "灰度")).length,
      percent: vehicles.size ? `${(gray / vehicles.size * 100).toFixed(1)}%` : "—"};
  }

  const hash = async bytes => {
    // HTTP on the NAS may lack SubtleCrypto. The fallback is loaded in the same script.
    if (globalThis.crypto?.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
    }
    return sha256(bytes);
  };

  function sha256(bytes) {
    const data = new Uint8Array(bytes);
    const size = Math.ceil((data.length + 9) / 64) * 64;
    const padded = new Uint8Array(size);
    padded.set(data);
    padded[data.length] = 128;
    const view = new DataView(padded.buffer);
    view.setUint32(size - 4, data.length * 8);
    const state = [], constants = [];
    for (let n = 2; constants.length < 64; n++) {
      if (Array.from({length: Math.floor(Math.sqrt(n)) - 1}, (_, i) => i + 2).some(i => n % i === 0)) continue;
      if (state.length < 8) state.push(Math.floor(Math.sqrt(n) * 2 ** 32) | 0);
      constants.push(Math.floor(Math.cbrt(n) * 2 ** 32) | 0);
    }
    const rotate = (n, bits) => (n >>> bits) | (n << (32 - bits));
    const words = new Int32Array(64);
    for (let offset = 0; offset < size; offset += 64) {
      for (let i = 0; i < 64; i++) {
        if (i < 16) words[i] = view.getInt32(offset + 4 * i);
        else {
          const x = words[i - 15], y = words[i - 2];
          words[i] = words[i - 16] + (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)) + words[i - 7] +
            (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10));
        }
      }
      let [a, b, c, d, e, f, g, h] = state;
      for (let i = 0; i < 64; i++) {
        const first = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + constants[i] + words[i]) | 0;
        const second = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        [a, b, c, d, e, f, g, h] = [(first + second) | 0, a, b, c, (d + first) | 0, e, f, g];
      }
      [a, b, c, d, e, f, g, h].forEach((value, i) => { state[i] = (state[i] + value) | 0; });
    }
    return state.map(value => (value >>> 0).toString(16).padStart(8, "0")).join("");
  }

  function smartVehicle(text,names,source) {
    const raw=text.normalize("NFKC").toLowerCase();
    const norm=s=>String(s||"").toLowerCase().replace(/[\s._-]+/g,"");
    const words=raw.match(/[a-z0-9]+|[\u3400-\u9fff]/g)||[];
    const tokens=new Set();
    words.forEach((_,i)=>{for(let j=i+1;j<=Math.min(i+7,words.length);j++) tokens.add(words.slice(i,j).join(""));});
    const years=[...new Set(raw.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g)||[])];
    if(years.length!==1 || /\d{4}\s*[-~至–]\s*\d/.test(raw)) throw Error("请提供单个车型年份，例如 2023。");
    const brands=new Set(source.make_groups.map(g=>g.make));
    const makes=[...new Set([...brands,...Object.keys(names.makes)])].filter(m=>[m,...(names.makes[m]||[])].some(a=>tokens.has(norm(a))));
    const hits=new Map();
    for(const v of [...names.models,...names.vehicles]){
      if(!brands.has(v.make)||(makes.length&&!makes.includes(v.make)))continue;
      for(const a of [v.model,...(v.aliases||[])]){
        const token=norm(a);
        if(!tokens.has(token)||(!makes.length&&(token.length<2||/^\d+$/.test(token)))||years.includes(token))continue;
        hits.set(v.make+"|"+v.model,{...v,token});
      }
    }
    const all=[...hits.values()];
    const best=all.filter(v=>!all.some(w=>w.token!==v.token&&w.token.includes(v.token)));
    if(best.length!==1)throw Error(best.length?"请明确品牌和单款车型："+best.slice(0,5).map(v=>v.make+" "+v.model).join("、"):"未找到车型，请检查品牌、完整车型名和市场。");
    const {make,model}=best[0],year=Number(years[0]);
    const cab=/super\s*crew|crew\s*cab|双排/.test(raw)?/supercrew|crewcab|^crew$/:/regular\s*cab|单排/.test(raw)?/regular|single/:/super\s*cab|extended\s*cab/.test(raw)?/supercab|extended/:/double\s*cab/.test(raw)?/double/:null;
    const bed=raw.match(/(?:^|[^\d])([4-9](?:\.\d+)?)\s*(?:ft\b|feet|foot|英尺|['′]|尺|货箱)/)?.[1];
    const body=/三厢|sedan/.test(raw)?/sedan/:/两厢|hatchback/.test(raw)?/hatch/:/旅行版|wagon/.test(raw)?/wagon/:/敞篷|convertible/.test(raw)?/convertible/:null;
    const trim=raw.match(/lightning|tremor|raptor|猛禽|闪电/)?.[0];
    const version=({猛禽:"raptor",闪电:"lightning"})[trim]||trim;
    return {make,model,year,filter(r){
      return (norm(r.model)===norm(model)||r.model.toLowerCase().startsWith(model.toLowerCase()+" ")) &&
        r.years.includes(year)&&(!cab||cab.test(norm(r.cab)))&&(!bed||Number(r.bed)===Number(bed))&&
        (!body||body.test(norm(r.construct)))&&(!version||norm(r.model+" "+r.values["版本"]).includes(version));
    }};
  }
  // Only these fields from the full published record are queryable.
  const labels={make:"品牌",model:"车型",version:"版本",body:"车身",cab:"驾驶室",size:"尺码",bed:"货箱(ft)",year:"年份",length:"车长(mm)",width:"车宽(mm)",height:"车高(mm)",sales:"销量合计",potential:"市场潜力",margin:"长度余量(mm)"};
  const numeric={bed:"BED",year:"YEAR",length:"L-MM",width:"W-MM",height:"H-MM",sales:"销量合计",potential:"市场潜力",margin:"长度余量"};
  function validateQuery(plan){
    const invalid=()=>{throw Error("无法安全解析查询，请明确字段、条件和排序。");};
    if(!plan||!Array.isArray(plan.filters)||plan.filters.length>16||
      typeof plan.order!=="string"||(plan.order!==""&&!Object.hasOwn(numeric,plan.order))||!["asc","desc"].includes(plan.direction)||
      !Number.isInteger(plan.limit)||plan.limit<0||plan.limit>5000||
      (plan.group!==undefined&&!["","body","size","make","model","cab"].includes(plan.group))||
      (!plan.filters.length&&!plan.order&&!plan.group)||Object.keys(plan).some(k=>!["filters","order","direction","limit","group"].includes(k)))invalid();
    // JSON model responses can quote numeric thresholds, especially years.
    plan={...plan,filters:plan.filters.map(rule=>{
      if(!Array.isArray(rule)||rule.length!==3)return rule;
      const [key,op,v]=rule;
      if(typeof key!=="string")invalid();
      if(Object.hasOwn(numeric,key)&&typeof v==="string"&&/^-?\d+(?:\.\d+)?$/.test(v))return [key,op,Number(v)];
      return rule;
    })};
    for(const rule of plan.filters){
      if(!Array.isArray(rule)||rule.length!==3)invalid();
      const [key,op,v]=rule;
      if(!Object.hasOwn(labels,key))invalid();
      if(Object.hasOwn(numeric,key)){
        if(!["=","!=",">",">=","<","<="].includes(op)||!Number.isFinite(v))invalid();
      }else if(!["=","!=","~"].includes(op)||typeof v!=="string"||!v.trim()||v.length>100)invalid();
    }
    return plan;
  }
  const compact=s=>String(s??"").normalize("NFKC").toLowerCase().replace(/[\s._-]+/g,"");
  const compare=(x,op,y)=>op==="="?x===y:op==="!="?x!==y:op==="~"?x.includes(y):op===">"?x>y:op===">="?x>=y:op==="<"?x<y:x<=y;
  function metric(r,k,dir){
    if(k==="year")return r.years.length?(dir==="asc"?Math.min(...r.years):Math.max(...r.years)):null;
    const v=r.values[numeric[k]];
    return String(v??"").trim()&&Number.isFinite(Number(v))?Number(v):null;
  }
  function runPlan(rows,plan){
    plan=validateQuery(plan);
    const {order,direction,limit}=plan;
    const years=plan.filters.filter(([k])=>k==="year");
    const rest=plan.filters.filter(([k])=>k!=="year");
    const hits=rows.filter(r=>{
      if(years.length&&!r.years.some(y=>years.every(([,op,n])=>compare(y,op,n))))return false;
      return rest.every(([k,op,v])=>{
        if(Object.hasOwn(numeric,k)){
          const x=metric(r,k);
          return x!==null&&compare(x,op,v);
        }
        const x=k==="body"?r.construct:k==="version"?r.values["版本"]:r[k];
        return compare(compact(x),op,compact(v));
      });
    });
    const sorted=order?hits.filter(r=>metric(r,order,direction)!==null):hits;
    if(order)sorted.sort((a,b)=>{
      const diff=metric(a,order,direction)-metric(b,order,direction);
      if(diff)return direction==="asc"?diff:-diff;
      const x=a.values["DIMENSION-ID"],y=b.values["DIMENSION-ID"];
      return x<y?-1:x>y?1:0;
    });
    const result=limit?sorted.slice(0,limit):sorted;
    const counts=new Map();
    if(plan.group)for(const r of result){
      const key=(plan.group==="body"?r.construct:plan.group==="model"?r.make+" "+r.model:r[plan.group])||"未标注";
      counts.set(key,(counts.get(key)||0)+1);
    }
    return {rows:result,count:hits.length,missing:hits.length-sorted.length,groups:[...counts].sort((a,b)=>b[1]-a[1])};
  }
  function planLabels(plan){
    return [...plan.filters.map(([k,op,v])=>labels[k]+(op==="~"?"包含":op)+v),
      ...(plan.order?[labels[plan.order]+(plan.direction==="desc"?" ↓":" ↑")]:[]),...(plan.limit?["前 "+plan.limit+" 条"]:[]),...(plan.group?["按"+labels[plan.group]+"计数"]:[])];
  }
  function localPlan(text,names){
    let q=text.trim().normalize("NFKC").toLowerCase().replace(/[，,。？?]/g," ");
    const filters=[],plan={filters,order:"",direction:"desc",limit:0};
    const digits="零一二三四五六七八九";
    function number(s){
      if(/^\d+$/.test(s))return Number(s);
      if(s==="一百")return 100;
      if(/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(s)){
        const [a,b]=s.split("十");return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0);
      }
      return s==="两"?2:digits.indexOf(s);
    }
    const fields={"车宽":"width","宽度":"width","宽":"width","车长":"length","长度":"length","长":"length","车高":"height","高度":"height","高":"height","销量":"sales","市场潜力":"potential","长度余量":"margin","年份":"year","货箱":"bed"};
    const rank=(key,dir)=>{if(plan.order)throw Error("请只指定一个排序字段。");plan.order=key;plan.direction=dir;return " ";};
    q=q.replace(/(销量|市场潜力|长度余量|车宽|车长|车高|年份|货箱)(?:排名|排序)?(?:从高到低|从大到小|降序|最高|最大|最多|最长|最宽|(?=\s*前))/g,(_,k)=>rank(fields[k],"desc"))
      .replace(/(销量|市场潜力|长度余量|车宽|车长|车高|年份|货箱)(?:排名|排序)?(?:从低到高|从小到大|升序|最低|最少|最小|最短|最窄)/g,(_,k)=>rank(fields[k],"asc"))
      .replace(/最([宽窄高矮长短新旧])/g,(_,k)=>rank(({宽:"width",窄:"width",高:"height",矮:"height",长:"length",短:"length",新:"year",旧:"year"})[k],"窄矮短旧".includes(k)?"asc":"desc"));
    q=q.replace(/(?:前|top\s*|取|的)?\s*(\d+|[一二两三四五六七八九十百]+)\s*(?:个|条|款|名)|(?:前|top\s*)(\d+|[一二三四五六七八九十百]+)/g,(_,a,b)=>{
      plan.limit=number(a||b);if(plan.limit<1)throw Error("请用数字指定条数。");return " ";
    });
    q=q.replace(/((?:19|20)\d\d)\s*年?\s*[-至~–]\s*((?:19|20)\d\d)年?/g,(_,a,b)=>{filters.push(["year",">=",+a],["year","<=",+b]);return " ";})
      .replace(/((?:19|20)\d\d)年(以后|之后|及以后|以上|之前|以前|及以前|以下|后|前)?/g,(_,y,t)=>{
        filters.push(["year",!t?"=":t.includes("及")||/[上下]/.test(t)?(/[后上]/.test(t)?">=":"<="):t.includes("后")?">":"<",+y]);return " ";
      });
    q=q.replace(/(长度余量|市场潜力|车长|车宽|车高|宽度|长度|高度|销量|货箱|宽|长|高)\s*(不超过|不少于|不低于|至少|超过|大于|小于|低于|高于|>=|<=|>|<|=|等于)?\s*(\d+(?:\.\d+)?)\s*(毫米|厘米|米|mm|cm|m|英尺|ft|万)?(以上|以下)?/g,(_,k,op,n,u,suffix)=>{
      const sign=({"不超过":"<=","不少于":">=","至少":">=","不低于":">=","超过":">","大于":">","高于":">","小于":"<","低于":"<","等于":"="})[op]||op||(suffix==="以上"?">=":suffix==="以下"?"<=":"=");
      filters.push([fields[k],sign,Math.round(+n*({米:1000,m:1000,厘米:10,cm:10,万:10000}[u]||1)*10000)/10000]);return " ";
    });
    q=q.replace(/(?<![a-z0-9])((?:pk[- ]?[a-z0-9]+(?:-\d+)?)|(?:\d*xx?l|\d+l|yl))\b/g,(_,s)=>{filters.push(["size","=",s.toUpperCase().replace(/^PK[ -]?/,"PK-")]);return " ";});
    const excluded=/除了|排除|不要/.test(q);
    const brands=Object.entries(names.makes).flatMap(([make,aliases])=>[make,...aliases].map(a=>[a.toLowerCase(),make])).sort((a,b)=>b[0].length-a[0].length);
    for(const [alias,make] of brands){
      if(!alias||!q.includes(alias))continue;
      const i=q.indexOf(alias);
      if(/^[a-z0-9]/.test(alias)&&(/[a-z0-9]/.test(q[i-1]||"")||/[a-z0-9]/.test(q[i+alias.length]||"")))continue;
      filters.push(["make",excluded?"!=":"=",make]);q=q.replace(alias," ");
    }
    for(const [re,v] of [[/两厢车?|掀背车?|hatchback/,"Hatchback"],[/三厢车?|sedan/,"Sedan"],[/旅行车|wagon/,"Wagon"],[/皮卡车?|pickup/,"Pickup"],[/suv/,"SUV"],[/敞篷车?|convertible/,"Convertible"],[/轿跑车?|coupe/,"Coupe"]]){
      if(re.test(q)){filters.push(["body","=",v]);q=q.replace(re," ");}
    }
    if(excluded&&!filters.some(f=>f[0]==="make"))return null;
    q=q.replace(/只保留|上一轮|结果中|其中|帮我|查找|查询|找出|筛选|显示|看看|列出|所有|全部|品牌|尺码|记录|车型|车辆|以外|除了|排除|不要|排名|按|里|中|的|和|及|再|请|\s/g,"");
    if(q||!filters.length&&!plan.order||filters.filter(f=>f[0]==="make"&&f[1]==="=").length>1)return null;
    return validateQuery(plan);
  }
  return {smartVehicle, validateQuery, runPlan, planLabels, localPlan, parse, parseYears, makeFor, normalizeVehicle, resolve, zone, evaluate, knowsSize, summarize, hash, sha256, key, clean};
});
