// 尺码配对 / Size Chart 页面（viewer.js）的数据纯函数：TSV/YAML 解析、记录提取、年份展开、搜索分词、排序比较、文本清洗。
// 不依赖 DOM 与页面状态；浏览器下挂到 window.SizeViewerData（须在 viewer.js 之前加载），Node 下 module.exports 供 node --test 使用。
// 2026-10-14 从 viewer.js 原样拆出（函数体未改），viewer.js 首行按同名解构使用。
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SizeViewerData = api;
})(typeof self !== "undefined" ? self : this, function () {
  function extractRecords(doc, file, directory, columns) {
    const records = [];
    const tags = sourceTags(directory.name);
    doc.querySelectorAll(".brand-table").forEach((tableBlock) => {
      const isPickup = tableBlock.classList.contains("profile-pickup");
      const title = normalizeMake(cleanText(tableBlock.querySelector(".brand-title-main, h2")));
      const fallbackMake = isPickup ? logoMake(tableBlock) : title;
      const description = cleanText(tableBlock.querySelector(".brand-title-description"));
      const headers = Array.from(tableBlock.querySelectorAll("thead th")).map(cleanText);
      headers.forEach((header) => {
        if (header && !columns.includes(header)) {
          columns.push(header);
        }
      });

      tableBlock.querySelectorAll("tbody tr").forEach((row) => {
        const values = {};
        Array.from(row.children).forEach((cell, index) => {
          const header = headers[index] || `COL ${index + 1}`;
          values[header] = cleanText(cell);
        });
        const year = values.YEAR || values.Year || "";
        records.push({
          make: fallbackMake,
          model: values.MODEL || values.Model || "",
          year,
          years: expandYears(year),
          construct: values.CONST || values.CONSTRUCT || values.Const || "",
          values,
          title,
          description,
          searchText: "",
          directory: directory.name,
          source: `${directory.name}/${file}`,
          sourceTags: tags,
          file
        });
      });
    });
    return records;
  }

  function parseTsv(text) {
    const normalizedText = text
      .replace(/^\uFEFF/, "")
      .replace(/"([^"]*)\r?\n([^"]*)"/g, (_, before, after) => `"${before} ${after}"`);
    const lines = normalizedText.split(/\r?\n/).filter((line) => line.trim());
    if (!lines.length) {
      return [];
    }
    const headers = lines[0].split("\t").map((header) => header.trim().replace(/^"|"$/g, ""));
    return lines.slice(1).map((line) => {
      const cells = line.split("\t");
      const row = {};
      headers.forEach((header, index) => {
        row[header] = cleanField(cells[index]);
      });
      return row;
    });
  }

  function pickupKey(row) {
    return [
      cleanField(row.title).toUpperCase(),
      cleanField(row.year),
      cleanField(row.cab).toUpperCase(),
      cleanField(row.bed),
      cleanField(row.size).toUpperCase()
    ].join("|");
  }

  function nonPickupKey(row) {
    return [
      cleanField(row.make).toUpperCase(),
      cleanField(row.model).toUpperCase(),
      cleanField(row.year),
      cleanField(row.type).toUpperCase(),
      cleanField(row.size).toUpperCase()
    ].join("|");
  }

  function sameText(left, right) {
    return cleanField(left).toUpperCase() === cleanField(right).toUpperCase();
  }

  // 数据分片带 kind；旧数据按 TYPE=Pickup 或 分类=皮卡 判定
  function recordKind(record) {
    if (record.kind) return record.kind;
    return sameText(record.type || record.construct, "Pickup") || cleanField(record.values?.["分类"]) === "皮卡" ? "pick" : "nonpick";
  }

  function compareBedValues(left, right) {
    const leftNumber = firstNumber(left);
    const rightNumber = firstNumber(right);
    if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber) && leftNumber !== rightNumber) {
      return leftNumber - rightNumber;
    }
    if (Number.isFinite(leftNumber) !== Number.isFinite(rightNumber)) {
      return Number.isFinite(leftNumber) ? -1 : 1;
    }
    return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
  }

  function firstNumber(value) {
    const match = cleanField(value).match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : Number.NaN;
  }

  function compareValues(left, right) {
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
      return leftNumber - rightNumber;
    }
    return String(left || "").localeCompare(String(right || ""), undefined, { numeric: true });
  }

  function fieldAtoms(value) {
    const text = cleanField(value);
    if (!text) {
      return [];
    }
    return uniqueInOrder(text.split(/\s*(?:\/|,|;|\||\+|&)\s*/).map(cleanField));
  }

  function fieldAtomicValues(value) {
    const text = cleanField(value);
    if (!text) {
      return [];
    }
    const years = expandYearRangeAtoms(text);
    if (years.length) {
      return years;
    }
    const pieces = text.split(/\s*(?:\/|\\|,|;|\|)\s*/).map(cleanField).filter(Boolean);
    return uniqueInOrder(pieces.length > 1 ? pieces : [text]);
  }

  function expandYearRangeAtoms(value) {
    const text = cleanField(value);
    const atoms = [];
    const rangePattern = /\b((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2})\b/g;
    let match;
    while ((match = rangePattern.exec(text))) {
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 100) {
        continue;
      }
      for (let year = start; year <= end; year += 1) {
        atoms.push(String(year));
      }
    }
    if (atoms.length) {
      return uniqueInOrder(atoms);
    }
    const singleYear = text.match(/^(?:19|20)\d{2}$/);
    return singleYear ? [text] : [];
  }

  function parseSizeViewYaml(text) {
    const result = { filters: {}, table_fields: {}, excel_source: {}, match_sources: [], size_reference: {}, size_colors: {} };
    let section = "";
    let keyName = "";
    let currentMatchSource = null;
    text.split(/\r?\n/).forEach((line) => {
      if (!line.trim() || line.trim().startsWith("#")) return;
      const indent = (line.match(/^\s*/) || [""])[0].length;
      const trimmed = line.trim();
      if (indent === 0 && trimmed.endsWith(":")) {
        section = trimmed.slice(0, -1);
        keyName = "";
        currentMatchSource = null;
        return;
      }
      if (section === "match_sources" && indent === 2 && trimmed.startsWith("- ")) {
        currentMatchSource = {};
        result.match_sources.push(currentMatchSource);
        const rest = trimmed.slice(2);
        if (rest.includes(":")) {
          const [rawKey, ...rawValue] = rest.split(":");
          currentMatchSource[rawKey.trim()] = parseYamlValue(rawValue.join(":").trim());
        }
        return;
      }
      if (section === "match_sources" && indent >= 4 && currentMatchSource && trimmed.includes(":")) {
        const [rawKey, ...rawValue] = trimmed.split(":");
        currentMatchSource[rawKey.trim()] = parseYamlValue(rawValue.join(":").trim());
        return;
      }
      if (indent === 2 && section === "excel_source" && trimmed.includes(":")) {
        const [rawKey, ...rawValue] = trimmed.split(":");
        result.excel_source[rawKey.trim()] = parseYamlValue(rawValue.join(":").trim());
        return;
      }
      if (indent === 2 && trimmed.endsWith(":") && (section === "filters" || section === "table_fields")) {
        keyName = trimmed.slice(0, -1);
        result[section][keyName] = result[section][keyName] || {};
        return;
      }
      if (indent === 2 && section === "size_reference" && trimmed.includes(":")) {
        const [rawKey, ...rawValue] = trimmed.split(":");
        result.size_reference[rawKey.trim()] = parseYamlValue(rawValue.join(":").trim());
        return;
      }
      if (indent === 2 && section === "size_colors" && trimmed.includes(":")) {
        const [rawKey, ...rawValue] = trimmed.split(":");
        result.size_colors[rawKey.trim()] = parseYamlValue(rawValue.join(":").trim());
        return;
      }
      if (indent >= 4 && keyName && trimmed.includes(":")) {
        const [rawKey, ...rawValue] = trimmed.split(":");
        result[section][keyName][rawKey.trim()] = parseYamlValue(rawValue.join(":").trim());
      }
    });
    return result;
  }

  function parseYamlValue(value) {
    const cleaned = value.replace(/^["']|["']$/g, "");
    if (/^(true|false)$/i.test(cleaned)) {
      return cleaned.toLowerCase() === "true";
    }
    return cleaned;
  }

  function mergeViewConfig(fallback, parsed) {
    const merged = {
      filters: { ...fallback.filters },
      table_fields: { ...fallback.table_fields },
      excel_source: { ...fallback.excel_source, ...(parsed.excel_source || {}) },
      match_sources: parsed.match_sources || fallback.match_sources || [],
      size_reference: { ...fallback.size_reference, ...(parsed.size_reference || {}) },
      size_colors: { ...fallback.size_colors, ...(parsed.size_colors || {}) }
    };
    Object.entries(parsed.filters || {}).forEach(([key, value]) => {
      merged.filters[key] = { ...(merged.filters[key] || {}), ...value };
    });
    Object.entries(parsed.table_fields || {}).forEach(([key, value]) => {
      merged.table_fields[key] = { ...(merged.table_fields[key] || {}), ...value };
    });
    return merged;
  }

  function csvList(value) {
    if (Array.isArray(value)) return value;
    return String(value || "").split(",").map(cleanField).filter(Boolean);
  }

  function unique(values) {
    return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  function uniqueInOrder(values) {
    const result = [];
    values.filter(Boolean).forEach((value) => {
      if (!result.includes(value)) {
        result.push(value);
      }
    });
    return result;
  }

  function uniqueYears(records) {
    const years = new Set();
    records.forEach((record) => record.years.forEach((year) => years.add(year)));
    return Array.from(years).sort((a, b) => a - b).map(String);
  }

  function expandYears(value) {
    const text = String(value || "");
    const rangeMatch = text.match(/\b(19\d{2}|20\d{2})\s*[-–]\s*(19\d{2}|20\d{2})\b/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (end >= start && end - start <= 150) {
        const years = [];
        for (let year = start; year <= end; year += 1) {
          years.push(year);
        }
        return years;
      }
    }
    return Array.from(new Set((text.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number)));
  }

  function normalizeMake(value) {
    return String(value || "").replace(/\s+\d+\s*\/\s*\d+\s*$/, "").trim();
  }

  function logoMake(tableBlock) {
    const alt = cleanField(tableBlock.querySelector(".brand-title-logo")?.getAttribute("alt"));
    return alt.replace(/\s+logo$/i, "");
  }

  function sourceTags(directoryName) {
    const normalized = normalizeSearchText(directoryName);
    const tags = new Set(normalized.split(/\s+/).filter(Boolean));
    if (normalized.includes("nonpick")) {
      tags.add("nonpick");
    } else if (normalized.includes("pick")) {
      tags.add("pick");
    }
    return Array.from(tags);
  }

  function searchTokens(value) {
    return normalizeSearchText(value).split(/\s+/).filter(Boolean);
  }

  function normalizeSearchText(value) {
    return String(value || "").toLowerCase().replace(/[-_/]+/g, " ").replace(/\s+/g, " ").trim();
  }

  // 同 MAKE、同 MODEL，且记录年份与代码年份区间有交集
  function recordMatchesVehicleCode(record, vehicleCode) {
    if (!sameText(record.make, vehicleCode.make) || !sameText(record.model, vehicleCode.model)) {
      return false;
    }
    const years = Array.isArray(record.years) && record.years.length ? record.years : expandYears(record.year);
    return years.some((year) => year >= vehicleCode.start && year <= vehicleCode.end);
  }

  function recordSearchAtoms(record) {
    if (record.searchAtoms) {
      return record.searchAtoms;
    }
    const values = [
      record.source,
      record.make,
      record.model,
      record.type,
      record.year,
      record.title,
      record.description,
      record.searchText,
      ...Object.values(record.values || {})
    ];
    const atoms = [];
    values.forEach((value) => {
      const text = cleanField(value);
      if (!text) return;
      atoms.push(text, ...fieldAtomicValues(text));
    });
    if (Array.isArray(record.years)) {
      record.years.forEach((year) => atoms.push(String(year)));
    }
    record.searchAtoms = uniqueInOrder(atoms.map(normalizeSearchText).filter(Boolean));
    return record.searchAtoms;
  }

  // ---------- 尺码配对数据（size-match-data.json，format_version 4）：一份分片，两种视图 ----------
  // 分片 records = A0 全量行（全量表视图），compressed = A1 压缩记录 {values, refs: [[行号, 被覆盖年份], ...]}（压缩表视图）。
  // 压缩记录不重复存放 A0 行：来源行按 refs 从本分片 records 还原，字段同构建端 build_size_match_code_data.to_source。
  const PICKUP_TYPE = "Pickup";

  // 同构建端 parse_years：一个四位数取它本身，多个取首尾之间的连续年份
  function spanYears(value) {
    const numbers = (String(value || "").match(/\d{4}/g) || []).map(Number);
    if (numbers.length <= 1) return numbers;
    const years = [];
    for (let year = numbers[0]; year <= numbers[numbers.length - 1]; year += 1) years.push(year);
    return years;
  }

  // EU 的身份版本还包含底盘号、改款和重名时追加的毫米尺寸。只在展示层提取车罩选型条件。
  const dimensionTag = /\bL\d{3,5}\s+W\d{3,5}\s+H\d{3,5}\b/gi;
  const bodyVersionToken = /^(?:[sml]wb|[ex]lwb|lwbmaxi|maxi|long|extralong|short|l[1-5]s?|wb\d{4}|jumbo|(?:l[1-5]|[a-z]{0,2})h[1-4]|(?:superhigh|high|low|mid|medium|med|std|standard)roof|[2-5]dr|[ds]rw|single|double|crew|(?:single|reg|double|crew|ext|super|club|quad|space|king)cab|[sd]cab|(?:long|short)bed|chassis|platform|dropside|widebody|wide|narrow)$/i;
  const versionLabels = new Map(Object.entries({
    prefl:"改款前", facelift:"改款后", swb:"短轴", mwb:"中轴", lwb:"长轴", elwb:"超长轴", xlwb:"超长轴",
    lowroof:"低顶", highroof:"高顶", midroof:"中顶", mediumroof:"中顶", superhighroof:"超高顶",
    "2dr":"2门", "3dr":"3门", "4dr":"4门", "5dr":"5门"
  }));

  function euVersionParts(raw) {
    const parts = raw.replace(/^Incl:\s*/i, "").split("/").map(part => part.trim());
    return parts.map(part => {
      const text = part.replace(dimensionTag, "").trim();
      const body = text.split(/\s+/).filter(token => bodyVersionToken.test(token)).join(" ");
      return {text, body};
    });
  }

  function briefVersions(parts, included) {
    const distinct = [...new Set(parts.filter(Boolean))];
    if (!distinct.length) return "";
    const more = distinct.length > 2 ? ` 等${distinct.length}种` : "";
    const partial = parts.includes("") && !more;
    return (included || partial ? "含 " : "") + distinct.slice(0, 2).join(" / ") + (more || (partial ? " 等" : ""));
  }

  function summarizeEuVersions(records) {
    // 在整品牌分片内判断同车型、同车身、重叠年份是否有多种尺码，避免筛选或翻页改变版本提示。
    const sizes = new Map();
    const prepared = records.map(record => {
      const v = record.values || {};
      const raw = String(v["版本"] || "");
      const parts = euVersionParts(raw);
      const identity = JSON.stringify([record.make, record.model, record.type, record.cab, record.bed, v["BED-TYPE"]]);
      const years = record.years?.length ? record.years : spanYears(record.year);
      const bodies = [...new Set(parts.map(part => part.body.toLowerCase()))];
      const familyKeys = years.map(year => JSON.stringify([identity, year]));
      const keys = familyKeys.flatMap(family => bodies.map(body => family + "/" + body));
      const size = record.size || v.SIZE || v["自动尺码"] || "";
      for (const key of [...familyKeys, ...keys]) {
        if (!sizes.has(key)) sizes.set(key, size);
        else if (sizes.get(key) !== size) sizes.set(key, null);
      }
      return {raw, parts, familyKeys, keys};
    });
    return records.map((record, i) => {
      const {raw, parts, familyKeys, keys} = prepared[i];
      const multipleSizes = !familyKeys.length || familyKeys.some(key => sizes.get(key) === null);
      const needOtherVersion = !familyKeys.length || keys.some(key => sizes.get(key) === null) || parts.every(part => !part.body);
      const restricted = /\b(?:excl|exclude[ds]?|excluding|except|only|without)\b|排除|仅限/i.test(raw);
      let tableVersion = "";
      if (restricted) {
        tableVersion = raw.replace(dimensionTag, "（按长宽高）");
      } else if (multipleSizes) {
        const labels = parts.map(part => needOtherVersion ? part.text : part.body);
        tableVersion = briefVersions(labels, /^Incl:/i.test(raw));
        if (needOtherVersion && raw.match(dimensionTag)) {
          tableVersion = [tableVersion, "核对长宽高"].filter(Boolean).join(" · ");
        }
      }
      tableVersion = tableVersion.replace(/\b[a-z\d]+\b/gi, word => versionLabels.get(word.toLowerCase()) || word);
      return {...record, tableVersion};
    });
  }

  function compressedSourceRow(row, year, pickup) {
    const values = (row && row.values) || {};
    const text = (key) => String(values[key] ?? "");
    return {
      "DIMENSION-ID": text("DIMENSION-ID"), MODEL: text("MODEL"), "版本": text("版本"), YEAR: String(year ?? ""),
      TYPE: pickup ? PICKUP_TYPE : text("结构"), CAB: text("CAB"), BED: text("BED"),
      ...(values["BED-TYPE"] ? { "BED-TYPE": text("BED-TYPE") } : {}),
      "L-MM": text("L-MM"), "W-MM": text("W-MM"), "H-MM": text("H-MM"),
      ...Object.fromEntries(["车形", "前宽系数", "匹配车长-MM", "插片指数"].filter(key => pickup && key in values).map(key => [key, text(key)])),
      ...Object.fromEntries(["原因", "候选", "车系", "标准MODEL", "车身形式", "标准版本"].filter(key => values[key]).map(key => [key, text(key)])),
      SHAPE: text("SHAPE"), "长度余量": text("自动长度余量"), "规则ID": text("规则ID"), "匹配尺码": text("匹配尺码")
    };
  }

  // 返回 { full: { records, columns }, compressed: { records, columns } | null }；旧格式（只有 records）没有压缩视图
  function expandMatchShard(payload) {
    const rawRows = Array.isArray(payload?.records) ? payload.records : [];
    const eu = payload?.name === "EU";
    const rows = eu ? summarizeEuVersions(rawRows) : rawRows;
    const full = { records: rows, columns: payload?.columns || [] };
    if (!Array.isArray(payload?.compressed)) return { full, compressed: null };
    const pickup = payload.kind === "pick";
    const records = payload.compressed.map((item, position) => {
      const values = item.values || {};
      const sources = (item.refs || []).map(([index, year]) => {
        if (!rows[index]) throw new Error(`Compressed record ${position} of ${payload.name}/${payload.make} refers to missing row ${index}`);
        const source = compressedSourceRow(rows[index], year, pickup);
        if (eu) {
          source.tableVersion = rows[index].tableVersion;
          source["代际"] = rows[index].values?.["代际"] || "";
        }
        return source;
      });
      const type = String(values.TYPE ?? "");
      return {
        make: String(values.MAKE || payload.make || ""), model: String(values.MODEL ?? ""), year: String(values.YEAR ?? ""),
        years: spanYears(values.YEAR), construct: type, type, cab: String(values.CAB ?? ""), bed: String(values.BED ?? ""),
        size: String(values.SIZE ?? ""), kind: payload.kind || (pickup ? "pick" : "nonpick"), values, sources
      };
    });
    return { full, compressed: { records: eu ? summarizeEuVersions(records) : records, columns: payload.compressed_columns || [] } };
  }

  // ---------- 全局搜索：按字段语义匹配，不在整行文本里做子串匹配 ----------
  // 旧逻辑把整行（含年份、长宽高、销量、CODE、尺码）拼成一段做子串匹配，「bmw 7」里的 7 命中 2017、长宽高、销量等，
  // 结果混入 3/5 系等上下文之外的车型。查询按空格分词，词内连字符等分隔去掉（f-150 → f150，cr-v → crv），
  // 年份区间（2008-2026）保留为一个区间词；每个词都要命中（AND，见 filterBySearchTokens 的逐词收窄）：
  // - 年份区间词：记录年份与区间有交集即命中（2009-2014 命中 2008-2026），不要求记录同时含首尾两年。
  // - 纯数字词：四位年份 → 记录年份包含该年；≥4 位 → CODE 前缀；其余只与 MODEL、版本 按空格分出的整词（去连字符）比较，
  //   要求整段数字相同（7 → 7、7 Series，不命中 X7/i7/700/740i/3 Series；740 → 740i；mazda 3 → 3，不命中 CX-3/CX-30）；
  //   车型名以品牌开头连写的（Mazda3）也可命中。
  // - 含中文的词：在身份字段文本（含 SHAPE 中文名）中做子串匹配。
  // - 其他词：身份字段（MAKE、MODEL、版本、TYPE、SHAPE、CAB、BED、SIZE、CODE；≥4 字符时含 规则ID）的单词前缀
  //   （含连字符拆开的部分，benz → Mercedes-Benz）或整段去分隔后的前缀（landrover → Land Rover）。长宽高、销量、长度余量、年份文本不参与。
  const IDENTITY_FIELDS = ["MAKE", "MODEL", "版本", "TYPE", "CONST", "结构", "SHAPE", "CAB", "BED", "SIZE", "CODE"];
  const NUMERIC_FIELDS = ["MODEL", "版本"];
  const RULE_ID_MIN_LENGTH = 4;
  const CJK = /[㐀-鿿]/;
  const WORD_SEPARATORS = /[-_/]+/g;

  function searchQueryTokens(value) {
    return String(value || "").toLowerCase().split(/\s+/).flatMap((part) => {
      const range = /^((?:19|20)\d{2})[-–]((?:19|20)\d{2})$/.exec(part);
      if (range) return [[range[1], range[2]].sort().join("-")];
      const compact = part.replace(WORD_SEPARATORS, "");
      return compact ? [compact] : [];
    });
  }

  function fieldWords(text) {
    return normalizeSearchText(text).split(/\s+/).filter(Boolean);
  }

  function compactWords(text) {
    return String(text || "").toLowerCase().split(/\s+/).map((word) => word.replace(WORD_SEPARATORS, "")).filter(Boolean);
  }

  function recordSearchIndex(record, shapeLabels = {}) {
    if (record.searchIndex) return record.searchIndex;
    const values = record.values || {};
    const pick = (key) => cleanField(values[key] ?? (key === "MAKE" ? record.make : key === "MODEL" ? record.model : ""));
    const fields = {};
    IDENTITY_FIELDS.forEach((key) => { fields[key] = pick(key); });
    if (!fields.TYPE) fields.TYPE = cleanField(record.type || record.construct);
    if (!fields.SIZE) fields.SIZE = cleanField(record.size);
    // HTML 尺码表记录（Size Chart 页）没有结构化字段时退回标题与说明
    const hasFields = Object.values(fields).some(Boolean);
    const extra = hasFields ? [] : [record.title, record.description].map(cleanField).filter(Boolean);
    const shapes = fieldAtoms(fields.SHAPE).map((shape) => shapeLabels[shape]?.label || "").filter(Boolean);
    const texts = [...Object.values(fields), record.tableVersion, ...extra, ...shapes].filter(Boolean);
    const words = uniqueInOrder(texts.flatMap((text) => [...fieldWords(text), ...compactWords(text)]));
    const models = modelKeys(fields.MODEL);
    const compacts = uniqueInOrder([...texts.map(compactName), ...models].filter(Boolean));
    const make = normalizeSearchText(fields.MAKE).replace(/\s+/g, "");
    const numericWords = uniqueInOrder([...NUMERIC_FIELDS.map((key) => fields[key]), ...extra].flatMap(compactWords).flatMap((word) => (
      make && word.length > make.length && word.startsWith(make) ? [word, word.slice(make.length)] : [word]
    )));
    const years = Array.isArray(record.years) && record.years.length ? record.years.map(Number) : expandYears(record.year || values.YEAR);
    record.searchIndex = {
      words, compacts, numericWords: [...numericWords, ...models], years,
      code: normalizeSearchText(fields.CODE).replace(/\s+/g, ""),
      ruleId: normalizeSearchText(values["规则ID"]),
      text: normalizeSearchText(texts.join(" "))
    };
    return record.searchIndex;
  }

  function recordMatchesSearchToken(record, token, shapeLabels) {
    const index = recordSearchIndex(record, shapeLabels);
    const range = /^(\d{4})-(\d{4})$/.exec(token);
    if (range) return index.years.some((year) => year >= Number(range[1]) && year <= Number(range[2]));
    if (/^\d+$/.test(token)) {
      if (token.length === 4 && index.years.includes(Number(token))) return true;
      if (token.length >= 4 && index.code.startsWith(token)) return true;
      // 整段数字：7 命中 7、7 Series、740i 的 740 不命中 7；不命中 700、75（7 后面紧跟数字的是另一个车型号）
      return index.numericWords.some((word) => word.startsWith(token) && !/^(?:\d|\.\d)/.test(word.slice(token.length)));
    }
    if (CJK.test(token)) return index.text.includes(token);
    if (token.length >= RULE_ID_MIN_LENGTH && index.ruleId.startsWith(token)) return true;
    return index.words.some((word) => word.startsWith(token)) || index.compacts.some((compact) => compact.startsWith(token));
  }

  // 逐词收窄：按查询顺序，每个词在前面词的结果内筛选；某个词会把结果清空（数据里没有对应值，如 short bed 没有映射、
  // cab / bed 只是字段名）时忽略该词并记入 ignored，不让一个无映射的词把全部记录清空。matches(record, token) 由调用方给出。
  const compactName = (name) => normalizeSearchText(name).replace(/\s+/g, "");
  const searchMake = (record) => record.make || record.values?.MAKE || "";
  const searchModel = (record) => record.model || record.values?.MODEL || "";

  // 保留完整 MODEL，斜杠两侧的成员也具有相同的精确匹配资格。
  const modelNames = model => uniqueInOrder([model, ...String(model).split("/").map(s => s.trim())].filter(Boolean));
  const modelKeyCache = new Map();
  function modelKeys(model) {
    if (!modelKeyCache.has(model)) modelKeyCache.set(model, modelNames(model).map(compactName).filter(Boolean));
    return modelKeyCache.get(model);
  }

  // 只拼接目录中已有的车型名，优先最长名称，保留年份和品牌条件。
  function joinModelTokens(tokens, records, makes) {
    if (tokens.length < 2) return tokens;
    const brand = tokens.find(t => makes.has(t));
    const names = new Set();
    for (const record of records) {
      if (brand && !makes.get(brand).has(searchMake(record))) continue;
      for (const key of modelKeys(searchModel(record))) names.add(key);
    }
    const result = [];
    for (let i = 0; i < tokens.length;) {
      let end = i + 1, key = tokens[i];
      if (key !== brand && !/^(19|20)\d{2}(-\d{4})?$/.test(key)) {
        let candidate = key;
        for (let j = end; j < tokens.length; j++) {
          if (tokens[j] === brand || /^(19|20)\d{2}(-\d{4})?$/.test(tokens[j])) break;
          candidate += tokens[j];
          if (names.has(candidate)) { key = candidate; end = j + 1; }
        }
      }
      result.push(key);
      i = end;
    }
    return result;
  }

  function makeNameIndex(names, aliases) {
    const byName = new Map();
    const byMake = new Map(Object.entries(aliases).map(([make, names]) => [compactName(make), names]));
    for (const make of new Set([...names, ...Object.keys(aliases)])) {
      for (const name of [make, ...(byMake.get(compactName(make)) || [])]) {
        for (const key of [compactName(name), ...fieldWords(name)].filter(Boolean)) {
          if (!byName.has(key)) byName.set(key, new Set());
          byName.get(key).add(make);
        }
      }
    }
    return byName;
  }

  function modelMatchesName(model, token) {
    return compactName(model).startsWith(token) || fieldWords(model).some(word => word.startsWith(token));
  }

  function requestedModelGroups(token, groups) {
    return groups.filter(group => [group.name, ...group.aliases].some(name => compactName(name) === token));
  }

  function matchesModelGroup(record, group) {
    return sameText(searchMake(record), group.make) && group.members.some(model => modelKeys(searchModel(record)).includes(compactName(model)));
  }

  function filterBySearchTokens(records, tokens, matches, makeAliases = {}, modelGroups = []) {
    let current = records;
    const ignored = [];
    const makeNames = makeNameIndex(records.map(searchMake), makeAliases);
    tokens = joinModelTokens(tokens, records, makeNames);
    tokens.forEach((token) => {
      const makes = makeNames.get(token);
      const groups = requestedModelGroups(token, modelGroups);
      const next = groups.length
        ? current.filter(record => groups.some(group => matchesModelGroup(record, group)))
        : makes
        ? current.filter(record => makes.has(searchMake(record)) || modelMatchesName(searchModel(record), token))
        : current.filter(record => matches(record, token));
      if (next.length || makes || groups.length) current = next;
      else ignored.push(token);
    });
    // Prefer a fully named MODEL over a longer derivative whose extra name was
    // not requested (F-150 must not silently include F-150 Raptor). Conversely,
    // an explicit longer name takes priority over its base MODEL.
    const requested = new Set(tokens.filter(token => !makeNames.has(token)));
    const exact = current.filter(record => modelKeys(searchModel(record)).some(key => requested.has(key)));
    if (exact.length) current = exact;
    return { records: current, ignored };
  }

  // 查询提到的车型在车型代码表（vehicle-codes.json：CODE 前四位 → MAKE、MODEL、kinds）里只属于一个类别时返回该类别，否则 ""。
  // 车型词：与 MODEL 去分隔的整段（f150、silverado1500）、首个单词（silverado）或斜杠分开的部分（2500/3500）相同；
  // 查询同时含 MAKE 时只看该 MAKE 的车型。没有车型词时，只提到一个 MAKE 且它全部车型同属一个类别（Ram）也算。
  function queryVehicleKind(tokens, codes, makeAliases = {}, modelGroups = []) {
    const entries = Object.values(codes || {}).filter((entry) => entry && entry.make && Array.isArray(entry.kinds));
    const makeNames = makeNameIndex(entries.map(entry => entry.make), makeAliases);
    tokens = joinModelTokens(tokens, entries, makeNames);
    const groups = tokens.flatMap(token => requestedModelGroups(token, modelGroups));
    if (groups.length) {
      const kinds = uniqueInOrder(entries.filter(entry => groups.some(group => matchesModelGroup(entry, group))).flatMap(entry => entry.kinds));
      return kinds.length === 1 ? kinds[0] : "";
    }
    const words = tokens.filter((token) => token.length >= 2 && !/^(?:19|20)\d{2}(?:-\d{4})?$/.test(token));
    const makes = new Set(entries.map((entry) => entry.make).filter((make) => (
      words.some(word => makeNames.get(word)?.has(make)) || fieldWords(make).some((word) => word.length >= 3 && words.includes(word))
    )));
    const inMake = entries.filter((entry) => !makes.size || makes.has(entry.make));
    let candidates = inMake.filter(entry => [...modelKeys(entry.model), compactWords(entry.model)[0]].some(key => words.includes(key) && !makeNames.get(key)?.has(entry.make)));
    if (!candidates.length && makes.size) {
      const brandWords = words.filter(word => makeNames.has(word));
      candidates = entries.filter(entry => makes.has(entry.make) || brandWords.some(word => modelMatchesName(entry.model, word)));
    }
    const kinds = uniqueInOrder(candidates.flatMap((entry) => entry.kinds));
    return kinds.length === 1 ? kinds[0] : "";
  }

  const fieldLabels = {
    MAKE:"品牌", MODEL:"车型", YEAR:"年款", TYPE:"车身", SHAPE:"车形名称", SIZE:"尺码",
    CODE:"代号", CAB:"驾驶室", BED:"货箱", "BED-TYPE":"货箱类型", SOURCE:"市场",
    "L-MM":"车长", "W-MM":"车宽", "H-MM":"车高", "DIMENSION-ID":"尺寸ID", TRIM:"配置", TABLEVERSION:"展示版本"
  };
  const aliases = new Map(Object.entries(fieldLabels).map(([k,v])=>[v,k]));
  aliases.set("年份","YEAR");
  aliases.set("适配尺码","SIZE");
  const fieldKey = name => (aliases.get(name) || aliases.get(name.toUpperCase()) || name).toLowerCase();
  const fieldName = key => key==="type" || key==="size" ? key : key.toUpperCase();
  aliases.set("销量","销量合计");
  const fieldPattern = /(?:^|(?<=[\s,，]))([^\s,，="“”<>≤≥＞＜＝]+)\s*([<>＜＞][=＝]?|[=＝≤≥])\s*("(?:\\.|[^"\\])*"|“[^”]*”|[^\s,，"“”]+)/gu;
  function numericField(value) {
    const text=String(value??"").trim();
    if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)$/.test(text)) return NaN;
    return Number(text.replace(/,/g,""));
  }
  function parseGlobalSearch(query) {
    const fields = Object.create(null), bounds = Object.create(null);
    const text = query.replace(fieldPattern, (_, name, operator, raw) => {
      const op=operator.normalize("NFKC").replace("≥",">=").replace("≤","<=");
      const key=fieldKey(name);
      const value = (/^["“]/.test(raw) ? raw.slice(1,-1).replace(/\\(["\\])/g,"$1") : raw).trim();
      if (op==="=") {
        if (value) (fields[key] ??= []).push(value);
      } else (bounds[key] ??= []).push({op,limit:numericField(value)});
      return " ";
    });
    const branches=text.split(/[,，]/).map(searchQueryTokens).filter(tokens => tokens.length);
    return Object.keys(bounds).length ? {branches,fields,bounds} : {branches,fields};
  }

  function fieldCriteria({fields,bounds={}}) {
    return [...new Set([...Object.keys(fields),...Object.keys(bounds)])].map(key =>
      [key, fields[key], bounds[key]]);
  }

  function fieldValues(record, key, source) {
    const v = record.values || {};
    if (key==="tableversion") return [source?.tableVersion ?? record.tableVersion].filter(Boolean);
    const name = fieldName(key).toUpperCase();
    const value = source?.[name] ?? v[name] ?? ({
      MAKE:record.make, MODEL:record.model, YEAR:record.year, SIZE:record.size,
      TYPE:record.type || v["结构"], CAB:record.cab, BED:record.bed
    })[name];
    if (value==null || value==="") return [];
    if (key==="year") return String(value).split(/[,;，、/]/).flatMap(part=>expandYearRangeAtoms(part.trim()));
    if (key==="model") return modelNames(String(value));
    if (["type","size","shape","cab","bed"].includes(key)) return fieldAtoms(value);
    return [String(value).trim()];
  }

  function fieldsMatch(record, entries, source) {
    // Match every bound for one field against the same value (including an individual model year).
    return entries.every(([key,choices,bounds])=>fieldValues(record,key,source).some(value=>{
      if (choices && !choices.some(choice=>key==="model" ? compactName(value)===compactName(choice) :
          sameText(choice,value) || (["市场潜力","销量合计","l-mm","w-mm","h-mm"].includes(key) && numericField(choice)===numericField(value)))) return false;
      if (!bounds) return true;
      const n=numericField(value);
      return Number.isFinite(n) && bounds.every(({op,limit})=>Number.isFinite(limit) &&
        (op===">" ? n>limit : op===">=" ? n>=limit : op==="<" ? n<limit : n<=limit));
    }));
  }

  function runGlobalSearch(records, query, matches, makeAliases, modelGroups) {
    const parsed=parseGlobalSearch(query);
    const {branches,fields,bounds}=parsed;
    const entries=fieldCriteria(parsed);
    if (!branches.length && !entries.length) return {records, ignored: []};
    const ignored = new Set();
    const hits = new Set();
    for (const tokens of branches) {
      const result = filterBySearchTokens(records, tokens, matches, makeAliases, modelGroups);
      result.ignored.forEach(token => ignored.add(token));
      if (result.ignored.length < tokens.length) result.records.forEach(record => hits.add(record));
    }
    const selected = records.filter(record => (!branches.length || hits.has(record)) &&
      (!entries.length || (!(fields.year || bounds?.year) || !record.sources?.length) && fieldsMatch(record,entries)
        || record.sources?.some(s=>fieldsMatch(record,entries,s))));
    return {records: selected, ignored: [...ignored]};
  }

  // Compare each branch independently so "A3 2018, Q5 2022" cannot borrow the other model's year.
  function matchingSources(record, query, matches, makeAliases={}, modelGroups=[]) {
    const result=new Map();
    if (!record.sources?.length || !query.trim()) return {hits:result,expand:false};
    const parsed=parseGlobalSearch(query);
    const {branches,fields}=parsed, entries=fieldCriteria(parsed);
    const makes=makeNameIndex([searchMake(record)],makeAliases);
    let hasDetail=entries.some(([key])=>key!=="make" && key!=="model");
    // Pure make/model and aggregate metric conditions cannot narrow any source interval.
    if (!branches.length && entries.every(([key])=>["make","model","size","市场潜力","销量合计"].includes(key))) return {hits:result,expand:false};
    const candidates=record.sources.filter(source=>fieldsMatch(record,entries,source)).map(source=>{
      const years=fieldValues(record,"year",source).map(Number);
      // A source owns its own model, year, body and version. Never reuse the parent's cached index.
      const values={...record.values,...source};
      const item={...record,values,years,year:values.YEAR,model:values.MODEL||record.model,
        type:values.TYPE,construct:values.TYPE,tableVersion:source.tableVersion,
        sources:[],searchIndex:undefined};
      return {source,years,item};
    });
    for (const tokens of branches.length ? branches : [[]]) {
      if (tokens.length) {
        const branch=filterBySearchTokens([record],tokens,matches,makeAliases,modelGroups);
        if (!branch.records.length || branch.ignored.length) continue;
      }
      const names=joinModelTokens(tokens,[record],makes);
      const ranges=names.filter(t=>/^(?:18|19|20)\d{2}(?:-\d{4})?$/.test(t) && !modelKeys(searchModel(record)).includes(t))
        .concat(fields.year||[]).flatMap(t=>expandYearRangeAtoms(t).map(Number));
      const terms=names.filter(t=>!makes.get(t)?.has(searchMake(record)));
      if (ranges.length || terms.some(t=>!modelMatchesName(searchModel(record),t) &&
          !requestedModelGroups(t,modelGroups).some(g=>matchesModelGroup(record,g)))) hasDetail=true;
      for (const {source,years,item} of candidates) {
        if (!terms.every(t=>{
          const groups=requestedModelGroups(t,modelGroups);
          return groups.length ? groups.some(g=>matchesModelGroup(item,g)) : matches(item,t);
        })) continue;
        const overlap=years.filter(y=>ranges.includes(y));
        if (ranges.length && !overlap.length) continue;
        result.set(source,[...new Set([...(result.get(source)||[]),...overlap])]);
      }
    }
    // A detail query warrants expansion only when the union of hits narrows this particular parent.
    const expand=hasDetail && result.size>0 && result.size<record.sources.length;
    return {hits:expand ? result : new Map(),expand};
  }

  function matchedYearLabel(years,fallback) {
    const spans=[];
    for (const year of [...years].sort((a,b)=>a-b)) {
      const last=spans.at(-1);
      if (last && last[1]+1===year) last[1]=year;
      else spans.push([year,year]);
    }
    return spans.map(([a,b])=>a===b?String(a):a+"-"+b).join(" / ") || fallback;
  }

  function searchSuggestions(query, records, search) {
    if (!query.trim()) return [];
    if (/(?:^|[\s,，])[^\s,，="<>]+\s*[<>＜＞≤≥][=＝]?\s*[^\s,，]*$/u.test(query)) return [];
    const draft=/(?:^|[\s,，])([^\s,，="]+)\s*=\s*(?:"([^"]*)|([^\s,，"]*))$/u.exec(query);
    const tail=/(?:^|[\s,，])([^\s,，="]+)$/u.exec(query);
    const prefix=(draft ? draft[2]||draft[3]||"" : tail?.[1]||"").toLowerCase();
    const base=query.slice(0,draft?.index ?? tail?.index ?? query.length).trimEnd();
    const options=[];
    const last=/(?:^|[,，])\s*([^,，=]+)$/.exec(query);
    if (!draft && last?.[1].trim()) {
      const text=compactName(last[1]), models=new Set();
      for (const record of search(records,query).records) {
        for (const name of modelNames(searchModel(record))) {
          const label=(searchMake(record)+" "+name).trim();
          const keys=[compactName(name),compactName(label)];
          if (keys.some(key=>key.startsWith(text))&&!keys.includes(text)) models.add(label);
        }
      }
      for (const label of [...models].sort().slice(0,5))
        options.push({label,query:query.slice(0,query.lastIndexOf(last[1]))+label});
    }
    const keys=new Set();
    if (draft) { keys.clear(); keys.add(fieldKey(draft[1])); }
    else for (const r of records) {
      if (r.tableVersion) keys.add("tableversion");
      for (const key of Object.keys(r.values||{})) keys.add(key.toLowerCase());
      for (const s of r.sources||[]) for (const key of Object.keys(s)) keys.add(key.toLowerCase());
    }
    const named=!draft && prefix ? [...keys].filter(k=>k.startsWith(prefix) ||
      (fieldLabels[k.toUpperCase()]||"").startsWith(prefix) || fieldKey(prefix)===k) : [];
    for (const key of named) {
      if (!["市场潜力","销量合计"].includes(key)) continue;
      for (const op of [">","<"]) {
        const label=fieldName(key)+op;
        options.push({label,query:[base,label].filter(Boolean).join(" "),field:true});
      }
    }
    const hits=base ? search(records,base).records : records;
    const {fields}=parseGlobalSearch(base);
    const offer=(key,value)=>{
      const label=fieldName(key)+"="+JSON.stringify(value);
      return {label,query:[base,label].filter(Boolean).join(" ")};
    };
    function addFields(context) {
      for (const key of new Set(["year","model","make","type","size","shape","版本","cab","bed","code",...keys])) {
        if (!keys.has(key)) continue;
        const field=fieldName(key);
        const title=fieldLabels[key.toUpperCase()];
        options.push({label:(title?title+" · ":"")+field+"=",query:[context,field+"="].filter(Boolean).join(" "),field:true});
      }
    }
    if (!draft && !prefix) {
      addFields(base);
      return options;
    }
    if (!draft && last?.[1] && !named.length) {
      const text=compactName(last[1]);
      const exact=hits.some(r=>modelKeys(searchModel(r)).some(key=>key===text || compactName(searchMake(r))+key===text));
      if (exact) {
        addFields(query);
        return options;
      }
    }
    const values=[];
    for (const key of named.length ? named : keys) {
      const counts=new Map();
      const filter=(!draft && named.length) ? "" : prefix;
      const limit=draft ? 24 : named.length ? 6 : 2;
      if (!draft && !named.length && key==="year" && !/^\d{1,4}$/.test(prefix)) continue;
      const name=key.toUpperCase();
      const possible=value=>value!=null && String(value).toLowerCase().startsWith(filter);
      for (const row of hits) {
        const pool=new Set();
        for (const source of [row,...(row.sources||[])]) {
          if (key==="year" && source===row && row.sources?.length) continue;
          const value=key==="tableversion"?source.tableVersion:(source===row?row.values:source)?.[name];
          if (source!==row && !value) continue;
          if (filter && !["year","model","type","size","shape"].includes(key) && !possible(value)) continue;
          for (const atom of fieldValues(row,key,source===row?null:source)) pool.add(atom);
        }
        for (const value of pool) {
          if (!value || !value.toLowerCase().startsWith(filter) || fields[key]?.includes(value)) continue;
          counts.set(value,(counts.get(value)||0)+1);
        }
      }
      const sorted=[...counts].sort((a,b)=>Number(b[0].toLowerCase()===filter)-Number(a[0].toLowerCase()===filter) ||
        b[1]-a[1] || b[0].localeCompare(a[0],undefined,{numeric:true}));
      for (const [value,count] of sorted.slice(0,limit)) values.push({...offer(key,value),count,exact:value.toLowerCase()===prefix});
    }
    options.push(...values.sort((a,b)=>Number(b.exact)-Number(a.exact)).slice(0,24));
    return options;
  }

  function cleanField(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function cleanText(element) {
    if (!element) {
      return "";
    }
    return element.textContent.replace(/\s+/g, " ").trim();
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  return {
    parseTsv,
    extractRecords,
    logoMake,
    sourceTags,
    pickupKey,
    nonPickupKey,
    sameText,
    recordKind,
    compareBedValues,
    firstNumber,
    compareValues,
    fieldAtoms,
    fieldAtomicValues,
    expandYearRangeAtoms,
    parseSizeViewYaml,
    parseYamlValue,
    mergeViewConfig,
    csvList,
    unique,
    uniqueInOrder,
    uniqueYears,
    expandYears,
    normalizeMake,
    searchTokens,
    normalizeSearchText,
    recordMatchesVehicleCode,
    recordSearchAtoms,
    searchQueryTokens,
    spanYears,
    compressedSourceRow,
    expandMatchShard,
    recordSearchIndex,
    recordMatchesSearchToken,
    filterBySearchTokens,
    parseGlobalSearch,
    matchingSources,
    matchedYearLabel,
    runGlobalSearch,
    matchesModelGroup,
    searchSuggestions,
    queryVehicleKind,
    cleanField,
    cleanText,
    escapeHtml
  };
});
