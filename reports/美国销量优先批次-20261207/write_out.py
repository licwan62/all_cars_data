import json,csv,collections,os,hashlib
U=json.load(open('units_final.json'));S=json.load(open('sales_2025.json'))['sales']
out='/workspace/acd_wt/usfull/reports/美国销量优先批次-20261207'
os.makedirs(out,exist_ok=True)
SRC='https://www.goodcarbadcar.net/2025-u-s-auto-sales-figures-by-model-all-vehicle-ranked-2/'
rows=[]
for u in U:
    rows.append(dict(seq=u['seq'],batch=u['batch'],unit_id=u['id'],make=u['make'],model=u['model'],body=u['body'],gen=u['gen'],cab=u['cab'],years=u['years'],
        is_current_gen=u['is_current_gen'],nameplate=u['nameplate'],sales_2025=u['sales2025'],source_kind=u['src'],dimension_ids='|'.join(u.get('dimension_ids',[])),
        trimslate_variants=u.get('variants',''),ru_reuse=u['ru_reuse'],ru_row=u['ru_row'],ru_sha256=u['ru_sha'],ru_object_key=u['ru_object_key'],
        sales_basis=u['sales_basis'],status='待核对尺寸(交Codex)' ))
json.dump({'schema':'us-priority-batches/v1','generated':'2026-12-07','base_commit':'79a4e61d','sales_source':SRC,'sales_basis':'GoodCarBadCar 2025 全年美国分车型销量(月度求和)','rule':'批1=按销量降序累计现产代做图单元<=150；批2=2025销量>=5000的其余车型现产代；批3=其余(旧代、无销量数据)','units':rows},open(f'{out}/us_priority_batches.json','w'),ensure_ascii=False,indent=1)
with open(f'{out}/us_priority_batches.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
with open(f'{out}/us_sales_2025_by_nameplate.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f);w.writerow(['nameplate','sales_2025','source']);[w.writerow([k,v,SRC]) for k,v in sorted(S.items(),key=lambda x:-x[1])]
c=collections.Counter(r['batch'] for r in rows);ru=collections.Counter((r['batch'],r['ru_reuse']) for r in rows)
print(c,ru)
