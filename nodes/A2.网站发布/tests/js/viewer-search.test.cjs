// node --test tests/js/viewer-search.test.cjs
// 尺码配对：全局搜索按字段语义匹配（R3）与「一份分片两种视图」的还原（R1/R2），需求见 docs/size-match-acceptance.md。
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const D = require(path.join(__dirname, "..", "..", "src", "site_overrides", "assets", "app", "viewer-data.js"));

function row(make, model, year, extra = {}) {
  const values = { MAKE: make, MODEL: model, YEAR: year, "结构": "Sedan", TYPE: "Sedan", SIZE: "3M-0", "L-MM": "4777", "销量合计": "17007", ...extra };
  return { make, model, year, years: D.spanYears(year), type: values.TYPE, size: values.SIZE, values };
}

function search(records, query) {
  const tokens = D.searchQueryTokens(query);
  return records.filter((record) => tokens.every((token) => D.recordMatchesSearchToken(record, token))).map((record) => record.model);
}

const BMW = [
  row("BMW", "3 Series", "2012-2018", { CODE: "19031218" }),
  row("BMW", "5 Series", "2017-2023", { CODE: "19051723", SIZE: "7M" }),
  row("BMW", "7 Series", "2016-2022", { CODE: "19071622" }),
  row("BMW", "X7", "2019-2026", { CODE: "19271926", TYPE: "SUV" }),
  row("BMW", "i7", "2023-2026", { CODE: "19287326" }),
  row("BMW", "1 Series", "2008-2013", { CODE: "19160813", SIZE: "3M-0" })
];

test("explicit MODEL names separate base cars from 2dr and Raptor derivatives", () => {
  const records = [row("Ford", "F-150", "2021-2026"), row("Ford", "F-150 Raptor", "2021-2026"),
    row("Jeep", "Wrangler", "2021-2026"), row("Jeep", "Wrangler 2dr", "2021-2026")];
  const select = (query) => D.filterBySearchTokens(records, D.searchQueryTokens(query),
    (record, token) => D.recordMatchesSearchToken(record, token)).records.map(record => record.model);
  assert.deepEqual(select("Ford F-150 2025"), ["F-150"]);
  assert.deepEqual(select("Ford F-150 Raptor 2025"), ["F-150 Raptor"]);
  assert.deepEqual(select("Jeep Wrangler"), ["Wrangler"]);
  assert.deepEqual(select("Jeep Wrangler 2dr"), ["Wrangler 2dr"]);
});

test("global search treats slash members and standalone names equally and preserves filters", () => {
  const records = [row("Audi", "S3", "2027"), row("Audi", "A3/S3", "2015-2016"),
    row("Audi", "A3/S3/RS3", "2017-2026"), row("Audi", "Q8/SQ8/RS Q8", "2020-2026"),
    row("Audi", "S3 Sportback", "2027"), row("Other", "S3", "2020")];
  const find = (rows, query) => D.runGlobalSearch(rows, query, D.recordMatchesSearchToken);
  for (const q of ["Audi S3", "audi S 3"]) assert.deepEqual(find(records, q), {records: records.slice(0, 3), ignored: []});
  for (const q of ["RS 3", "Audi RS3", "Audi RS-3", "Audi S3 2020", "Audi A3/S3/RS3"]) {
    assert.deepEqual(find(records, q), {records: [records[2]], ignored: []});
  }
  for (const q of ["Audi RS Q8", "RSQ8", "Audi RS Q 8"]) assert.deepEqual(find(records, q), {records:[records[3]], ignored:[]});
  assert.deepEqual(find(records, "Audi S3 Sportback").records, [records[4]]);
  assert.ok(D.searchSuggestions("Audi RS", records, find).some(o => o.label === "Audi RS3"));
});

test("numeric and multiword members are searchable across makes and vehicle kinds", () => {
  const rows = [row("Ram", "2500/3500", "2021"), row("Ram", "3500", "2022"),
    row("Ram", "35000", "2023"), row("BYD", "Atto 3 / Atto 3 Evo", "2025")];
  const find = q => D.runGlobalSearch(rows, q, D.recordMatchesSearchToken);
  assert.deepEqual(find("Ram 3500").records, rows.slice(0, 2));
  assert.deepEqual(find("BYD Atto3Evo").records, [rows[3]]);
  const codes = [{make:"Example", model:"AB/RS3", kinds:["pick"]}, {make:"Example", model:"RS6", kinds:["nonpick"]}];
  assert.equal(D.queryVehicleKind(["example","rs","3"], codes), "pick");
});

test("bmw 7 only returns the 7 Series (no years, sizes, sales, codes or X7/i7 leaking in)", () => {
  assert.deepEqual(search(BMW, "bmw 7"), ["7 Series"]);
  assert.deepEqual(search(BMW, "BMW 7 series"), ["7 Series"]);
  assert.deepEqual(search(BMW, "bmw 3"), ["3 Series"]);
  assert.deepEqual(search(BMW, "bmw x7"), ["X7"]);
});

test("numbers must match a whole model number: 7 is not 700 or 740i, 740 finds the 740i version", () => {
  const cars = [row("BMW", "7", "2015-2022"), row("BMW", "700", "1959-1965"), row("BMW", "75", "1990"),
    row("BMW", "7 Series", "2016-2022", { "版本": "740i" }), row("BMW", "5 Series", "2017-2023", { "版本": "540i" })];
  assert.deepEqual(search(cars, "bmw 7"), ["7", "7 Series"]);
  assert.deepEqual(search(cars, "bmw 740"), ["7 Series"]);
  assert.deepEqual(search(cars, "bmw 70"), []);
});

test("four-digit years match the record's year span, not text inside other numbers", () => {
  assert.deepEqual(search(BMW, "bmw 2017"), ["3 Series", "5 Series", "7 Series"]);
  assert.deepEqual(search(BMW, "7 series 2016-2017"), ["7 Series"]);
  assert.deepEqual(search(BMW, "bmw 2030"), []);
});

test("numeric model search excludes decimal model numbers; word prefixes include named variants", () => {
  const cars = [row("BMW", "3 Series", "2020"), row("BMW", "3.0CS", "1970"),
    row("BMW", "X5", "2020"), row("BMW", "X5 M", "2020")];
  assert.deepEqual(search(cars, "bmw 3"), ["3 Series"]);
  assert.deepEqual(search(cars, "bmw x5"), ["X5", "X5 M"]);
});

test("a year range matches every record whose years overlap it, not only records that contain both ends", () => {
  const trucks = [
    row("Ford", "F-150", "2004-2008", { CAB: "SuperCrew", BED: "5.5" }), row("Ford", "F-150", "2009-2014", { CAB: "SuperCab", BED: "6.5" }),
    row("Ford", "F-150", "2021-2026", { CAB: "SuperCrew", BED: "5.5" }), row("Ford", "F-150", "1997-2003", { CAB: "Regular", BED: "8" })
  ];
  assert.deepEqual(D.searchQueryTokens("Ford F-150 2008-2026"), ["ford", "f150", "2008-2026"]);
  assert.deepEqual(D.searchQueryTokens("2026–2008"), ["2008-2026"], "倒序与长破折号统一成升序区间");
  assert.deepEqual(search(trucks, "ford f150 2008-2026").length, 3, "2009-2014 不含首尾两年也在区间内");
  assert.deepEqual(search(trucks, "f150 1990-1996"), []);
});

test("filterBySearchTokens ignores words that would empty the result (short bed has no mapping) and reports them", () => {
  const trucks = [
    row("Ford", "F-150", "2009-2014", { CAB: "SuperCrew", BED: "5.5" }), row("Ford", "F-150", "2015-2020", { CAB: "SuperCab", BED: "6.5" }),
    row("Chevrolet", "Silverado 1500", "2019-2026", { CAB: "Crew Cab", BED: "Short Bed" }), row("Ford", "F-150", "1997-2003", { CAB: "SuperCrew", BED: "5.5" })
  ];
  const matches = (record, token) => D.recordMatchesSearchToken(record, token);
  const result = D.filterBySearchTokens(trucks, D.searchQueryTokens("Ford F-150 2008-2026 SuperCrew Cab Short Bed"), matches);
  assert.deepEqual(result.records.map((record) => `${record.model} ${record.year}`), ["F-150 2009-2014"]);
  assert.deepEqual(result.ignored, ["cab", "short", "bed"], "Silverado 的 Crew Cab / Short Bed 不能把 F-150 结果清空");
  assert.deepEqual(D.filterBySearchTokens(trucks, ["silverado", "short"], matches).ignored, [], "有映射时照常收窄");
  assert.deepEqual(D.filterBySearchTokens([], ["ford"], matches), { records: [], ignored: ["ford"] });
});

test("queryVehicleKind finds the vehicle kind from MAKE / MODEL words in the vehicle code table", () => {
  const codes = {
    "0100": { make: "Ford", model: "F-150", kinds: ["pick"] }, "0103": { make: "Ford", model: "Mustang", kinds: ["nonpick"] },
    "1000": { make: "Ram", model: "1500", kinds: ["pick"] }, "1001": { make: "Ram", model: "2500/3500", kinds: ["pick"] },
    "0001": { make: "Chevrolet", model: "Silverado 1500", kinds: ["pick"] }, "1907": { make: "BMW", model: "7 Series", kinds: ["nonpick"] },
    "0300": { make: "Jeep", model: "Gladiator", kinds: ["nonpick", "pick"] }
  };
  const kind = (query) => D.queryVehicleKind(D.searchQueryTokens(query), codes);
  assert.equal(kind("Ford F-150 2008-2026"), "pick");
  assert.equal(kind("Ford F-150 2008-2026 SuperCrew Cab Short Bed"), "pick");
  assert.equal(kind("f150"), "pick");
  assert.equal(kind("chevrolet silverado"), "pick");
  assert.equal(kind("ram"), "pick", "只提到 MAKE 且其车型全是皮卡");
  assert.equal(kind("ram 3500"), "pick");
  assert.equal(kind("ford mustang 2017"), "nonpick");
  assert.equal(kind("ford"), "", "MAKE 两类都有时不切换");
  assert.equal(kind("jeep gladiator"), "", "车型两类都有时不切换");
  assert.equal(kind("2017"), "");
  assert.equal(kind("bmw 7"), "nonpick", "MAKE 只有非皮卡车型");
  assert.equal(D.queryVehicleKind(["f150"], null), "");
});

test("codes match by prefix of at least four digits; short numbers never hit CODE", () => {
  assert.deepEqual(search(BMW, "1907"), ["7 Series"]);
  assert.deepEqual(search(BMW, "19"), []);
});

test("hyphenated and compact model names, brand-prefixed models, multi-word makes", () => {
  const cars = [
    row("Ford", "F-150", "2015-2020"), row("Honda", "CR-V", "2017-2022"), row("Mazda", "3", "2019-2026"),
    row("Mazda", "CX-3", "2016-2021"), row("Mazda", "CX-30", "2020-2026"), row("Mazda", "Mazda6", "2014-2021"),
    row("Mercedes-Benz", "E-Class", "2017-2023"), row("Land Rover", "Defender", "2020-2026")
  ];
  assert.deepEqual(search(cars, "f150"), ["F-150"]);
  assert.deepEqual(search(cars, "f-150"), ["F-150"]);
  assert.deepEqual(search(cars, "cr-v"), ["CR-V"]);
  assert.deepEqual(search(cars, "crv"), ["CR-V"]);
  assert.deepEqual(search(cars, "mazda 3"), ["3"]);
  assert.deepEqual(search(cars, "mazda 6"), ["Mazda6"]);
  assert.deepEqual(search(cars, "cx-3"), ["CX-3", "CX-30"]);
  assert.deepEqual(search(cars, "benz e-class"), ["E-Class"]);
  assert.deepEqual(search(cars, "land rover"), ["Defender"]);
  assert.deepEqual(search(cars, "landrover"), ["Defender"]);
});

test("size, type, shape and rule id remain searchable", () => {
  const cars = [
    row("Toyota", "Camry", "2018-2024", { SIZE: "3L", SHAPE: "STANDARD_SEDAN", "规则ID": "Rb55fc98664" }),
    row("Toyota", "RAV4", "2019-2024", { SIZE: "YM", TYPE: "SUV", "结构": "SUV", SHAPE: "BOXY_SUV" })
  ];
  assert.deepEqual(search(cars, "3l"), ["Camry"]);
  assert.deepEqual(search(cars, "toyota suv"), ["RAV4"]);
  assert.deepEqual(search(cars, "boxy"), ["RAV4"]);
  assert.deepEqual(search(cars, "rb55f"), ["Camry"]);
  assert.deepEqual(search(cars, "r"), ["RAV4"], "短词不匹配规则ID（R 开头的规则ID 遍布所有记录）");
  const labels = { BOXY_SUV: { label: "方正 SUV" } };
  const tokens = D.searchQueryTokens("方正");
  assert.deepEqual(cars.map((record) => ({ ...record, searchIndex: undefined }))
    .filter((record) => tokens.every((token) => D.recordMatchesSearchToken(record, token, labels))).map((record) => record.model), ["RAV4"]);
});

const SHARD = {
  name: "US", make: "Acura", kind: "nonpick",
  columns: ["MODEL", "YEAR", "SIZE"],
  records: [
    { make: "Acura", model: "ADX", year: "2024", years: [2024], kind: "nonpick", values: { "DIMENSION-ID": "Acura ADX SUV 2024 US", MAKE: "Acura", MODEL: "ADX", YEAR: "2024", "结构": "SUV", "L-MM": "4690" } },
    { make: "Acura", model: "ADX", year: "2025-2026", years: [2025, 2026], kind: "nonpick", values: { "DIMENSION-ID": "Acura ADX SUV 2025-2026 US", MAKE: "Acura", MODEL: "ADX", "版本": "", YEAR: "2025-2026", "结构": "SUV", CAB: "", BED: "", "L-MM": "4719", "W-MM": "1842", "H-MM": "1621", SHAPE: "BOXY_SUV", "自动长度余量": "131", "规则ID": "Rb55fc98664", "匹配尺码": "YL" } }
  ],
  compressed_columns: ["CODE", "MODEL", "YEAR", "SIZE"],
  compressed: [{ values: { CODE: "25112526", MAKE: "Acura", MODEL: "ADX", YEAR: "2025-2026", TYPE: "SUV", CAB: "", BED: "", SIZE: "YL" }, refs: [[1, "2025"]] }]
};

test("one shard expands into the full view (A0 rows) and the compressed view (records + sources rebuilt from refs)", () => {
  const views = D.expandMatchShard(SHARD);
  assert.equal(views.full.records, SHARD.records, "全量表视图直接用分片的 A0 行，不复制");
  assert.deepEqual(views.full.columns, ["MODEL", "YEAR", "SIZE"]);
  assert.deepEqual(views.compressed.columns, ["CODE", "MODEL", "YEAR", "SIZE"]);
  const [record] = views.compressed.records;
  assert.deepEqual([record.make, record.model, record.year, record.years, record.type, record.size, record.kind],
    ["Acura", "ADX", "2025-2026", [2025, 2026], "SUV", "YL", "nonpick"]);
  assert.deepEqual(record.sources, [{
    "DIMENSION-ID": "Acura ADX SUV 2025-2026 US", MODEL: "ADX", "版本": "", YEAR: "2025", TYPE: "SUV", CAB: "", BED: "",
    "L-MM": "4719", "W-MM": "1842", "H-MM": "1621", SHAPE: "BOXY_SUV", "长度余量": "131", "规则ID": "Rb55fc98664", "匹配尺码": "YL"
  }]);
  assert.equal(D.expandMatchShard({ ...SHARD, kind: "pick" }).compressed.records[0].sources[0].TYPE, "Pickup");
});

test("legacy payloads without compressed records have only the full view; broken refs fail loudly", () => {
  assert.equal(D.expandMatchShard({ records: [] }).compressed, null);
  assert.throws(() => D.expandMatchShard({ ...SHARD, compressed: [{ values: {}, refs: [[5, "2025"]] }] }), /missing row 5/);
});

test("spanYears matches the builder's parse_years", () => {
  assert.deepEqual(D.spanYears("2019-2021"), [2019, 2020, 2021]);
  assert.deepEqual(D.spanYears("1987"), [1987]);
  assert.deepEqual(D.spanYears("2010/2012"), [2010, 2011, 2012]);
  assert.deepEqual(D.spanYears(""), []);
});

test("source years stay within their model branch and real intervals", () => {
  const record=row("Audi","A3/S3/RS3","2017-2026");
  const a={YEAR:"2017-2020",MODEL:"A3/S3/RS3","L-MM":"4478"},b={YEAR:"2022-2026",MODEL:"A3/S3/RS3","L-MM":"4542"};
  record.sources=[a,b];
  const match=q=>D.matchingSources(record,q,D.recordMatchesSearchToken);
  assert.equal(match("Audi").expand,false);
  assert.deepEqual([...match("Audi S3").hits.keys()],[a,b]);
  assert.deepEqual([...match("Audi RS 3 2020, Audi Q5 2022").hits],[[a,[2020]]]);
  assert.deepEqual([...match("S3 2019-2022").hits],[[a,[2019,2020]],[b,[2022]]]);
  assert.equal(match("Audi S3 2021").hits.size,0);
  assert.equal(match("Audi S3 2021").expand,true);
  assert.deepEqual([...match('车型="S3" 年款="2020"').hits],[[a,[2020]]]);
});

test("field completions round trip and keep source criteria together",()=>{
  const rec=row("Audi","A3/S3","2015-2019",{CODE:"00065019", "规则ID":"R01", "销量合计":0});
  rec.sources=[{YEAR:"2015-2016","L-MM":"4444","代际":"A 1",tableVersion:"前期"},
    {YEAR:"2018-2019","L-MM":"4555","代际":"B 2"}];
  const records=[rec];
  const search=(r,q)=>D.runGlobalSearch(r,q,D.recordMatchesSearchToken);
  const suggest=q=>D.searchSuggestions(q,records,search);
  for(const k of ["品牌","车型","年款","车身","SIZE","代号","规则ID","销量合计","车长","代际","展示版本"]){
    const options=suggest("Audi S3 "+k+"=");
    assert.ok(options.length,k);
    for(const o of options)assert.deepEqual(search(records,o.query).records,records,o.query);
  }
  assert.ok(suggest("Audi S3 ").some(o=>o.query==="Audi S3 YEAR="));
  assert.ok(suggest("Audi S3 车长=444").some(o=>o.query==='Audi S3 L-MM="4444"'));
  assert.equal(search(records,"S3 年款=2018 车长=4444").records.length,0);
  assert.equal(suggest("Audi S3 YEAR=2017").length,0);
});
