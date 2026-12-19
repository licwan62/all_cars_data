const test=require("node:test");
const assert=require("node:assert/strict");
const D=require("../../src/site_overrides/assets/app/batch-fitment-data.js");
const rows=["","2023","2032","2032"].map((width,i)=>({
  size:"PK-S",make:"Ford",construct:"Hatchback",years:[2008,2011],values:{"W-MM":width,"DIMENSION-ID":"dcba"[i]}
}));
test("natural language, missing widths and deterministic ties",()=>{
  const p=D.localPlan("最宽的十个 pk-s 记录",{makes:{}});
  const r=D.runPlan(rows,p);
  assert.equal(r.missing,1);
  assert.deepEqual(r.rows.map(x=>x.values["DIMENSION-ID"]),["a","b","c"]);
  assert.equal(D.runPlan(rows,D.localPlan("福特两厢车",{makes:{Ford:["福特"]}})).count,4);
});
test("year comparisons must match the same year, quoted numbers are accepted",()=>{
  const p={filters:[["year",">","2009"],["year","<",2011]],order:"",direction:"desc",limit:0};
  assert.equal(D.runPlan(rows,p).count,0);
  assert.equal(D.runPlan(rows,{...p,filters:p.filters.slice(0,1)}).count,4);
});
test("reject unknown keys and unsafe operators",()=>{
  const p={filters:[],order:"width",direction:"desc",limit:10};
  for(const bad of [{order:"constructor"},{limit:9000},{sql:"SELECT"},{filters:[["model","eval","x"]]}])
    assert.throws(()=>D.runPlan(rows,{...p,...bad}));
});
