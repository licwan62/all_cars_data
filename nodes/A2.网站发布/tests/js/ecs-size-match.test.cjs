const {test} = require("node:test");
const assert = require("node:assert/strict");
const data = require("../../src/ecs_size_match/viewer-data.js");
const vm = require("node:vm");
const fs = require("node:fs");
const window = {};
vm.runInNewContext(fs.readFileSync(require.resolve("../../src/ecs_size_match/match-scatter.js"),"utf8"),{window});
const match = data.recordMatchesSearchToken;
const search = (records,q)=>data.runGlobalSearch(records,q,match).records;
const sample = (year,type,version="",width=180)=>({
  record:{make:"Audi",model:"A4",type,values:{"版本":version}},
  intervals:[{startYear:year,endYear:year}],dims:[456,width,142]
});
test("annual curves retain body, version, and simultaneous distinct dimensions",()=>{
  const rows=[sample(2020,"Sedan"),sample(2021,"Sedan"),sample(2021,"Wagon"),
    sample(2021,"Sedan","L",188),sample(2021,"Sedan","",183),sample(2020,"Sedan")];
  const {points,groups}=window.MatchScatter.annualSeries([rows],r=>r,"W");
  assert.equal(groups.size,4);
  assert.deepEqual(Array.from(points,p=>p.py),[180,180,180,188,183]);
  assert.equal(points[0].group,points[1].group);
  assert.notEqual(points[1].group,points[4].group);
});
test("numeric bounds intersect, ignore missing metrics and preserve decimals and zero",()=>{
  const rows=["100.001","100.000",0,"",null,"1,234",101].map((v,i)=>({values:{SIZE:i===6?"XL":"YL","市场潜力":v}}));
  assert.deepEqual(search(rows,'size="YL" 市场潜力>100'),[rows[0],rows[5]]);
  assert.deepEqual(search(rows,'尺码=“YL” 市场潜力 ≥ 100 市场潜力 < 101'),rows.slice(0,2));
  assert.deepEqual(search(rows,'市场潜力<=0'),[rows[2]]);
  assert.deepEqual(search(rows,'市场潜力=100'),[rows[1]]);
  assert.deepEqual(search(rows,'市场潜力>abc'),[]);
  assert.deepEqual(search(rows,'SIZE=YL SIZE=XL 市场潜力>=101'),rows.slice(5));
});
test("each compressed record expands only for a proper subset of matching sources",()=>{
  const record={make:"Audi",model:"A4",type:"Sedan",year:"2019-2021",values:{TYPE:"Sedan",SIZE:"YL","市场潜力":"132","版本":"Premium"},
    sources:[{YEAR:"2019",MODEL:"A4",TYPE:"Sedan","版本":""},{YEAR:"2020-2021",MODEL:"A4",TYPE:"Sedan","版本":"Premium"}]};
  const hits=q=>data.matchingSources(record,q,match);
  for(const q of ["audi a4","audi a4 sedan","TYPE=Sedan",'size="YL" 市场潜力>100',"audi a4 2019, audi a4 2020","audi a4, audi a4 2020","年款>=2019"]){
    assert.equal(hits(q).expand,false,q);
  }
  for(const q of ["audi a4 2021","audi a4 premium","版本=Premium","年份>=2020"]){
    assert.equal(hits(q).expand,true,q);
    assert.deepEqual([...hits(q).hits.keys()],[record.sources[1]]);
  }
});
