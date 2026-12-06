import json,re,collections,csv,gzip,sys
def norm(s): return re.sub(r'[^a-z0-9]','',s.lower())
WT='/workspace/acd_wt/usfull'
lib=json.load(open(f'{WT}/json/dimension-library/尺寸库_US.json'));C={k:i for i,k in enumerate(lib['columns'])}
sales=json.load(open('sales_2025.json'))['sales']
cand=json.load(open(f'{WT}/json/model-year-coverage/回补候选.json'));I={k:n for n,k in enumerate(cand['columns'])}
tms=[x for x in cand['rows'] if x[I['REGION']]=='US']
def yr(s):
    m=re.findall(r'\d{4}',s or '');return (int(m[0]),int(m[-1])) if m else (0,0)
# ---- library units
units=[]
for r in lib['rows']:
    a,b=yr(r[C['YEAR']])
    units.append(dict(id=r[C['DIMENSION-ID']],make=r[C['MAKE']],model=r[C['MODEL']],version=r[C['版本']],cab=r[C['CAB']],bed=r[C['BED']],
        body=r[C['结构']],gen=r[C['代际']],years=r[C['YEAR']],ymin=a,ymax=b,src='US库',lib_status=r[C['迭代状态']][:40]))
libset={u['id'] for u in units}
# ---- trimslate rows not mapped to any library id -> group (make, model) unit
tm=collections.defaultdict(list)
for x in tms:
    ids=[s.strip() for s in x[I['01_DIMENSION-ID']].split('|') if s.strip()]
    if not ids: tm[(x[I['MAKE']],x[I['MODEL']])].append(int(x[I['YEAR']]))
trimonly=[]
for (mk,mo),ys in tm.items():
    ys=sorted(set(ys)); trimonly.append(dict(id=f'TS|{mk}|{mo}',make=mk,model=mo,version='',cab='',bed='',body='',gen='',years=f'{ys[0]}-{ys[-1]}' if len(ys)>1 else str(ys[0]),ymin=ys[0],ymax=ys[-1],src='trimslate未入库',lib_status=''))
# trimslate all-year ranges per (make,model) for stub years
ts_years=collections.defaultdict(set)
for x in tms: ts_years[(norm(x[I['MAKE']]),norm(x[I['MODEL']]))].add(int(x[I['YEAR']]))
# ---- sales nameplate matching
MK={'mini':'mini','lucid':'lucidmotors','ineos':'ineosautomotive','karma':'karmaautomotive','vinfast':'vinfast','fiat':'fiat'}
MAKES=['Mercedes-Benz','Land Rover','Alfa Romeo','Aston Martin','Rolls Royce','Mini']
def split(name):
    for m in sorted(MAKES,key=len,reverse=True):
        if name.startswith(m+' '): return m,name[len(m)+1:]
    a,b=name.split(' ',1);return a,b
ALIAS={ # gcbc name -> (make norm, model regex)
 'Ford F-Series':('ford',r'^(F-100|F-150|F-150 Raptor|F-250/F-350 Super Duty|F-350 Super Duty|F-450.*|F-550.*)$'),
 'Ram Pickup':('ram',r'^(1500|1500 Classic|2500/3500)$'),
 'Kia K4 / Forte':('kia',r'^(Forte|K4|Forte.*|K4.*)$'),
 'Lincoln MKX/Nautilus':('lincoln',r'^(MKX|Nautilus)$'),
 'Lincoln Corsair / MKC':('lincoln',r'^(Corsair|MKC)$'),
 'Volkswagen Atlas Sport':('volkswagen',r'^Atlas Cross( Sport)?$'),
 'Mazda Mazda3':('mazda',r'^(3|Mazda3)$'),'Mazda MX-5 Miata':('mazda',r'^(MX-5|Miata)'),
 'Toyota GR86':('toyota',r'^86$'),
 'Cadillac Escalade IQ EV':('cadillac',r'^Escalade IQ'),
 'Dodge Charger BEV':('dodge',r'^Charger Daytona'),
 'Mercedes-Benz EQE SUV':('mercedesbenz',r'^EQE$'),'Mercedes-Benz EQS SUV':('mercedesbenz',r'^EQS$'),
 'Land Rover Discovery / LR4':('landrover',r'^(Discovery|LR4)$'),
 'Volvo 60-Series':('volvo',r'^(S60|V60)$'),'Volvo 90-Series':('volvo',r'^(S90|V90)$'),
 'Audi A6 Sportback e-tron':('audi',r'^A6 Sportback e-tron$'),
 'Audi Q4 e-tron Sportback':('audi',r'^Q4 e-tron Sportback$'),
 'Mitsubishi Outlander PHEV':('mitsubishi',r'^Outlander PHEV$'),
}
libmakes=collections.defaultdict(list)
for u in units+trimonly: libmakes[norm(u['make'])].append(u)
names=sorted(sales,key=lambda n:-sales[n])
assign={}  # id -> nameplate (longest nameplate wins)
def consider(u,name,score):
    cur=assign.get(u['id'])
    if cur is None or score>cur[1]: assign[u['id']]=(name,score)
for name in names:
    if name in ALIAS:
        mk,rx=ALIAS[name]
        for u in libmakes.get(mk,[]):
            if re.search(rx,u['model']): consider(u,name,100)
        continue
    mk,mo=split(name);k=MK.get(norm(mk),norm(mk))
    n=norm(mo)
    for u in libmakes.get(k,[]):
        if norm(u['model']).startswith(n) or norm(u['model'])==n:
            # prefix must end at a boundary: next char not alnum continuation of same token is fine for variants
            consider(u,name,len(n))
# collapse library units: (make, model, body, gen-or-years, cab)
def collapse(us):
    g={}
    for u in us:
        k=(u['make'],u['model'],u['body'],u['gen'] or u['years'],u['cab'])
        if k not in g: g[k]=dict(u,dimension_ids=[u['id']],versions=set([u['version']]) if u['version'] else set(),beds=set([u['bed']]) if u['bed'] else set())
        else:
            x=g[k];x['dimension_ids'].append(u['id']);x['ymin']=min(x['ymin'],u['ymin']);x['ymax']=max(x['ymax'],u['ymax'])
            if u['version']:x['versions'].add(u['version'])
            if u['bed']:x['beds'].add(u['bed'])
    out=[]
    for x in g.values():
        x['years']=f"{x['ymin']}-{x['ymax']}" if x['ymin']!=x['ymax'] else str(x['ymin'])
        x['versions']='|'.join(sorted(x['versions']));x['beds']='|'.join(sorted(x['beds']))
        out.append(x)
    return out
STRIP=re.compile(r'\(.*?\)|\b(2WD|4WD|AWD|FWD|RWD|4x4|FFV|CNG|HEV|PHEV|MHEV|Hybrid|Plug-in|Electric|Dual Motor|Single Motor|Long Range|Standard Range|Std Range|Ext Range|Performance|Pickup|Cab Chassis|Wagon|Van|Auto|Man|Turbo|Diesel|Sport Mode|[0-9.]+L|[0-9]+[- ]?(spd|speed)|[0-9]+ ?inch.*|[0-9]+in.*)\b',re.I)
def family(m):
    f=STRIP.sub(' ',m);f=re.sub(r'\s+',' ',f).strip(' -/,')
    return f or m
libcol=collapse(units)
# nameplates already served by library
served={assign[u['id']][0] for u in units if u['id'] in assign}
fam={}
for u in trimonly:
    a=assign.get(u['id'])
    if a and a[0] in served: continue   # variant of a library-served nameplate
    k=(u['make'],family(u['model']))
    if k not in fam: fam[k]=dict(u,model=k[1],id=f'TS|{k[0]}|{k[1]}',dimension_ids=[],versions='',beds='',variants=[u['model']])
    else:
        x=fam[k];x['ymin']=min(x['ymin'],u['ymin']);x['ymax']=max(x['ymax'],u['ymax']);x['variants'].append(u['model'])
        if a and not x.get('assign'):x['assign']=a
    if a: fam[k]['assign']=a
for x in fam.values():
    x['years']=f"{x['ymin']}-{x['ymax']}" if x['ymin']!=x['ymax'] else str(x['ymin']);x['variants']=len(x['variants'])
for x in libcol:
    if x['id'] in assign:x['assign']=assign[x['id']]
    x['variants']=len(x['dimension_ids'])
for x in fam.values():
    if x.get('assign'): assign[x['id']]=x['assign']
_keys=collections.Counter((u['make'],u['model'],u['body']) for u in libcol)
libcol=[u for u in libcol if not (not u['gen'] and u['ymin']>=2027 and _keys[(u['make'],u['model'],u['body'])]>1)]
allunits=libcol+list(fam.values())
for u in allunits:
    a=assign.get(u['id']);u['nameplate']=a[0] if a else '';u['sales2025']=sales.get(u['nameplate'],'') if a else ''
# ---- stubs for nameplates with sales but no unit
have={u['nameplate'] for u in allunits if u['nameplate']}
stubs=[]
for name in names:
    if name in have or sales[name]<=0: continue
    mk,mo=split(name)
    ys=sorted(ts_years.get((norm(mk),norm(mo)),[])) or []
    ymax=ys[-1] if ys else 2026
    ymin=max(ymax-2,2000) if ys else 2024
    stubs.append(dict(id=f'STUB|{name}',make=mk,model=mo,version='',cab='',bed='',body='',gen='待核',years=f'{ymin}-{ymax}',ymin=ymin,ymax=ymax,src='销量车型库外(桩)',lib_status='',nameplate=name,sales2025=sales[name]))
allunits+=stubs
# ---- batch assignment
CUR=2024
def is_current(u): return u['ymax']>=CUR
npl=collections.defaultdict(list)
for u in allunits:
    if u['nameplate'] and is_current(u): npl[u['nameplate']].append(u)
rank=sorted(npl,key=lambda n:-sales[n])
B1_MAX=int(sys.argv[1]) if len(sys.argv)>1 else 150
B2_MIN=int(sys.argv[2]) if len(sys.argv)>2 else 5000
b={}
cum=0;b1=set();b2=set()
for n in rank:
    k=len(npl[n])
    if cum+k<=B1_MAX and not b2:
        b1.add(n);cum+=k
    elif sales[n]>=B2_MIN: b2.add(n)
for u in allunits:
    n=u['nameplate']
    if n and is_current(u) and n in b1:u['batch']=1
    elif n and is_current(u) and n in b2:u['batch']=2
    else:u['batch']=3
# ordering key
for u in allunits:
    u['sort']=(u['batch'],-(sales.get(u['nameplate'],0) if u['nameplate'] else 0),-(1 if is_current(u) else 0),-u['ymax'],u['make'],u['model'],u['id'])
allunits.sort(key=lambda u:u['sort'])
for n,u in enumerate(allunits,1):
    u['seq']=n
    u['is_current_gen']=is_current(u)
    u['sales_basis']=('GoodCarBadCar 2025 全年(月度求和)' if u['nameplate'] else '无2025分车型销量数据，按最新年款排序')
json.dump(allunits,open('units_raw.json','w'),ensure_ascii=False)
c=collections.Counter(u['batch'] for u in allunits)
print('units',len(allunits),dict(c),'B1 nameplates',len(b1),'B2 nameplates',len(b2))
print('b1 min sales',min(sales[n] for n in b1),'b2 min',min(sales[n] for n in b2) if b2 else None)
print('stubs',len(stubs))
for n in rank[:25]:print(n,sales[n],len(npl[n]))
print([ (n,sales[n],len(npl[n])) for n in rank if n in b1][-5:])

# ---------------- RU reuse
import gzip
MP='/workspace/main_picture_producer'
cat=json.load(gzip.open(f'{MP}/交付/车型工作台/catalog.json.gz'))
plan=json.load(open(f'{MP}/交付/车型工作台/俄罗斯统一透视重制清单.json'))
P={r['原始行ID']:r for r in plan['rows']}
formal=[]
for r in cat['studio_delivery']['rows']:
    p=P[r['row_id']];im=r['images'][0]
    a,b=yr(p['适用年份区间'])
    formal.append(dict(row=r['number'],row_id=r['row_id'],make=p['汽车品牌'],model=p['车型'],body=p['车身'],years=p['适用年份区间'],ymin=a,ymax=b,
        sha=im['sha'],object_key=im['object_key'],receipt_key=r['receipt_key'],configuration=r['configuration']))
def bcls(s):
    s=(s or '').lower()
    out=set()
    for k,v in [('suv','suv'),('crossover','suv'),('sedan','sedan'),('hatch','hatch'),('liftback','hatch'),('wagon','wagon'),('mpv','mpv'),('minivan','mpv'),('van','van'),('pickup','pickup'),('coupe','coupe'),('convertible','conv'),('fastback','hatch')]:
        if k in s: out.add(v)
    return out
fidx=collections.defaultdict(list)
for f in formal: fidx[norm(f['make'])].append(f)
def mkey(m): return norm(m)
nreuse=collections.Counter()
for u in allunits:
    u['ru_reuse']='';u['ru_row']='';u['ru_sha']='';u['ru_object_key']='';u['ru_config']=''
    mk=norm(u['make']);cands=fidx.get(mk,[])
    if u['id'].startswith(('STUB','TS|')) and not cands: continue
    ub=bcls(u['body']) 
    best=None
    for f in cands:
        a,b2=norm(f['model']),norm(u['model'])
        if not (a==b2 or (len(a)>2 and (b2.startswith(a) or a.startswith(b2)) and abs(len(a)-len(b2))<=4)): continue
        fb=bcls(f['body'])
        if ub and fb and not (ub&fb): continue
        lo=max(f['ymin'],u['ymin']);hi=min(f['ymax'],u['ymax'])
        if hi<lo: continue
        ov=(hi-lo+1)/max(1,u['ymax']-u['ymin']+1)
        core=re.sub(r'\s\d{4}(-\d{4})?\sRU$','',f['configuration']);core=core[len(f['make']):].strip() if core.lower().startswith(f['make'].lower()) else core
        core=re.sub(r'\b(SUV|Sedan|Hatchback|Wagon|MPV|Liftback|Van|Fastback|Coupe|Crossover|Pickup)\b','',core,flags=re.I)
        exact=(norm(core)==b2) and bool(ub and fb) and 'pickup' not in ub
        lvl='strict' if exact and ov>=0.6 and abs(u['ymin']-f['ymin'])<=1 else 'candidate'
        sc=(lvl=='strict',ov)
        if best is None or sc>best[0]: best=(sc,lvl,f)
    if best:
        _,lvl,f=best;u['ru_reuse']=lvl;u['ru_row']=f['row'];u['ru_sha']=f['sha'];u['ru_object_key']=f['object_key'];u['ru_config']=f['configuration']
        nreuse[(u['batch'],lvl)]+=1
print('reuse',sorted(nreuse.items()))
json.dump(allunits,open('units_final.json','w'),ensure_ascii=False)
for u in allunits:
    if u['ru_reuse']=='strict' and u['batch']<3: print(u['batch'],u['id'],'<-',u['ru_config'])
