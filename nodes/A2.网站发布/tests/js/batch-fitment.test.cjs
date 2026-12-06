const assert = require("node:assert/strict");
const test = require("node:test");
const {createHash} = require("node:crypto");
const D = require("../../src/site_overrides/assets/app/batch-fitment-data.js");
const config = require("../../data/batch-fitment.json");

test("shipment model columns infer makes, normalize aliases and preserve conflicts", () => {
  const names = require("../../data/vehicle-name-aliases.json");
  const cfg = {...config, vehicleNames:{...names, vehicles:[
    {make:"Toyota",model:"Camry"}, {make:"Honda",model:"CR-V"},
    {make:"Ford",model:"Shared"}, {make:"Toyota",model:"Shared"}
  ]}};
  for (const model of ["Toyota Camry", "ToyotaCamry", "TOYOTA-CAMRY", "丰田凯美瑞", "佳美", "Camry"]) {
    const raw = {车型:model,结构:"Sedan",年份:"2021",尺码:"3XL"};
    const normalized = D.normalizeVehicle(raw,cfg);
    assert.equal(normalized.issue, "");
    assert.equal(normalized.input.车厂, "Toyota");
    assert.equal(normalized.input.车型, "Camry");
    assert.equal(raw.车型, model);
    const rec = record("camry",{make:"Toyota",model:"Camry",kind:"nonpick",cab:"",bed:""},{结构:"Sedan"});
    assert.equal(D.resolve(raw,[rec],cfg).members[0].id,"camry");
  }
  assert.equal(D.normalizeVehicle({车厂:"本田",车型:"CRV"},cfg).input.车型,"CR-V");
  assert.match(D.normalizeVehicle({车型:"Shared"},cfg).issue,/AMBIGUOUS_NAME/);
  assert.match(D.normalizeVehicle({车厂:"Ford",车型:"ToyotaCamry"},cfg).issue,/CONFLICT/);
  assert.equal(D.normalizeVehicle({车型:"Camry_typo"},cfg).input.车厂,"");
  assert.equal(D.normalizeVehicle({车型:"Raptor"},cfg).input.车厂,"");
});

test("CSV and quoted Excel TSV preserve cells, BOM, and source line numbers", () => {
  assert.deepEqual(D.parse('\uFEFF车厂,车型\r\nFord,"A,B\r\nC"\r\n\r\nBMW,7', 2), {
    headers:["车厂","车型"],records:[{line:2,fields:["Ford","A,B\r\nC"]},{line:5,fields:["BMW","7"]}]
  });
  assert.deepEqual(D.parse('车厂\t车型\nFord\t"A\tB"', 1).records[0].fields, ["Ford","A\tB"]);
  assert.throws(() => D.parse('A,B\nFord,"bad', 1), /未闭合/);
  assert.equal(D.parse("A\n" + "B\n".repeat(5000), 5000).records.length, 5000);
  assert.throws(() => D.parse("A\n" + "B\n".repeat(5001), 5000), /超过/);
});

function record(id, overrides = {}, fields = {}) {
  return {make:"Ford",model:"F-150",kind:"pick",cab:"SuperCrew",bed:"5.5",year:"2021-2024",years:[2021,2022,2023,2024],
    ...overrides,values:{"DIMENSION-ID":id,SOURCE:"US",结构:"Pickup",分类:"皮卡","L-MM":"5400","插片指数":"100",...fields}};
}

test("strict matches preserve discontinuous years, variant and BED; omitted disambiguators demand review", () => {
  const standard = record("standard");
  const raptor = record("raptor",{}, {版本:"Raptor"});
  const longer = record("longer",{bed:"6.5"});
  const input = {车厂:"福特",车型:"F-150",结构:"Pickup;CAB:SuperCrew;BED:SB(5.5')",年份:"2021;2023-2024"};
  assert.equal(D.makeFor("福特",config), "Ford");
  assert.deepEqual(D.resolve(input,[standard,raptor,longer],config).members.map(item => [item.id,item.years]), [["standard",[2021,2023,2024]]]);
  assert.equal(D.resolve({...input,结构:input.结构 + ";版本:Raptor"},[standard,raptor,longer],config).members[0].id,"raptor");
  assert.match(D.resolve({...input,结构:"Pickup"},[standard,longer],config).issue,/AMBIGUOUS_CONFIG/);
  assert.match(D.resolve({...input,年份:"2021-2025"},[standard],config).missing[0],/2025/);
  assert.match(D.resolve({...input,车型:"F-15"},[standard],config).issue,/UNKNOWN_MODEL/);
  const modelB = record("b",{model:"F-250"});
  assert.equal(D.resolve({...input,车型:"F-150/F-250"},[standard,modelB],config).members.length,2);
  assert.match(D.resolve({...input,车型:"F-150/F-250",结构:"Pickup 或 Sedan"},[standard,modelB],config).issue,/AMBIGUOUS/);
});

test("Roadmaster model rows preserve gaps in slash-separated years", () => {
  const cfg = {...config, vehicleNames:{makes:{Buick:[]}, models:[], vehicles:[{make:"Buick",model:"Roadmaster"}]}};
  const years = Array.from({length:47}, (_,i) => 1950+i);
  const car = record("roadmaster",{make:"Buick",model:"Roadmaster",years});
  for (const [suffix, expected] of [
    ["1950-1953/1955-1957/1992-1996",[1950,1951,1952,1953,1955,1956,1957,1992,1993,1994,1995,1996]],
    ["1954/1958",[1954,1958]], ["1950-53/1955-57",[1950,1951,1952,1953,1955,1956,1957]]
  ]) {
    const input = {车型:"Buick Roadmaster " + suffix};
    assert.deepEqual(D.resolve(input,[car],cfg).members[0].years, expected);
    assert.deepEqual(D.resolve({车型:"Buick Roadmaster",年份:suffix},[car],cfg).members[0].years, expected);
  }
  assert.match(D.resolve({车型:"Buick Roadmaster 1954/1958",年份:"1958"},[car],cfg).issue,/YEAR_CONFLICT/);
});

test("body and door qualifiers remain separate and exact", () => {
  const a = record("a",{kind:"nonpick",cab:"",bed:""},{结构:"Sedan 2dr",门数:"2"});
  const b = record("b",{kind:"nonpick",cab:"",bed:""},{结构:"Sedan 4dr",门数:"4"});
  assert.equal(D.resolve({车厂:"Ford",车型:"F-150",结构:"4门",年份:"2022"},[a,b],config).members[0].id,"b");
});

test("length zones and rules are independent; requested size is recomputed", () => {
  assert.deepEqual([-51,-50,-1,0,200,201,400,401].map(mm => D.zone(mm,config)),[
    "超限","灰度","灰度","最佳","最佳","警戒","警戒","大余量"
  ]);
  const member = {id:"one",years:[2021],record:record("one",{},{"规则ID":"original","自动尺码":"A"})};
  const region = {length_tolerance:550, rows:[
    {尺码:"A",分类:"皮卡",长上限:"5500",插片指数上限:"999",规则ID:"original"},
    {尺码:"B",分类:"皮卡",长上限:"5901",插片指数上限:"999",规则ID:"other"},
    {尺码:"C",分类:"皮卡",长上限:"5500",插片指数上限:"90",规则ID:"insert"},
    {尺码:"D",分类:"两厢车",长上限:"5500",插片指数上限:"999",规则ID:"category"}
  ]};
  const calc = (size, shelf = null, mode = "existing") => D.evaluate(member,size,region,shelf,config,"US",mode);
  assert.deepEqual([calc("B").ruleId,calc("B").delta,calc("B").status],["other",501,"通过"]);
  assert.equal(calc("C").zone,"最佳");
  assert.equal(calc("C").status,"不通过");
  assert.equal(calc("D").status,"不通过");
  assert.equal(calc(undefined,null,"auto").delta,100);
  const shelf = [{发货尺码:"P",匹配尺码:"A"},{发货尺码:"P",匹配尺码:"B"}];
  assert.equal(calc("P",shelf).status,"依据不足");
  assert.equal(D.evaluate({id:"x",record:record("x")},undefined,region,null,config,"US","auto").status,"未匹配");
});

test("specified sizes respect shape exclusions including mapped shipments", () => {
  const region = {shape_exclusions:{shapes:["古董车","圆润翼子板车"],sizes:["4XL-0"]},length_tolerance:550,
    rows:[{尺码:"4XL-0",分类:"皮卡",长上限:"5500",插片指数上限:"999",规则ID:"four"}]};
  const evaluate = (shape, size, shelf) => D.evaluate({record:record("one",{},{SHAPE:shape})},size,region,shelf,config,"US","existing");
  for (const shape of region.shape_exclusions.shapes) {
    assert.match(evaluate(shape,"4XL-0").reasons[0],/排除 4 系列/);
    assert.match(evaluate(shape,"3XXL-550",[{匹配尺码:"3XXL-550",发货尺码:"4XL-0"}]).reasons[0],/排除 4 系列/);
  }
  assert.equal(evaluate("大型经典车","4XL-0").status,"通过");
});

test("identity and evaluation pair counts use distinct deduplication and year intervals do not inflate them", () => {
  const base = {id:"one", record:record("one"), years:[2021,2022], status:"不通过", delta:-20, zone:"灰度", size:"A"};
  const summary = D.summarize([{evaluated:[base,{...base,years:[2023]}]},
    {evaluated:[{...base,size:"B",delta:120,zone:"最佳",status:"通过"}]}],config);
  assert.deepEqual([summary.count,summary.pairs.length,summary.gray,summary.grayRows,summary.multi,summary.percent],[1,2,1,1,1,"100.0%"]);
  assert.equal(D.summarize([],config).percent,"—");
});

test("HTTP fallback hashes the same bytes as SHA-256", () => {
  for (const text of ["","中文","x".repeat(64),"x".repeat(154)]) {
    const bytes = Buffer.from(text);
    assert.equal(D.sha256(bytes),createHash("sha256").update(bytes).digest("hex"));
  }
});
