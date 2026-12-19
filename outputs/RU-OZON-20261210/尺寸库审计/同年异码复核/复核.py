from collections import Counter
from functools import lru_cache
from itertools import combinations, islice
from pathlib import Path
import argparse
import csv
import hashlib
import subprocess
import sys

parser=argparse.ArgumentParser()
mode=parser.add_mutually_exclusive_group()
mode.add_argument('--previous-a0',type=Path,help='上次交付的 A0 RU 全量表，用于生成本轮差异')
mode.add_argument('--rebuild-ru',action='store_true',help='保存当前 A0 版本作为对照，重算 01 至 A0 并刷新复核表。行压缩随最终尺码图批次运行。')
mode.add_argument('--queue',type=int,metavar='N',help='直接显示上次复核中按代理销量排序的前 N 个缺证对象')
args=parser.parse_args()

if args.queue is not None:
 if args.queue < 1:
  parser.error('--queue 需要正整数')
 queue=Path(__file__).with_name('按缺证车型核查队列.csv')
 if not queue.is_file():
  parser.error('请先运行一次复核以生成待核队列')
 with queue.open(encoding='utf-8-sig',newline='') as file:
  for index,row in enumerate(islice(csv.DictReader(file),args.queue),1):
   span=row['至少一对仅缺本侧的区间'] or row['缺证区间']
   detail=f" · {span}" if span else ""
   print(f"{index}. {row['核查对象尺寸ID']} · {row['关联对最高代理销量']} · "
         f"{row['关联对数']} 对 · {row['核查事项']}{detail}")
 raise SystemExit

from 规格取证 import *
from configuration_years import CONFIGURATION_STARTS, available_auto_codes
from market_names import special, body

if args.rebuild_ru:
 manifest=json.loads((root/'json/size-calculation/manifest.json').read_bytes())
 entry=next(item for item in manifest['deliverables'] if item['file']=='RU/全量/全量表.json')
 args.previous_a0=root/entry['artifact_file']
 if hashlib.sha256(args.previous_a0.read_bytes()).hexdigest()!=entry['sha256']:
  parser.error('上次交付的 A0 RU 文件与清单 SHA256 不匹配')
 subprocess.run([sys.executable,str(root/'scripts/run_nodes.py'),'--nodes',
                 'dimension-library,structure-review,size-calculation'],cwd=root,check=True)

def years(r):
 a,b=map(int,r['YEAR'].split('-'));return range(a,b+1)
def write(n,fields,seq):
 with (out/n).open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.writer(f);w.writerow(fields.split('|'));w.writerows(seq)
now={r['DIMENSION-ID']:r for r in rows(root/'json/size-calculation/RU/全量/全量表.json')}
rules=json.loads((root/'nodes/01.整理尺寸库/data/ru/已核尺寸与年份.json').read_bytes())
rep={r['尺寸ID']:r for r in rules}
assert set(now)==set(cars)
for i in now:
 assert now[i]['尺寸组销量']==cars[i]['尺寸组销量']
 for k,v in rep.get(i,{}).get('修复值',{}).items():assert now[i][k]==v
for i,rule in rep.items():
 expected_by_trim=defaultdict(set)
 for change in rule.get('配置尺寸',[]):
  verified={tuple(change['核实毫米']),*(tuple(mm) for mm in change.get('其他核实毫米',[]))}
  for trim in change['原配置']:
   expected_by_trim[trim].update(verified)
 if expected_by_trim:
  tuples=json.loads(now[i]['多配置原始毫米'])
  for trim,verified in expected_by_trim.items():
   actual={tuple(d[:3]) for d in tuples for _,t in d[3] if t==trim}
   assert actual==verified, (i,trim,actual)
audit_fields=('YEAR','版本','L-MM','W-MM','H-MM','多配置原始毫米')
assert {i for i in cars if any(now[i][k]!=cars[i][k] for k in audit_fields)}==set(rep)
def dims(r):return tuple(int(r[k]) for k in ('L-MM','W-MM','H-MM'))
product={}
for sku,codes in [('2M','2XL 2L'),('2L','2XXL'),('2XXL','5XL 5L 5M'),('3M','3M 3S 3S-0 3M-0'),('3XL','3XL 3L 3XL-0 4M 4S'),('3XXL','3XXL-550 3XXL-520 3XXL-550-0 3XXL-520-0 4L'),('XS','YS-380'),('L','YXL YM YL')]:
 product.update(dict.fromkeys(codes.split(),sku))
def sold(r, year=None):
 return {product.get(c,'范围外') for c in available_auto_codes(r,year)}
ids=set(i for pair in ranked for i in pair)
@lru_cache(None)
def doors(t):
 m=re.search(r'([235])\s*(?:дв|door)',t,re.I);return int(m[1]) if m else 0
door_by=defaultdict(set)
for r in raw:
 d=doors(r['body_type'])
 if d:door_by[mapping[r['match_key']]].add(d)
@lru_cache(None)
def gen(i):
 r=now[i];s=r['代际'];v=re.match(r'^([IVX]+)\b',s);nums='I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI'.split()
 if v and v[1] in nums:g=nums.index(v[1])+1
 elif r['MODEL']=='Astra' and re.match(r'^[FGHJKL]\b',s):g='FGHJKL'.index(s[0])+1
 else:g=None
 m=re.search(r'Рестайлинг(?:\s+(\d+))?',s)
 return g,(int(m[1] or 1) if m else 0)
@lru_cache(None)
def tags(i):
 v=re.sub(r'L\d+(?:\.\d+)? W\d+(?:\.\d+)? H\d+(?:\.\d+)?','',now[i]['版本'])
 return [] if v in ('3-door','5-door') else [norm(x) for x in v.split('/') if norm(x)]
families=defaultdict(list);aliases=defaultdict(set)
for i,r in now.items():
 families[ident(r)].append(i)
 for v in tags(i):aliases[ident(r)+v].add((ident(r),v))
proof=defaultdict(dict)
def add(i,y,kind,url,desc):
 if i in ids and url:proof[i,y].setdefault(kind,(url,desc))
for o in arc:
 if not o['city'] or not o['body']:continue
 nm,tag=special.get(o['name'],(o['name'],''));model=norm(nm);tag=norm(tag)
 if model not in families and len(aliases[model])==1:model,tag=next(iter(aliases[model]))
 y=o['year'];b=body(o['body']);d=doors(o['body'])
 if not b:continue
 cand=[]
 for i in families.get(model,[]):
  r=now[i];a,z=gen(i)
  if y not in years(r) or b!=r['结构'] or (door_by[i] and d not in door_by[i]):continue
  if tag and tag not in tags(i):continue
  if not tag and a is not None and (o['gen'] not in (None,a) or o['rest'] not in (None,z)):continue
  cand.append(i)
 if not tag:
  exact=[i for i in cand if any(re.search(r'(?<!\w)'+re.escape(v)+r'(?!\w)',o['trim'].casefold()) for v in tags(i))]
  if exact:cand=exact
  elif len(cand)==1 and tags(cand[0]):continue
 if len(cand)==1:
  add(cand[0],y,'俄区实车',o['url'],' | '.join(str(o[x] or '') for x in ('name','body','trim','city','date')))
# Axio has its own generation numbering and is the sedan in Toyota's Axio/Fielder pair.
for o in arc:
 if o['name']!='Toyota Corolla Axio' or not o['city'] or o['body'] not in ('','седан'):continue
 candidates=[i for i in ids if now[i]['MODEL']=='Corolla' and tags(i)==['axio'] and
             o['year'] in years(now[i]) and gen(i)[0]=={1:10,2:11}.get(o['gen']) and
             o['rest'] in (None,gen(i)[1])]
 if len(candidates)==1:
  add(candidates[0],o['year'],'俄区进口实车（Axio）',o['url'],f"{o['name']} | {o['trim']} | {o['city']} | {o['date']} | https://global.toyota/en/detail/150876")
catalog=json.loads((out/'俄区分代目录.json').read_bytes())
specs=json.loads((out/'独立规格.json').read_bytes())
specgroups=defaultdict(lambda:defaultdict(set))
for slug,data in specs.items():
 for country,head,period,trim,d in data:specgroups[slug][country,head,period].add(tuple(d))
def period_years(s):
 yrs=list(map(int,re.findall(r'(?:19|20)\d\d',s)))
 return range(yrs[0],(yrs[-1] if len(yrs)>1 or 'н.в' not in s else 2026)+1) if yrs else ()
@lru_cache(None)
def parsed(text):
 s=text.lower();g=re.search(r'(\d+) поколени',s)
 rest=re.search(r'(\d+)[- ]й рестайлинг|рестайлинг\s+(\d+)',s)
 stage=int(rest[1] or rest[2]) if rest else int('рестайлинг' in s)
 return next((v for k,v in W.items() if k in s),''),doors(s),int(g[1]) if g else None,stage
def compatible(i,text):
 b,d,g,z=parsed(text);a,stage=gen(i)
 s=now[i]['代际']
 series=re.match(r'^(\d+) Series',s)
 if series:
  if not re.search(r'\bJ'+series[1]+r'\b',text,re.I) or stage!=z:return False
 elif not a:return False
 return b==now[i]['结构'] and (not door_by[i] or d in door_by[i]) and (not a or (a,stage)==(g,z)) and (not tags(i) or any(v in norm(text) for v in tags(i)))
checks=defaultdict(set);discrepancies=[]
for i in ids:
 r=now[i];s=proposed(i);ds={dims(r)} if not r['多配置原始毫米'] else {tuple(v[:3]) for v in json.loads(r['多配置原始毫米'])}
 for (country,title,period),values in specgroups[s].items():
  compatible_stage=compatible(i,title)
  if compatible_stage and country=='Россия' and not ds&values and set(period_years(period))&set(years(r)):
   discrepancies.append([i,r['尺寸组销量'],r['代际'],r['版本'],str(sorted(ds)),str(sorted(values)),title,period,'https://www.drom.ru/catalog/'+s+'/specs/dimensions/'])
  if not ds&values:continue
  # Drom numbers the Lancer IX 2003 and 2005 facelifts differently.
  # For these two CS sedans additionally require exact observed three-axis tuple.
  if not compatible_stage and not (r['MAKE']=='Mitsubishi' and r['MODEL']=='Lancer'
      and not tags(i) and gen(i)[0]==9 and parsed(title)[:3:2]==('Sedan',9)
      and r['结构']=='Sedan' and 'CS' in title):continue
  for y in set(period_years(period))&set(years(r)):
   # The E120 table heading spans several markets and the later facelift.
   # Russian 97/110 hp pre-facelift saloons have a trim-specific 01.2002–07.2004 period.
   if i=='Toyota Corolla Sedan 2000-2004 RU' and country=='Россия' and not 2002<=y<=2004:continue
   checks[i,y].add(country)
   if country=='Россия' and key(r)==s and not tags(i) and not re.search(r'рынок|market|США|Кита|Япон',r['代际'],re.I):
    add(i,y,'俄规尺寸目录','https://www.drom.ru/catalog/'+s+'/specs/dimensions/',title+' | '+period+' | '+str(sorted(ds&values)))
by_slug=defaultdict(list)
for i,r in now.items():
 if key(r):by_slug[key(r)].append(i)
for s,items in catalog.items():
 for title,desc,text,url in items:
  p=re.search(r'\d\d\.\d{4} - (?:\d\d\.\d{4}|н\.в\.)',text)
  if not p:continue
  for y in period_years(p[0]):
   matches=[i for i in by_slug[s] if y in years(now[i]) and gen(i)[0] and compatible(i,title+' '+desc+' '+text)]
   if len(matches)==1 and not tags(matches[0]) and not re.search(r'рынок|market|США|Кита|Япон',now[matches[0]]['代际'],re.I):
    add(matches[0],y,'俄规分代目录',url,' | '.join([title,desc,text]))
manual=[
 ('Niva Legend L147.',2021,2026,'lada/niva_legend/g_2021_12781/','三门 212140'),
 ('Niva Legend L166.',2021,2022,'lada/niva_legend/g_2021_12782/','五门 213100'),
 ('2121 (4x4) Фора SUV',1996,2011,'lada/2121_4x4_niva/g_1996_2944/','Фора 1.7 MT 79 hp'),
 ('2121 (4x4) Рысь SUV',2009,2011,'lada/2121_4x4_niva/287084/','Рысь-1 1.7 MT 80 hp | 07.2009 - 12.2011 | 3740×1713×1665'),
 ('2121 (4x4) SUV 1993',1995,2019,'lada/2121_4x4_niva/g_1995_1813/','基础款 21213/21214'),
 ('2110 Консул Sedan',1997,2004,'lada/2110/2000/','21109 Консул 1.5i MT'),
 ('2110 Sedan 1995',1996,2007,'lada/2110/g_1995_1827/','基础款 2110 Sedan')]
for fragment,lo,hi,tail,description in manual:
 i,=[i for i in ids if i.startswith('Lada (ВАЗ) '+fragment)]
 for y in range(lo,hi+1):add(i,y,'俄规专版目录','https://www.drom.ru/catalog/'+tail,description)
for i in ('GAC GS8 SUV 2021-2026 RU','GAC GS8 Traveller SUV 2021-2026 RU'):
 add(i,2025,'俄区厂商同期发售','https://gac.ru/news/gac-obuyavlyaet-cenu-cpecialnoj-versii-krossovera-gs8nbsptraveller',
     '俄区发布 GX Traveller，同时列出现售普通 GS8，公布两个版本的长宽。')
live=out/'实车补查.jsonl'
if live.exists():
 for line in live.read_text(encoding='utf8').splitlines():
  for i,y,url,note in json.loads(line)[1]:
   add(i,y,'补查俄区实车',url,re.sub(r'\.css-[\w-]+\{[^}]+\}', '',note))
add('Toyota Land Cruiser 78 SUV 2023-2026 RU',2025,'补查俄区实车',
    'https://auto.ru/cars/used/sale/toyota/land_cruiser/1160578272-788afa8e/',
    '叶卡捷琳堡 2025 年 4.5 柴油 205 hp 手动，三门 LC78，个人车主，16,800 km。实际配置尺寸待核。')
for i,y,url,note in [
 ('Mercedes-Benz C-Класс Sedan 2018-2023 RU',2021,'https://auto.ru/cars/used/sale/mercedes/c_klasse/1161097391-1cf29f25/',
  '哈巴罗夫斯克 2021 年 W205 标轴四门 C180 1.5 AT，与 V206 长轴不同。'),
 ('Jeep Grand Cherokee SUV 2013-2022 RU',2021,'https://auto.ru/cars/used/sale/jeep/grand_cherokee/1160914896-3b4075d2/',
  '喀山 2021 年 WK2 五门 3.0 AT 238 hp。'),
 ('Jeep Grand Cherokee SUV 2013-2022 RU',2022,'https://auto.ru/cars/used/sale/jeep/grand_cherokee/1127620881-b0642684/',
  '斯摩棱斯克 2022 年 WK2 五门 3.6 AT 290 hp，已清关且有俄区车辆档案。'),
 ('Jeep Grand Cherokee L SUV 2021-2026 RU',2021,'https://auto.ru/cars/used/sale/jeep/grand_cherokee/1160097109-2ad77c06/',
  '莫斯科州有现场 2021 年 WL 长轴 L 3.6 AT 294 hp，亚美尼亚登记。'),
 ('Jeep Grand Cherokee L SUV 2021-2026 RU',2022,'https://auto.ru/cars/used/sale/jeep/grand_cherokee/1160180828-9d4500e4/',
  '圣彼得堡 2022 年 WL 长轴 L 3.6 AT 294 hp，已清关。'),
 ('Opel Astra Sedan 2011-2018 RU',2012,'https://auto.ru/cars/used/sale/opel/astra/1160115188-745afdb4/',
  '2012 年俄区 Astra J 四门三厢，与原厂 2012 年型录车身对应。'),
 ('Suzuki Jimny L156.9 W64.8 H67.7 SUV 2018-2026 RU',2023,'https://auto.ru/cars/used/sale/suzuki/jimny/1160806186-bf640779/',
  '2023 年莫斯科州五门 1.5 AT 105 hp，已清关。'),
 ('Audi A3 L Sedan 2020-2024 RU',2022,'https://www.youtube.com/watch?v=BLjmG1PryYE',
  '俄语进口商 StepAuto 实拍已为客户进口的 2022 年中国 A3 L 1.4 TFSI 150 hp。另据一汽-大众，A3L 于 2021 年正式上市，2020-11 已在青岛下线。https://www.faw-vw.com/development-journey?phase=4 | https://www.guanhai.com.cn/p/30345.html'),
 ('Toyota Corolla Sedan 2000-2004 RU',2002,'https://auto.ru/cars/used/sale/toyota/corolla/1160497274-1b43c0b5/',
  '圣彼得堡 2002 年出厂的北美九代 1.8 AT 130 hp 三厢，VIN 前缀 1NX，俄交警库有车主记录。车型按 2003 年款销售；丰田向 NHTSA 提交的批次有 2001 年 12 月 28 日制造的同型美国车。厂表空载 4530×1700×1480 mm，OZON 3XL。'),
 ('Volkswagen Passat Wagon 2019-2023 RU',2023,'https://auto.ru/cars/used/sale/volkswagen/passat/1160820661-87dd02c6/',
  '莫斯科现地二手 B8 改款旅行版 1.5 150 PS，56000 km，Auto.ru 车史列俄交警数据库。与源侧车身、代际、年份均符合。'),
 ('Volkswagen Caddy Maxi MPV 2020-2026 RU',2025,'https://auto.drom.ru/moscow/volkswagen/caddy/904490255.html',
  '莫斯科 2025 年 1.5 TSI DSG Life Maxi 七座乘用长轴，车主说明 2026 年从德国进口、已登记。与第五代 Maxi 的轴距、车型年份一致。'),
 ('Toyota Town Ace MPV 1996-2007 RU',2000,'https://auto.drom.ru/chita/toyota/town_ace/432915419.html',
  '赤塔 2000 年 1.8 AT 82 PS 后驱，KR4 系列底盘且与 PTS 一致。确认商用 Town Ace 改款实车，标准顶和高顶毫米另核。'),
 ('Toyota Town Ace MPV 1996-2007 RU',2001,'https://auto.drom.ru/chita/toyota/town_ace/335744560.html',
  '赤塔 2001 年 1.8 MT 82 PS 后驱，三代改款实车。确认当年商用 Town Ace，车顶规格另核。'),
 ('Mercedes-Benz Vito MPV 1996-2003 RU',2003,'https://auto.drom.ru/pushkino/mercedes-benz/vito/705160681.html',
  '普希金诺 2003 年 W638 112 CDI 前驱乘用微客。Drom 俄规目录列 4660×1880×1875，源组高 1840 的适用配置另核。'),
 ('Mercedes-Benz Vito L3 MPV 2003-2010 RU',2003,'https://auto.ru/cars/used/sale/mercedes/vito/1127712986-b57b6ed9/',
  '雅尔塔 2003 年 W639 115 CDI L3 后驱自动乘用车，有 PTS、清关和里程记录。原厂 2003 年报确认 W639 同年上市，俄规目录列 L3 车长 5223 mm。'
  ' https://www.drom.ru/catalog/mercedes-benz/vito/specs/dimensions/ | https://group.mercedes-benz.com/documents/investors/berichte/geschaeftsberichte/daimlerchrysler/daimler-ir-annualreport-2003.pdf#page=60'),
 ('Mercedes-Benz Viano MPV 2003-2010 RU',2003,'https://auto.ru/cars/used/sale/mercedes/viano/1160165594-18e2881a/',
  '莫斯科 2003 年 W639 乘用 Viano L1，2.2 柴油自动 150 PS，有 PTS 并已清关。'),
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2001,'https://auto.drom.ru/novosibirsk/mitsubishi/delica/494268499.html',
  '新西伯利亚 2001 年 2.2 柴油 79 PS 手动四驱，车身号为 SK2 系，有俄区 PTS 和车主记录。短 Van 的具体车顶仍待核。'),
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2000,'https://www.drom.ru/reviews/mitsubishi/delica/35847/',
  '圣彼得堡车主档明确写 2000 年、CD、马自达 F8-E 1.8 90 PS 和手动挡，俄区实拍为 SK 短轴普通顶 Van。'
  '日本结构化目录按配置和动力匹配 GC-SK82VM，4285×1630×1850 mm。车主未附 PTS，年份以实车档的车主记录为准。'
  ' https://www.goo-net.com/catalog/MITSUBISHI/DELICA_VAN/400727/'),
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2002,'https://auto.drom.ru/krasnodar/mitsubishi/delica/234962256.html',
  '克拉斯诺达尔 2002 年右舵 1.8 AT 90 PS 后驱 Van，SK8 前缀与 PTS 一致。另有同城已清关 SK8 Van 277000 km 在两个平台的马力、变速器标注不一致，仅佐证该年 Van 在场。'
  ' https://auto.drom.ru/krasnodar/mitsubishi/delica/284666917.html | https://auto.ru/cars/used/sale/mitsubishi/delica/1160117972-96b75e16/'),
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2003,'https://auto.drom.ru/blagoveshchensk/mitsubishi/delica/905906670.html',
  '布拉戈维申斯克 2003 年右舵 1.8 AT 90 PS 后驱 Van，SK8 前缀、车辆特征与 PTS 一致。整备质量及车顶在各配置的适用性另核。'),
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2004,'https://baza.drom.ru/artem/spares/prodam-po-zapchastjam-mmc-delica-sk82vm-103377484.html',
  '阿尔乔姆 2004 年 SK82VM 短轴原厂厢体，本地拆车商实拍。采用年份和底盘标注确认俄区有这款车，登记和个体车顶未核。'),
 ('Mitsubishi Delica MPV 1994-2007 RU',1999,'https://auto.drom.ru/vladivostok/mitsubishi/delica/512809594.html',
  '海参崴 1999 年 PE8 2.8 AT 140 PS 四驱高顶乘用车，平台记年份及车辆特征与 PTS 相符。具体出厂等级仍按完整车架号确认。'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2000,'https://auto.drom.ru/vladivostok/mitsubishi/delica/583807140.html',
  '海参崴 2000 年 PD6 3.0 AT 185 PS 四驱 Chamonix 高顶乘用车，平台记年份及车辆特征与 PTS 相符。对应 4685×1695×2060 mm。'
  ' https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-DELICA_SPACE_GEAR/200006/4006462/'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2001,'https://auto.ru/cars/used/sale/mitsubishi/delica/1133002079-001d574a/',
  '圣彼得堡 2001 年 3.0 AT 185 PS 四驱乘用 Space Gear，有 PTS 和清关记录。登记年份可核，3.0 具体车顶和整备质量仍按独立配置核对。'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2002,'https://auto.drom.ru/petropavlovsk-kamchatskiy/mitsubishi/delica/400738831.html',
  '堪察加彼得罗巴甫洛夫斯克 2002 年 PD6W 3.0 AT 185 PS Chamonix 七座高顶乘用车，车型和车辆特征与 PTS 一致。'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2003,'https://auto.drom.ru/novosibirsk/mitsubishi/delica/914113342.html',
  '新西伯利亚 2003 年 PD6W 3.0 AT 185 PS Chamonix 八座乘用车，车主提供了原始 PTS 信息。'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2004,'https://auto.drom.ru/magadan/mitsubishi/delica/358123797.html',
  '马加丹 2004 年 PD6 3.0 AT 185 PS Chamonix Aero 七座，年份和车辆特征与 PTS 相符。'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2005,'https://auto.drom.ru/elizovo/mitsubishi/delica/110361133.html',
  '叶利佐沃 2005 年 PD6 3.0 AT 185 PS 四驱，年份和车辆特征与 PTS 相符。同年海参崴另有明确记录。'
  ' https://auto.drom.ru/vladivostok/mitsubishi/delica/472626602.html'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2006,'https://auto.drom.ru/vladivostok/mitsubishi/delica/474341073.html',
  '海参崴 2006 年 PD6 3.0 AT 185 PS Active Field 高顶，年份和车辆特征与 PTS 相符。霍尔姆斯克另有同年同动力车。'
  ' https://auto.drom.ru/holmsk/mitsubishi/delica/669194062.html'),
 ('Honda Accord Type-S Sedan 2011-2015 RU',2012,'https://auto.ru/cars/used/sale/honda/accord/1160622429-3802ab3e/',
  '莫斯科 2012 年第八代改款 Type-S，2.4 AT 200 PS 左舵四门，167000 km，有俄区 PTS、登记证和清关记录。'),
 ('Honda Accord Type-S Sedan 2011-2015 RU',2013,'https://car-samara.ru/cars/3978/',
  '萨马拉实车档案为 2013 年第八代改款 2.4 AT Type S，列车辆护照及俄区登记检查。已有 Drom 历史索引另外匹配 2013 年 2.4 AT Type-S，含新罗西斯克记录。'
  ' https://auto.drom.ru/novorossiysk/honda/accord/29430611.html'),
 ('Honda Accord Type-S Sedan 2011-2015 RU',2014,'https://car-spot.ru/cars/2960/',
  '莫斯科经销车档列 2014 年出厂、白色、97636 km、2.4 AT 201 PS 和 PTS 两位车主。档案显示部分 VIN，实拍正侧尾与第八代 CU 改款 Type-S 四门对应。仅证该版本的俄区记录。'),
 ('Honda Accord Type-S Sedan 2011-2015 RU',2015,'https://car-spot.ru/cars/2962/',
  '莫斯科经销车档列 2015 年出厂、灰色、82493 km、2.4 AT 201 PS 和 PTS 一位车主。档案显示部分 VIN，实拍正侧尾与第八代 CU 改款 Type-S 四门对应。仅证该版本的俄区记录。'),
 ('Ford Transit Connect LWB Van 2002-2009 RU',2003,'https://torgigo.ru/transport/lot-828970/',
  '加里宁格勒州竞卖档案列 2003 年制造及完整 VIN。Ford 原厂维修手册以 VIN 第 4、10 位 U 识别长轴封闭货厢，轴距 2912 mm；'
  '俄区同型认证将 WF0UXXTTPU 对应 N1 两座 PU2。拍卖平台登记为乘用，按原厂 VIN 确认出厂车身，当前登记类别和改装情况仍待单据。'
  ' https://workshop-manuals.com/ford/transit.tourneo_connect_2002.5_06.2002/mechanical_repairs/1_general_information/100_service_information/100-01_identification_codes/description_and_operation/identification_codes/ | https://otts-baza.ru/otts/2600/'),
 ('Ford Transit Connect LWB Van 2002-2009 RU',2004,'https://auto.ru/cars/used/sale/ford/transit_connect/1127346065-dbeb8f26/',
  '克拉斯诺达尔 2004 年改款前 1.8 MT 90 PS LWB 封闭式货车，254000 km，已清关并有 PTS。'),
 ('Ford Transit Connect LWB Van 2002-2009 RU',2005,'https://auto.drom.ru/spec/sevastopol/ford/transit-connect/truck/all-metall/728052201.html',
  '塞瓦斯托波尔 2005 年 1.8 MT 90 PS，实拍为长轴高顶封闭式货车，PTS 与车型资料一致。'),
 ('Ford Transit Connect LWB Van 2002-2009 RU',2006,'https://auto.ru/cars/used/sale/ford/transit_connect/1132198875-727db383/',
  '莫斯科 2006 年改款前 1.8 MT 90 PS LWB 封闭式货车，270000 km，已清关并有 PTS。'),
 ('Ford Transit Connect LWB Van 2002-2009 RU',2007,'https://auto.ru/cars/used/sale/ford/transit_connect/1129468667-a5faa8a3/',
  '莫斯科 2007 年改款前 1.8 MT 110 PS LWB 封闭式货车，已清关并有 PTS。'),
 ('Ford Transit Connect LWB Van 2002-2009 RU',2008,'https://auto.ru/cars/used/sale/ford/transit_connect/1160604775-28904017/',
  '莫斯科 2008 年改款前 1.8 MT 90 PS LWB 封闭式货车，保留有清关标记的原始 PTS 副本。'),
 ('Ford Transit Connect SWB Van 2002-2009 RU',2003,'https://auto.drom.ru/spec/detchino/ford/transit-connect/truck/all-metall/327871362.html',
  '杰奇诺 2003 年 1.8 MT 90 PS，实拍为短轴低顶封闭式货车，PTS 与车型资料一致。'),
 ('Ford Transit Connect SWB Van 2002-2009 RU',2004,'https://www.kolesa.ru/article/81-cargo-comtrans-2004-06-29',
  '2004 年莫斯科 Comtrans 现场报道明确记载短轴、长轴 Transit Connect 均有实车展出，并列出当年官方经销渠道销量。'
  '俄区 Ford 经销商技术档案区分 2664 mm 短轴、2912 mm 长轴，短轴普通顶长 4278 mm、空车高 1814 mm。'
  '据此确认该年俄区市场有短轴版本。刻赤公开车档误标 SWB，实拍为高顶长轴；维德诺耶低顶候选的挂牌年份与 PTS 不符。'
  ' https://www.major-ford.ru/about/o_marke_ford/archive/ford_transit_connect_2008/features/ | https://www.zr.ru/content/news/24177-kommercheskije_avto_budut_prodavatsa_otdelno/ | '
  'https://auto.ru/cars/used/sale/ford/transit_connect/1131464034-d3319f71/ | https://auto.drom.ru/spec/vidnoe/ford/transit-connect/truck/all-metall/323401173.html'),
 ('Ford Transit Connect SWB Van 2002-2009 RU',2005,'https://auto.drom.ru/spec/spb/ford/transit-connect/truck/all-metall/864413920.html',
  '圣彼得堡 2005 年改款前短轴低顶 1.8 MT 封闭式货车，实拍、PTS 和登记记录一致。'),
 ('Ford Transit Connect SWB Van 2002-2009 RU',2006,'https://auto.drom.ru/spec/krasnodar/ford/transit-connect/truck/all-metall/347232466.html',
  '克拉斯诺达尔 2006 年改款前 1.8 MT 115 PS，实拍为短轴低顶封闭式货车。'),
 ('Ford Transit Connect SWB Van 2002-2009 RU',2007,'https://www.zr.ru/archive/reis/2012/03/ford-transit-connect',
  '《Рейс》俄区二手车档案列 2007 年 VAN 220 短轴柴油封闭式货车，轴距 2664 mm。'),
 ('Ford Transit Connect SWB Van 2002-2009 RU',2008,'https://auto.ru/cars/used/sale/ford/transit_connect/1160550298-291b69d6/',
  '莫斯科 2008 年改款前 1.8 MT 115 PS SWB 封闭式货车，已清关并有 PTS。'),
 ('Daihatsu Terios SUV 2006-2009 RU',2006,'https://auto.drom.ru/kazan/daihatsu/terios/239647721.html',
  '喀山 2006 年左舵 J200 1.5 AT 105 PS 4WD，俄区 PTS 和登记记录。'),
 ('Daihatsu Terios SUV 2006-2009 RU',2007,'https://auto.drom.ru/novosibirsk/daihatsu/terios/696718150.html',
  '新西伯利亚 2007 年左舵 J200 1.5 AT 105 PS 4WD SE，俄区 PTS 和登记记录。'),
 ('Daihatsu Terios SUV 2006-2009 RU',2008,'https://auto.drom.ru/vladivostok/daihatsu/terios/586742544.html',
  '符拉迪沃斯托克 2008 年左舵 J200 1.5 AT 105 PS 4WD，俄区 PTS 和登记记录。'),
 ('Daihatsu Terios SUV 2006-2009 RU',2009,'https://auto.drom.ru/biysk/daihatsu/terios/478552733.html',
  '比斯克 2009 年左舵改款前 J200 1.5 MT 105 PS 4WD，俄区 PTS 和登记记录。Drom 目录将改款前车身列至 2009 年 1 月。'
  ' https://www.drom.ru/catalog/daihatsu/terios/g_2006_5961/'),
 ('Daihatsu Terios SUV 2009-2018 RU',2009,'https://auto.drom.ru/petropavlovsk-kamchatskiy/daihatsu/terios/849663859.html',
  '堪察加彼得罗巴甫洛夫斯克本地车主的 2009 年 J200 改款 1.5 AT 105 PS 4WD SX，160743 km。'),
 ('Daihatsu Terios SUV 2009-2018 RU',2010,'https://auto.ru/cars/used/sale/daihatsu/terios/1132523315-773d689b/',
  '库尔斯克 2010 年 J200 改款 1.5 MT 105 PS 4WD，俄区 PTS 与里程记录。'),
 ('Daihatsu Terios SUV 2009-2018 RU',2011,'https://auto.drom.ru/tomsk/daihatsu/terios/701824997.html',
  '托木斯克 2011 年 J200 改款 1.5 AT 105 PS 4WD，189000 km，车主提交登记文件。'),
 ('Daihatsu Terios SUV 2009-2018 RU',2012,'https://www.drom.ru/reviews/daihatsu/terios/5kopeek/2012-all/#1917094',
  '新库兹涅茨克车主档案明确 2012 年 1.5 AT 4WD SX，实拍核为改款 J200 五门。'
  '同页哈巴罗夫斯克另一车主的 2012 年 1.5 AT 4WD 实拍及 118000 km 使用记录可互证。'
  ' https://www.drom.ru/reviews/daihatsu/terios/5kopeek/2012-all/#2943267'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2006,'https://auto.drom.ru/ussuriisk/daihatsu/terios_kid/211556478.html',
  '乌苏里斯克 2006 年 J111 系 0.66 AT 64 PS 4WD，俄区 PTS 与里程记录。'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2007,'https://auto.drom.ru/habarovsk/daihatsu/terios_kid/378538872.html',
  '哈巴罗夫斯克 2007 年 0.66 AT 64 PS 4WD，186523 km，档案明示已按全额关税入境。'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2008,'https://auto.drom.ru/novosibirsk/daihatsu/terios_kid/731833958.html',
  '新西伯利亚 2008 年 J111 系 660 L 4WD，俄区 PTS 与里程记录。'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2009,'https://auto.drom.ru/arsenyev/daihatsu/terios_kid/341166451.html',
  '阿尔谢尼耶夫 2009 年 J111 系 660 Custom X 4WD，俄区 PTS 与里程记录。'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2010,'https://auto.drom.ru/petropavlovsk-kamchatskiy/daihatsu/terios_kid/671041428.html',
  '堪察加彼得罗巴甫洛夫斯克 2010 年 J111 系 660 Custom X 4WD，俄区 PTS 与里程记录。'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2011,'https://auto.drom.ru/krasnoyarsk/daihatsu/terios_kid/330970522.html',
  '克拉斯诺亚尔斯克 2011 年 J131 系 0.66 AT 64 PS，俄区 PTS，车主说明已在俄区行驶一年。'),
 ('Daihatsu Terios Kid SUV 1997-2012 RU',2012,'https://auto.drom.ru/kazan/daihatsu/terios_kid/642096278.html',
  '喀山 2012 年 J111 系 660 Custom X 4WD，车主从日本进口，俄区 PTS。'),
 ('Dodge Caravan MPV 1995-2000 RU',2000,'https://auto.ru/cars/used/sale/dodge/caravan/1130899316-c05859c2/',
  '斯摩棱斯克 2000 年第三代短车身 3.0 AT 152 PS，俄区 PTS、已清关。'),
 ('Dodge Caravan Grand MPV 1995-2000 RU',2000,'https://auto.ru/cars/used/sale/dodge/caravan/1160064831-d7d691ba/',
  '莫斯科 2000 年第三代 Grand 长车身 3.0 AT 152 PS，俄区 PTS、已清关。'),
 ('Dodge Caravan Grand MPV 1995-2000 RU',1998,'https://auto.ru/cars/used/sale/dodge/caravan/1160756882-2194c2f2/',
  '莫斯科 1998 年第三代 Grand 长车身 3.3 AT 158 PS，俄区 PTS、已清关。'),
 ('Dodge Caravan Grand MPV 1995-2000 RU',1995,'https://www.drom.ru/reviews/dodge/grand_caravan/5kopeek/1995-all/#544996',
  '圣彼得堡车主档案标 1995 年 3.3 AT 前驱 Grand；两侧全车实拍确认第三代 NS 前脸和长轴后侧窗。1996 是北美款型年，俄区车主档案使用 1995 年。'),
 ('Dodge Caravan Grand MPV 1995-2000 RU',1996,'https://www.nomerogram.ru/regions/77/x500px77/',
  '克拉斯诺戈尔斯克 2020 年旧广告及俄区登记档案明确为 1996 年 Dodge Grand Caravan，照片是第三代 NS。另有 1996 年 3.3 Grand 车主向俄区车辆检验机构咨询 PTS 功率修正。'
  ' 克麦罗沃另有车主逐项描述其 1996 年加拿大版 Grand ES 3.8 AT。'
  ' https://www.avito.ru/moskovskaya_oblast_krasnogorsk/avtomobili/dodge_grand_caravan_1996_1977407909 | https://www.uslugiavto.ru/forum/viewtopic.php?f=3&start=2310&t=320 | https://www.drom.ru/reviews/dodge/caravan/56854/'),
 ('Dodge Caravan Grand MPV 1990-1995 RU',1993,'https://auto.drom.ru/boguchar/dodge/grand_caravan/375776825.html',
  '沃罗涅日州博古恰尔 1993 年第二代 Grand 3.3 AT Ultradrive SE，车主说明已登记在其名下，平台核对 PTS。以车主记录和实拍的加长后侧窗、第二代车头确认身份；公开 VIN 仅显示前三位，不能据此判断轴距。'),
 ('Dodge Caravan MPV 1990-1995 RU',1993,'https://auto.drom.ru/moscow/dodge/caravan/246092636.html',
  '莫斯科 1993 年第二代 3.0 AT，俄区有 11 条登记记录。两侧实拍显示后侧窗比滑门窗短，确认短轴。广告功率与 PTS 不同，车身认定使用实拍，不采用广告功率。'),
 ('Dodge Caravan Grand MPV 1990-1995 RU',1994,'https://www.drom.ru/reviews/dodge/caravan/45900/',
  '新西伯利亚车主记载 1994 年长轴、加拿大版 Grand Caravan 3.3 四挡自动，并详述在新西伯利亚及新库兹涅茨克的行驶。动力以正文所述 V6 和汽油泵为准，页面的柴油字段与正文有冲突。'),
 ('Dodge Caravan MPV 1990-1995 RU',1994,'https://www.drom.ru/reviews/dodge/caravan/generation2/5kopeek/#497868',
  '莫斯科车主记录 1994 年 3.0 自动前驱，前后实拍为第二代，后侧窗较滑门窗窄，尾部为短轴 Caravan。'),
 ('Dodge Caravan MPV 1984-1990 RU',1987,'https://auto.ru/cars/used/sale/dodge/caravan/1132655564-df757487/',
  '北莫尔斯克第一代 1987 年 3.0 AT，俄区 PTS 和清关记录，侧身实拍为短后侧窗，尾门标 Caravan SE。'),
 ('Dodge Caravan MPV 1984-1990 RU',1989,'https://www.drom.ru/reviews/dodge/caravan/42420/',
  '库尔干车主记录其 1989 年第一代 Caravan LE 2.5 Turbo AT 在俄区购买、维修及行驶，实拍侧身为短轴。'),
 ('Dodge Caravan MPV 1984-1990 RU',1990,'https://auto.ru/cars/used/sale/dodge/caravan/1129003939-21703df0/',
  '莫斯科 1990 年车辆有俄区 PTS、清关和交警登记。实拍侧身和尾门确认为第一代短轴 Caravan。卖家写 3.0 141 PS，平台写 2.5 150 PS，动力留待核。'),
 ('Dodge Caravan MPV 2000-2007 RU',2000,'https://auto.ru/cars/used/sale/dodge/caravan/1132627104-b61f369e/',
  '科罗廖夫 2000 年第四代短车身 2.4 三挡自动 152 PS，有俄区车主和里程记录。Chrysler 确认第四代 2001 款在 2000 年夏投产。'
  ' https://www.theautochannel.com/news/2007/09/16/062128.html | https://www.theautochannel.com/news/press/date/20000110/press005638.html'),
 ('Dodge Caravan Grand MPV 2000-2007 RU',2000,'https://auto.ru/cars/used/sale/dodge/caravan/1132765148-02576b0c/',
  '斯塔夫罗波尔 2000 年第四代 Grand 3.3 AT 182 PS，俄区 PTS、已清关。Chrysler 厂规按轴距 2878/3030 mm 区分两版。'
  ' https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/attachments/2007CGVehicleComparison.pdf#page=4'),
 ('Dodge Caravan MPV 2000-2007 RU',2007,'https://auto.drom.ru/moscow/dodge/caravan/636047833.html',
  '莫斯科 2007 年第四代 2.4 AT SE 短车身，核对 PTS 和俄区登记。2007 原厂册为 4808 mm 长，轴距 2878 mm。'
  ' https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/attachments/2007CGVehicleComparison.pdf#page=4'),
 ('Dodge Caravan Grand MPV 2007-2020 RU',2007,'https://auto.drom.ru/obninsk/dodge/grand_caravan/573377682.html',
  '奥布宁斯克 2007 年第五代 Grand 3.3 AT SE 实车，与 Auto.ru 同一里程的登记说明为白俄罗斯。Chrysler 证实 2008 款于 2007 年在北美投产。'
  ' https://www.theautochannel.com/news/2007/09/16/062128.html | https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2008CaravanTownCountrySpecifications.pdf#page=1'),
 ('Toyota Prius PHV ZVW52 Liftback 2015-2023 RU',2016,'https://www.drom.ru/reviews/toyota/prius_prime/1428014/',
  '汉特-曼西斯克车主记录北美版左舵 2016 年出厂 Prius Prime 的实车和俄区行驶。2017 是北美款型年，同款于 2016 年在北美上市；原厂列 182.9×69.3×57.9 英寸，与 4645×1760×1470 mm 为同一车身规格。'
  ' https://pressroom.toyota.com/prime-mover-toyota-creates-2017-prius-prime/ | https://priuschat.com/files/2017-Prius-Prime-PHV-Product-Info-PriusChat.pdf#page=2'),
 ('Ford Focus Wagon 2001-2005 RU',2004,'https://auto.ru/cars/used/sale/ford/focus/1133966230-f82c4ea8/',
  '圣彼得堡车主 2004 年第一代欧规后期 1.6 MT 98 hp 旅行车，与北美 ZTW 和 ZXW 不同。'),
 ('Ford Focus Wagon 2001-2005 RU',2005,'https://auto.ru/cars/used/sale/ford/focus/1160374396-adc23988/',
  '梅日杜列琴斯克 2005 年第一代欧规后期 1.8 MT 115 hp 旅行车。'),
 ('Volkswagen Transporter Long MPV 1990-2003 RU',2003,'https://auto.ru/cars/volkswagen/transporter/2003-year/8248504/used/',
  '莫斯科有 2003 年 T4 Long 2.4 柴油 75 hp 乘用微客。大众 T4 手册区分 3320 mm 长轴 Kombi 和 2920 mm 短轴。'
  ' https://westfaliat4.info/Aug_1992_VW_T4_Oweners_ManualWestfaliaWM.pdf#page=154'),
 ('Citroen Berlingo MPV 2012-2015 RU',2012,'https://auto.ru/cars/used/sale/citroen/berlingo/1160698953-54a3990f/',
  '圣彼得堡 2012 年第二代 B9 乘用版 1.6 MT 90 hp。原厂手册列 4380×1810 mm，高 1801–1862 mm，区别于第一代短车身。'
  ' https://www.manualshelf.com/manual/citroen/2012-citroen-berlingo-multispace/owner-s-manual-english.html'),
 ('Citroen Berlingo Van 2002-2012 RU',2012,'https://auto.ru/cars/used/sale/citroen/berlingo/1132714929-03c192fa/',
  '圣彼得堡 2012 年第一代货厢版 1.6 柴油 90 hp。同城独立经销商有另一辆该年第一代货厢车。'
  ' https://auto-fort.ru/hot/citroen/berlingo-10174047/'),
 ('Citroen Berlingo Van 2012-2015 RU',2012,'https://auto.ru/cars/used/sale/citroen/berlingo/1132755003-eaa62cee/',
  '莫斯科 2012 年第二代 B9 改款货厢版 1.6 MT 90 hp，销售方为登记在册的车主公司。'),
 ('Peugeot Partner MPV 2012-2015 RU',2012,'https://auto.drom.ru/ekaterinburg/peugeot/partner_tepee/110863660.html',
  '叶卡捷琳堡 2012 年 B9 Tepee Outdoor 120 hp，原始 PTS，并于 2012 年 11 月启用。'
  ' https://www.forum-peugeot.com/wp-content/uploads/2020/05/catpartnertepeemars2012.pdf'),
 ('Fiat Doblo MPV 2005-2015 RU',2009,'https://auto.drom.ru/togliatti/fiat/doblo/814203917.html',
  '陶里亚蒂 2009 年第一代 Comfort 1.4 MT 77 hp，平台记录与 PTS 一致。Drom 对应配置列 223 五门、五座、4253×1722×1818 mm。'
  ' https://www.drom.ru/catalog/fiat/doblo/71547/'),
 ('Fiat Doblo MPV 2005-2015 RU',2010,'https://auto.ru/cars/used/sale/fiat/doblo/1133066993-2bfa0815/',
  '喀山 2010 年第一代 1.4 MT 77 hp 乘用车，卖家列 223AXP1A 和原始 PTS。'),
 ('Fiat Doblo MPV 2005-2015 RU',2011,'https://auto.ru/cars/used/sale/fiat/doblo/1129940596-fe409c02/',
  '莫斯科 2011 年第一代改款 1.4 MT 77 hp 乘用车。'),
 ('Fiat Doblo MPV 2005-2015 RU',2012,'https://auto.ru/cars/used/sale/fiat/doblo/1133994202-61463c9d/',
  '圣彼得堡 2012 年第一代改款 1.4 MT 77 hp 乘用车，与 Fiat 同期五座短轴目录一致。'
  ' https://www.media.stellantis.com/uploads/ru/RU/2012/CORPORATE/FILES/Price-list%20Doblo%20Panorama.pdf#page=2'),
 ('Fiat Doblo MPV 2005-2015 RU',2013,'https://auto.ru/cars/used/sale/fiat/doblo/1134059093-891e25a2/',
  '特维尔 2013 年第一代改款 1.4 MT 77 hp 乘用车，与 Fiat 同期五座短轴目录一致。'
  ' https://www.media.stellantis.com/uploads/ru/RU/2012/FIAT/FILES/Prices/Doblo_Panorama_2013.pdf#page=2'),
 ('Fiat Doblo MPV 2005-2015 RU',2014,'https://auto.ru/cars/used/sale/fiat/doblo/1130134749-a66c6d35/',
  '陶里亚蒂 2014 年第一代改款 1.4 MT 77 hp 乘用车，对应俄区 2013–2014 年五座短轴。'
  ' https://www.major-fiat.ru/files/resources/pdf/ddd01_04_2014_Doblo_Panorama.pdf#page=1'),
 ('Fiat Doblo MPV 2005-2015 RU',2015,'https://auto.drom.ru/anapa/fiat/doblo/606934492.html',
  '阿纳帕 2015 年第一代 Panorama Active+ 1.4 MT 77 hp，平台记录与 PTS 一致。俄区原厂型录列同一车身和动力。'
  ' https://www.media.stellantis.com/uploads/ru/RU/2012/FIAT/FILES/Prices/Doblo_Panorama_2013.pdf#page=2'),
 ('Honda Accord Sedan 2015-2019 RU',2015,'https://auto.ru/cars/used/sale/honda/accord/1121909310-8071d923/',
  '圣彼得堡已清关的第九代后期四门 2.4 CVT，卖家明确为 2015 年 12 月出厂。Honda 2015 年 8 月已发布北美改款四门，列车长 192.5 in，约 4890 mm。'
  ' https://hondanews.com/en-US/honda-automobiles/releases/release-ad1ba6743b664cdfa8fcc3fed284745b-2016-honda-accord-sedan-specifications-features'),
]:
 add(i,y,'定向核实俄区实车',url,note)
caravan_examples = (
 ('MPV 1995-2000',(
   (1995,'yuzhno-sakhalinsk',312152262,'3.3 AT Ultradrive SE'),
   (1998,'kushva',566560012,'2.4 AT Base'),
   (1999,'krasnodar',340071884,'2.4 AT Base'),
 )),
 ('MPV 2000-2007',(
   (2001,'belgorod',275418958,'2.4 AT SE'),
   (2002,'efremov',286036417,'2.4 AT SE'),
   (2003,'balakovo',463563623,'2.4 AT SE'),
   (2004,'moscow',530254126,'2.4 AT SE'),
   (2005,'almetievsk',654788550,'2.4 AT SE'),
   (2006,'krasnodar',240132278,'3.3 AT SXT'),
 )),
 ('Grand MPV 1995-2000',(
   (1997,'krasnoyarsk',376078294,'3.3 AT'),
   (1999,'chelyabinsk',662806499,'3.3 AT Ultradrive SE'),
 )),
 ('Grand MPV 2000-2007',(
   (2001,'moscow',417098152,'3.3 AT Sport'),
   (2002,'balashiha',773531360,'3.3 AT SE'),
   (2003,'kurkino',698217232,'3.3 AT SE'),
   (2004,'spb',744980332,'3.3 AT SE'),
   (2005,'konakovo',211706093,'3.8 AT SXT'),
   (2006,'moscow',754792899,'3.3 AT SE'),
 )),
)
add('Dodge Caravan MPV 1995-2000 RU',1996,'定向核实俄区实车',
    'https://auto.ru/cars/used/sale/dodge/caravan/1132259817-a827b086/',
    '加里宁格勒 1996 年 2.4 AT 152 PS，203101 km。侧前方实拍可由后轮在侧滑门尾部的位置辨明三代短轴。'
    '同年 Dodge 厂册的短轴与 Grand 轴距分别为 113.3 与 119.3 英寸。'
    '原罗斯托夫候选经平台标明广告年份与 PTS 不一致，从逐年佐证替换。 | '
    'https://auto.ru/cars/dodge/caravan/3475895/5109949/5109950/used/ | '
    'https://avatars.avto.ru/get-autoru-vos/18170382/cd7926655922b5834afc804a94854f07/1200x900 | '
    'https://xr793.com/wp-content/uploads/2019/03/1996-Dodge-Caravan.pdf#page=12 | '
    'https://auto.drom.ru/rostov-na-donu/dodge/caravan/763199925.html')
add('Dodge Caravan MPV 1995-2000 RU',1997,'定向核实俄区实车',
    'https://autodmir.ru/offers/dodge/caravan/31387737/',
    '莫斯科州奥列霍沃-祖耶沃的 1997 年绿色左舵实车，实拍为第三代短轴，外廓对应短轴组。'
    '广告 VIN 第二位误录为 R，按道奇加拿大 Windsor 制造商码核回 B 后，NHTSA 校验位有效，解为 1997 年 Dodge 3.0 V6 SE/Sport。'
    'Chrysler 1997 年 VIN 表第 7 位 5 为短轴 Wagon，第 8 位 3 为 3.0 L。 | '
    'https://autodmir.ru/autoimage/16/18113752/dodge_caravan.jpg | '
    'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/2B4GP4532VR290305?format=json&modelyear=1997 | '
    'https://starparts.chrysler.com/starlibrary/vindecode/1997ns.pdf#page=6')
for suffix,examples in caravan_examples:
 grand=suffix.startswith('Grand')
 slug='grand_caravan' if grand else 'caravan'
 for y,city,listing,trim in examples:
  add(f'Dodge Caravan {suffix} RU',y,'定向核实俄区实车',
      f'https://auto.drom.ru/{city}/dodge/{slug}/{listing}.html',
      f'{city} | {trim} | {"Grand 长轴" if grand else "Caravan 短轴"}')
for y in range(2023,2026):
 add('Toyota Corolla Sedan 2018-2026 RU',y,'代际规格与俄区记录',
     'https://auto.drom.ru/moscow/toyota/corolla/240029972.html',
     '2023–2025 | 莫斯科 2023 年土耳其产 1.6 CVT 122 hp，已清关且有 PTS。'
     'Toyota 哈萨克斯坦同款 2023 和 2025 出厂规格及 2024 年格鲁吉亚公布规格均为 4630×1780×1435。 | '
     'https://www.toyotakz.com/content/dam/toyota/nmsc/kazakhstan/cross-model/new-cars/ru/pricelists/january-2025/Corolla_Rus_January_2025.pdf#page=5 | '
     'https://www.toyota.ge/content/dam/toyota/nmsc/georgia/cross-model/new-cars/brochures/corolla%20flyer_2024_geo_petrol_no%20contact.pdf#page=1 | '
     'https://www.toyotakz.com/content/dam/toyota/nmsc/kazakhstan/cross-model/new-cars/ru/pricelists/february-2025/Corolla_Rus_January_2025_NEW.pdf#page=2')
for url, model in (
 ('https://auto.drom.ru/barnaul/bmw/5-series/367941117.html','523Li AT Luxury'),
 ('https://auto.drom.ru/kurgan/bmw/5-series/635855956.html','528Li AT Luxury'),
 ('https://auto.drom.ru/irkutsk/bmw/5-series/718434942.html','523Li AT Leading'),
):
 if any(o['url']==url and o['year']==2010 and o['city'] and o['gen']==6 and o['trim']==model for o in arc):
  add('BMW 5 серии Long Sedan 2009-2013 RU',2010,'俄区进口实车（F18）',url,
      f'2010 | {model} | Drom 俄区归档 | BMW 原厂 F18 轴距 3108 mm')
add('Mitsubishi Lancer Sedan 2000-2007 RU',2005,'购车登记与原配件目录',
    'https://www.fabrikant.ru/v2/trades/auction-new/journal/BODUM0tWtwYiCrzbJ0iRzg/qsbmVH6kiRl61Ip6qtP1Vw#page=1',
    '俄区拍卖成交记录与 PTS 同列 CS2A-0802861、2005 年出厂。三菱 EPC 按完整车架号锁定 2005 年 7 月出厂的日规四门 MX-E 前驱 CVT，'
    '目录同期车型 4G15、1130 kg，外廓 4470×1695×1430。 | '
    'https://www.megazip.net/search?q=CS2A-0802861 | https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER/200501/10025923/')
add('Mitsubishi Lancer Sedan 2005-2010 RU',2005,'代际规格与俄区记录',
    'https://auto.ru/cars/used/sale/mitsubishi/lancer/1160531557-c69ef154/',
    '莫斯科 2005 年三厢 2.0 135 hp 四速自动，已清关，有原始或电子 PTS。经销商正面实拍与后期蜂窝格栅及宽口保险杠一致。'
    '三菱售后增补说明的俄区 CS9A SRHML6 对应 4535×1715×1415。 | '
    'https://manualmachine.com/mitsubishi/lancer2006/3868141-user-manual/')
range_evidence=json.loads((out/'代际证据.json').read_bytes())
reviewed_ranges=defaultdict(set)
for entry in range_evidence:
 i=entry['尺寸ID']
 lo,hi=entry['年份']
 assert i in ids and set(range(lo,hi+1)) <= set(years(now[i]))
 reviewed_ranges[i].update(range(lo,hi+1))
 for y in range(lo,hi+1):
  add(i,y,'代际规格与俄区记录',entry['俄区实车'],
      f"{lo}–{hi} | {entry['规格']} | {entry['规格链接']}")
# Link the Russian-market Vito catalog by platform, facelift and body length.
vito_catalog = [
 ('Vito L1 MPV 2003-2010', '2003', 'W639', 'L1', 4748),
 ('Vito L2 MPV 2003-2010', '2003', 'W639', 'L2', 4993),
 ('Vito L3 MPV 2003-2010', '2003', 'W639', 'L3', 5223),
 ('Vito L1 MPV 2010-2014', 'рестайлинг 2010', 'W639', 'L1', 4763),
 ('Vito L2 MPV 2010-2014', 'рестайлинг 2010', 'W639', 'L2', 5008),
 ('Vito L3 MPV 2010-2014', 'рестайлинг 2010', 'W639', 'L3', 5238),
 ('Vito L1 MPV 2014-2026', '2014', 'W447', 'Компактный', 4895),
 ('Vito L2 MPV 2014-2026', '2014', 'W447', 'Удлиненный', 5140),
]
for model,phase,platform,body_label,length in vito_catalog:
 i=f'Mercedes-Benz {model} RU'
 title=f'Размеры Mercedes-Benz Vito {phase}, минивэн,'
 for market,head,period,trim,mm in specs['mercedes-benz/vito']:
  if (market=='Россия' and head.startswith(title) and platform in head
      and body_label in trim.split() and int(now[i]['L-MM'])==mm[0]==length):
   for year in sorted(set(period_years(period)) & set(years(now[i]))):
    add(i,year,'俄规尺寸目录','https://www.drom.ru/catalog/mercedes-benz/vito/specs/dimensions/',
        f'{head} | {period} | {trim} | 车身长 {length} mm')

# Drom's Viano generation number differs from Auto.ru's. Match the length
# version first. A transition-year archive row needs the facelift marker.
viano_body = {'Компактный':'', 'Длинный':'Long', 'Сверхдлинный':'Extra Long'}
pre_viano='https://media.mercedes-benz.fr/lancement-des-nouvelles-gammes-vito-et-viano-mercedes-benz/'
later_viano='https://xr793.com/wp-content/uploads/2023/10/2010-Mercedes-Benz-Viano-AUS.pdf#page=20'
for o in arc:
 if o['name']!='Mercedes-Benz Viano' or not o['city'] or o['gen'] not in (2,None):
  continue
 year=o['year']
 label=o['trim'].split()[-1] if o['trim'] else ''
 if label not in viano_body or not 2003<=year<=2014 or (year==2010 and o['rest']!=0):
  continue
 facelift=year>2010
 version=viano_body[label]
 if facelift and version=='Extra Long':
  version='Extralong'
 ident_viano=' '.join(filter(None,('Mercedes-Benz Viano',version,
                   'MPV 2010-2014 RU' if facelift else 'MPV 2003-2010 RU')))
 add(ident_viano,year,'俄区实车（W639 车身长度）',o['url'],
     f"{o['city']} | {o['trim']} | {later_viano if facelift else pre_viano}")

# Drom's Russian facelift selection identifies the three W639 Viano bodies.
# The brochure dimensions identify the shell, independently of mirror/height conventions.
for ident_viano,label in (
 ('Mercedes-Benz Viano MPV 2010-2014 RU','Компактный'),
 ('Mercedes-Benz Viano Long MPV 2010-2014 RU','Длинный'),
 ('Mercedes-Benz Viano Extralong MPV 2010-2014 RU','Сверхдлинный'),
):
 for market,head,period,trim,mm in specs['mercedes-benz/viano']:
  if (market=='Россия' and 'рестайлинг 2010' in head and 'минивэн' in head
       and trim.split()[-1]==label and mm[0]==int(now[ident_viano]['L-MM'])):
   for year in period_years(period):
    if year in years(now[ident_viano]):
     add(ident_viano,year,'俄规尺寸目录','https://www.drom.ru/catalog/mercedes-benz/viano/specs/dimensions/',
         f'{head} | {period} | {trim} | 车身长 {mm[0]} mm | {later_viano}')

for o in arc:
 if o['name']!='Mitsubishi Pajero iO' or not o['city'] or o['gen'] not in (None,1):
  continue
 door=doors(o['body'])
 identity_io={3:'L144.7 W66.1 H67.3',5:'L156.5 W66.1 H67.3'}.get(door)
 if identity_io:
  add(f'Mitsubishi Pajero iO {identity_io} SUV 1998-2007 RU',o['year'],
      '俄区实车（按门数）',o['url'],f"{o['city']} | {o['body']} | {o['trim']}")

add('Mitsubishi Pajero iO L144.7 W66.1 H67.3 SUV 1998-2007 RU', 2003, '定向核实俄区实车',
    'https://pajero4x4.ru/bbs/phpBB2/viewtopic.php?start=120&t=35338',
    '车主报告 PTS 年份 2003，帖内按同一车架号核对为 2003 年 9 月出厂的 GCC 左舵 H67W 2.0 自动四驱短轴。'
    '第十位的 2004 款年不覆盖实际制造年。此条只证 2003 年俄区进口的三门车身。')

# Distinguish C4 Picasso's 5-seat body and Grand's 7-seat body before matching facelift.
picasso_early='https://autocatalogarchive.com/wp-content/uploads/2016/08/Citroen-C4-Picasso-Grand-C4-Picasso-2013-FR.pdf#page=16'
picasso_late='https://autocatalogarchive.com/wp-content/uploads/2016/08/Citroen-C4-Picasso-Grand-C4-Picasso-2016-UK.pdf#page=22'
add('Citroen C4 Picasso Grand MPV 2013-2016 RU',2013,'定向核实俄区实车',
    'https://www.panavto.ru/sales/autos/mileage/citroen/2143/38536/',
    '莫斯科州扎列奇耶经销商在库车，2013 年出厂，1.6 柴油六挡机器人，92907 km。'
    '侧面照片有二代 Grand 从 A 柱延伸的车顶饰条和加长后侧窗，尾部照片有 Grand 标识。'
    '同里程的 Автокод 泛称 C4 Picasso。工厂技术表的 3A Grand 为 4597×1826×1638 mm、轴距 2840 mm。 | '
    'https://cars.avtocod.ru/avto-s-probegom/citroen/c4-picasso-5564042.html | '+picasso_early)
for i,lo,hi,tail,period,note in (
 ('Citroen C4 Picasso MPV 2013-2016 RU',2014,2016,'c4_picasso/g_2014_2144/','04.2014 - 09.2016','3D 五座 4428×1826×1610'),
 ('Citroen C4 Picasso Grand MPV 2013-2016 RU',2014,2016,'grand_c4_picasso/g_2014_2145/','04.2014 - 09.2016','3A 七座 Grand 4597×1826×1638'),
 ('Citroen C4 Picasso MPV 2016-2018 RU',2016,2018,'c4_picasso/g_2016_7282/','10.2016 - 11.2018','3D 改款五座 4438×1826×1610'),
 ('Citroen C4 Picasso Grand MPV 2016-2018 RU',2016,2018,'grand_c4_picasso/g_2016_7263/','10.2016 - 10.2018','3A 改款七座 Grand 4602×1826×1638'),
):
 for y in range(lo,hi+1):
  add(i,y,'俄规专版目录','https://www.drom.ru/catalog/citroen/'+tail,
      period+' | '+note+' | '+(picasso_late if lo==2016 else picasso_early))

pinin_short = 'Mitsubishi Pajero Pinin L147.0 W66.1 H66.7 SUV 1998-2006 RU'
add(pinin_short, 2005, '俄规专版目录',
    'https://www.drom.ru/catalog/mitsubishi/pajero_pinin/2005/',
    '07.1999 - 08.2005 | 2005 年俄罗斯栏目单列 2280 mm 三门短轴 H66W/H67W；'
    '俄规配置 https://www.drom.ru/catalog/mitsubishi/pajero_pinin/220810/；'
    '对应 3735×1680×1695 外廓的欧规 H66W https://www.drom.ru/catalog/mitsubishi/pajero_pinin/175627/；'
    '引用的是俄规车型年目录，基泽尔同年 114 hp 实车为五门。')

tracker_long = 'Chevrolet Tracker L159.8 W66.7 H66.5 SUV 1998-2004 RU'
add(tracker_long, 1999, '代际规格与俄区记录',
    'https://auto.drom.ru/novosibirsk/chevrolet/tracker/712865994.html',
    '新西伯利亚 1999 年 2.0 AT 127 hp 四驱五门，广告参数与 PTS 相符。'
    '雪佛兰 1999 手册的四侧门硬顶四驱为 4059×1694×1689、轴距 2479 mm。'
    'https://www.chevrolet.com/ownercenter/content/dam/gmownercenter/gmna/dynamic/manuals/1999/chevrolet/tracker/1999_chevrolet_tracker_owners.pdf#page=296')
for year, url, identity_note in (
 (2000,'https://auto.drom.ru/ruzaevka/chevrolet/tracker/803178702.html','鲁扎耶夫卡 2.0 AT 4WD Base 五门'),
 (2001,'https://auto.drom.ru/krasnozerskoe/chevrolet/tracker/750160656.html','克拉斯诺焦尔斯科耶 2.0 AT 4WD Base 五门'),
 (2002,'https://auto.drom.ru/moscow/chevrolet/tracker/856011023.html','莫斯科 2.0 MT 4WD Base 五门，车主注明 2008 年进口'),
 (2003,'https://auto.drom.ru/moscow/chevrolet/tracker/159332920.html','莫斯科 2.0 四驱五门'),
):
 add(tracker_long,year,'代际规格与俄区记录',url,
     identity_note+'，参数与 PTS 相符。雪佛兰 2000 款车主手册和 2003 年尺寸图均列四驱五门 Base 为 '
     '4135×1709×1684 mm、轴距 2479 mm。按车身和动力匹配设计尺寸，广告未自行测量外廓。 | '
     'https://www.dezosmanuals.com/wp-content/uploads/2021/07/2000-Chevrolet-Tracker.pdf#page=305 | '
     'https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/geo/2003-GEO-Tracker.pdf#page=114')
add(tracker_long,2004,'定向核实俄区实车',
    'https://kaliningrad.mbib.ru/chevrolet/tracker/ii/suv/used/30033871-189afe',
    '加里宁格勒 2004 年 151000 km，实拍为 Chevrolet 前脸、四侧门加尾门的二代硬顶，VIN 公开前缀 2CN。'
    '同车汇总页为 2.5、单车镜像为 2.0，莫斯科另一实拍五门曾换发动机。两条只证明车身与广告车型年，确切动力和外廓仍待核。 | '
    'https://avtonika.su/cars/chevrolet/tracker/ | https://moskva.mbib.ru/chevrolet/tracker/ii/suv/used/29839573-2a4945 | '
    'https://xr793.com/wp-content/uploads/2021/11/2004-Chevrolet-Tracker-Spec-Sheet.pdf#page=2')

add('Mercedes-Benz Viano Extra Long MPV 2003-2010 RU', 2003, '代际规格与俄区记录',
    'https://www.zr.ru/content/articles/2070-v-obraznyj/',
    '2003 年 11 月《За рулём》在同一篇新品报道列出 4748 和 5223 mm 车身，并给出面向俄罗斯买家的全系报价。'
    '采用同期俄区供应证据。奔驰同期原厂资料核对 L3 长 5223 mm、轴距 3430 mm，'
    '俄区未注明轴距的单车档案仅作候选。'
    'https://xr793.com/wp-content/uploads/2022/12/2004-Mercedes-Benz-Viano-UK.pdf#page=15')

def pick(i,y):
 if i in reviewed_ranges and y not in reviewed_ranges[i]:return '',('','')
 evidence=proof[i,y]
 for kind in ('代际规格与俄区记录','定向核实俄区实车'):
  if kind in evidence:return kind,evidence[kind]
 return next(iter(evidence.items()),('',('','')))
def official_months(i,y):
 months=set()
 manual_windows={'三门 212140':'01.2021 - 07.2026','五门 213100':'01.2021 - 01.2022',
                 'Фора 1.7 MT 79 hp':'03.1996 - 09.2011','基础款 21213/21214':'03.1995 - 11.2019',
                 '21109 Консул 1.5i MT':'04.1997 - 09.2004'}
 for kind,(url,description) in proof[i,y].items():
  if kind=='俄区厂商同期发售' and y==2025:months.add(3)
  if not kind.startswith('俄规'):continue
  text=manual_windows.get(description,description)
  m=re.search(r'(\d{2})\.(\d{4}) - (?:(\d{2})\.(\d{4})|н\.в\.)',text)
  if not m:continue
  start=int(m[2])*12+int(m[1]);end=int(m[4] or 2026)*12+int(m[3] or 12)
  months.update(k for k in range(1,13) if start<=12*y+k<=end)
 return months
def disp(x):return ' / '.join(map(str,x))
summary=[];detail=[];pending=[];range_report=[]
size_findings={
 'Audi A3 L Sedan 2020-2024 RU':(
  '源 1.4 35 TFSI 150 hp 双离合只列 4548×1814×1429 mm。按整备质量 1420 kg、轴距 2680 mm 和同型认证 FV7148BADCG，'
  '补录 4554×1814×1429 mm 外观套件，与 4548 mm 一起按 A0 重算。按 FV7148BADCG 查验俄区 СБКТС，证书 ТС RU А-CN.ОО14.30501 确认 2020 年出厂的 4548×1814×1429 mm 长轴实车。',
  'https://zc.cn-truck.com/gonggao/147975_FV7148BADCG | '
  'https://sertauto.ru/sbkts/2025/tc-ru-a-cnoo1430501#page=1 | https://sertauto.ru/sbkts/2025/tc-ru-a-cnoo1430501#page=2'),
 'Honda Accord Sedan 2011-2015 RU':(
  '第八代欧规 CU3 150 PS 柴油手动和自动均改为 4725×1840×1440，俄规汽油仍按经销规格 4726×1840×1440。'
  '2014–2015 年八代在俄实车另外核查。',
  'https://www.auto-preisliste.de/component/phocadownload/category/1659-honda-accord-2008-2015?download=27102%3A2014-01-preisliste-honda-accord#page=9 | '
  'https://autocatalogarchive.com/wp-content/uploads/2016/09/Honda-Accord-2014-ES.pdf#page=14 | '
  'https://www.major-honda.ru/old_models/accord_arh/honda_accord_2012/specifications/'),
 'Honda Accord Sedan 2012-2016 RU':(
  '第九代北美 185 hp 6MT/CVT 改为 4862×1849×1465。日本 CR6 混动 143 PS 1630 kg 和 CR5 插混 143 PS 1740 kg 改为 4915×1850×1465。'
  '2014 年和 2015 年 CR6 均有海参崴实车。另找到 2014 年 JHMCR5F7 北美型插混的俄文合规档案，登记地被隐去，外廓及整备质量与日规 CR5 不同。日规 1740 kg CR5 在俄仍缺证。',
  'https://hondanews.ca/en-CA/releases/release-519a23469582d80780152ae423115d1a-2013-accord-sedan-specifications | '
  'https://www.honda.co.jp/factbook/auto/ACCORD/201306/201306_Accord.pdf#page=34 | '
  'https://auto.drom.ru/vladivostok/honda/accord/820872339.html | '
  'https://auto.drom.ru/vladivostok/honda/accord/185581747.html | https://sertauto.ru/searchcard/view?id=1274#page=1'),
 'Suzuki Escudo L161.0 W66.7 H49.6 SUV 1997-2005 RU':(
  '四条自动配置按铃木原厂外廓修正。源 1.6 MT 107 PS、1200 kg 正好落在二代三门 TA02W 1600JM，'
  '五门 TD02W 同动力手动在原厂表中为 1260–1270 kg。源 2.0 MT 140 PS、1390 kg 也与首发五门 TD52W 自动规格不符。'
  '两条手动的车身和整备质量待核。',
  'https://www.suzuki.co.jp/suzuki_digital_library/pdf/1_auto/escudo/199.pdf#page=1 | '
  'https://www.drom.ru/catalog/suzuki/escudo/specs/dimensions/'),
 'Suzuki Escudo L140.2 W64.4 H49.6 SUV 1988-1998 RU':(
  '原 1.6 101 hp 的手动和自动均从 3560×1635×1260 改为 TA01W 三门 G16A 74 kW 的五项原始外廓。'
  '1.8 120 hp 在北美原厂册对应 Sidekick Sport 五门；日规 2.0 三门 TA51W 的目录值为 140 PS。'
  '原标 1.8 120 hp、2.0 128 hp 的手动和自动共四条仍待按车身和市场匹配。',
  'https://toyota.jp/ucar/catalog/brand-SUZUKI/car-ESCUDO/199008/5501536/ | '
  'https://www.drom.ru/catalog/suzuki/escudo/g_1994_9983/ | '
  'https://www.centuryu.com/uploads/1/4/4/6/144698822/1997_sz_lineup.pdf#page=12 | '
  'https://toyota.jp/ucar/catalog/brand-SUZUKI/car-ESCUDO/199610/5501569/'),
 tracker_long:(
  '五门 2.0 129 PS 的早期 4059 mm 与后期 4130/4135 mm 外廓已按 1999、2000 款手册和 2003 年技术图修入，'
  '两驱与四驱分别计算；2000–2003 年有 PTS 相符的在俄五门四驱。'
  '2001 款手册对四驱 2.5 五门另列 LT 4140×1811×1780 和 ZR2 4150×1760×1690；'
  '顶架 ZR2 的手册公英文车高转写有差异。其余 2.5、1.6 和 122 PS 原分支仍待区分市场、动力及车身。'
  '2004 年本地实拍支持五门车身，动力字段有冲突。伊斯基季姆 2002 年 2.0 MT ZR2 候选的广告明确标五门，不能用于证明俄区短轴软顶。',
  'https://auto.drom.ru/novosibirsk/chevrolet/tracker/484187121.html | https://www.drom.ru/catalog/chevrolet/tracker/288039/ | '
  'https://auto.drom.ru/moscow/chevrolet/tracker/856011023.html | https://www.drom.ru/catalog/chevrolet/tracker/288037/ | '
  'https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/geo/2003-GEO-Tracker.pdf#page=114 | '
  'https://www.dezosmanuals.com/wp-content/uploads/2021/07/2001-Chevrolet-Tracker.pdf#page=324 | '
  'https://auto.drom.ru/iskitim/chevrolet/tracker/667821275.html | '
  'https://auto.ru/cars/used/sale/chevrolet/tracker/1133310366-21ff0036/'),
 'Fiat Doblo Maxi MPV 2009-2015 RU':(
  '2014 Fiat 俄文手册把长轴 M1 五座和普通长轴分列。按手册含驾驶员整备质量 1600/1615 kg 减 75 kg，匹配源 1.6 MT 105 PS 和 2.0 MT 135 PS 两条，车高已改为不带纵向行李架 1845 mm、带行李架 1895 mm。90 PS 手动车仍需 M1 车型码，暂保留 1880/1927 mm。',
  'https://aftersales.fiat.com/eLumData/RU/00/152_DOBLOPANORAMA/00_152_DOBLOPANORAMA_603.99.585_RU_01_07.14_L_E6/00_152_DOBLOPANORAMA_603.99.585_RU_01_07.14_L_E6.pdf#page=235 | '
  'https://aftersales.fiat.com/eLumData/RU/00/152_DOBLOPANORAMA/00_152_DOBLOPANORAMA_603.99.585_RU_01_07.14_L_E6/00_152_DOBLOPANORAMA_603.99.585_RU_01_07.14_L_E6.pdf#page=237'),
 'BMW 5 серии Long Sedan 2009-2013 RU':(
  '缓存俄区目录含巴尔瑙尔 2010 523Li Luxury、伊尔库茨克 2010 523Li Leading、库尔干 2010 528Li Luxury。BMW 首发图表列 5039×1860×1471，原组高 1492 需要分车型年比对，保留两个高值的记录。',
  'https://www.press.bmwgroup.com/global/article/attachment/T0078720EN/133016#page=19 | https://auto.drom.ru/barnaul/bmw/5-series/367941117.html | https://auto.drom.ru/kurgan/bmw/5-series/635855956.html'),
 'Toyota Corolla Sedan 2000-2004 RU':(
  '同一来源的 20 条配置外廓均已核。日规 132 PS 自动 1100 kg 对应 2002 年 9 月起的 UA-ZZE122 Luxel 4390×1695×1470 和 2004 年 4 月起的 CBA-ZZE122 Luxel 4410×1695×1470；俄区档案有后者于 2004 年 12 月出厂的车辆。'
  '丰田加拿大 130 SAE hp 自动 1175 kg 的 SPORT/LE 和 130 SAE hp 5MT 的 CE/SPORT/LE 空载三维一致，为 4530×1700×1480。手动源整备质量与厂表有差异，按车型、动力和变速器更新外廓。2003 年俄区车主原始记录和 2004 年马加丹车主带实拍档案均证北美版 1.8 AT 有进口。已核北美车身可辨认 ZZE130L，前驱 1.8 自动和手动均为在售 3XL。'
  '丰田加拿大和 NUMMI 同期投产公告对应 2003 年款。另据丰田提交 NHTSA 的生产批次表，首辆涉表 NUMMI 九代三厢于 2001 年 12 月 28 日制造，TMMC 批次从 2002 年 1 月起。故北美 3XL 只从 2001 年起，2001 年末美国批次在俄仍待证；圣彼得堡 2002 年出厂的 1NX 进口车有俄交警库记录。'
  '别洛列琴斯克 2003 年及沃罗涅日 2004 年均有标作 132 PS 手动的三厢实车，VIN 前缀 1NX；沃罗涅日车有原 PTS、已清关。丰田向 NHTSA 的申报把这类美产四门定位为 ZZE130L，厂表 130 SAE hp 相当于约 132 PS，5MT，空载 4530×1700×1480，已修。日规 132 PS 同功率实车为自动；东南亚 1185 kg Altis 和 100 kW 澳规作为其他市场资料保留。'
  '源 1.4 AMT 97 PS 与同组 5MT 完全共用原毫米及 1100 kg。丰田型录与 Toyota EPC 将该时期的 4ZZ-FE 四门匹配至 ZZE120 5MT。俄区安加尔斯克 2003 年 97 PS 手动有 PTS，按改款前 4385×1710×1470 核实外廓，保留原标签。'
  '源 1.5 110 PS 四驱条目明确归日本。TCV 的日本 CBA-NZE124 G 四驱自动四门也写 110 PS，丰田同型厂表明确为 105 PS、1150 kg。按 NZE124 原厂规格更新短版 4365×1695×1480 和 2004 年 4 月起的 4410×1695×1480，2003 年彼得罗巴甫洛夫斯克 G 和 2004 年谢尔科沃 X 同型日规四驱与 PTS 一致。'
  '源 1.8 136 PS 四驱也归日本。克拉斯诺亚尔斯克有同标签右舵清关实车，卖家确认四驱三厢，车体编号以 ZZE 开头。按丰田日规 ZZE124 的 125 PS 4AT 三阶段修为 4365、4390 或 4410 mm，均宽 1695、高 1480 mm。两条源功率标签保留供追溯。'
  '日规 ZZE124 1.8 125 PS 四驱 1200 kg 已按 UA-ZZE124 的 4390×1695×1480 和 CBA-ZZE124 的 4410×1695×1480 修复，两者 A0 与 OZON 均为 3M。2003 年克拉斯诺亚尔斯克车有 PTS，2004 年哈巴罗夫斯克有同型四驱三厢缓存销售记录。俄规三条的明细从 2002-01 起，早期进口实车按具体配置匹配。',
  'https://www.drom.ru/catalog/toyota/corolla/g_2000_901/ | https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/ | '
  'https://auto.drom.ru/angarsk/toyota/corolla/402467384.html | https://static.nhtsa.gov/odi/rcl/2013/RCDNN-13V029-4470.pdf#page=2 | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200209/1011618/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200404/10017969/ | '
  'https://auto.drom.ru/krasnoyarsk/toyota/corolla/244081798.html | https://auto.drom.ru/habarovsk/toyota/corolla/52957364.html | '
  'https://www.drom.ru/catalog/toyota/corolla/186886/ | https://media.toyota.co.uk/the-2004-toyota-corolla/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200404/10017938/ | https://auto.drom.ru/svobodniy/toyota/corolla/189607543.html | '
  'https://media.toyota.ca/content/dam/media-toyota/general/specifications/04corolla_specsfeat_e.pdf#page=1 | '
  'https://toyotacanada.scene7.com/is/content/toyotacanada/2003_Corolla_specspdf?%24%3Fcdh=attachment&bfc=off#page=2 | https://www.drom.ru/reviews/toyota/corolla/14374/ | '
  'https://www.theautochannel.com/news/2002/01/03/034020.html | https://www.theautochannel.com/news/2002/01/07/034177.html | https://auto.ru/cars/used/sale/toyota/corolla/1160497274-1b43c0b5/ | '
  'https://www.drom.ru/reviews/toyota/corolla/5kopeek/2004-all/?volume1=1.8&volume2=1.8#2906046 | '
  'https://static.nhtsa.gov/nhtsa/downloads/MfrMail/01-022-N11B-9265.pdf#page=10 | '
  'https://www.auto-brochures.com/makes/Toyota/Corolla/Toyota_US%20Corolla_2004.pdf#page=4 | '
  'https://auto.ru/cars/used/sale/toyota/corolla/1160192705-1132888c/ | https://static.nhtsa.gov/nhtsa/downloads/MfrMail/01-022-N11B-9265.pdf#page=13 | '
  'https://auto.ru/cars/used/sale/toyota/corolla/1160315599-dd1df989/ | https://static.nhtsa.gov/nhtsa/downloads/MfrMail/01-022-N11B-8516.pdf#page=3 | '
  'https://cdn.dealereprocess.org/cdn/servicemanuals/toyota/2004-corolla.pdf#page=252 | '
  'https://partsouq.com/en/catalog/toyota/vehicle/EU/2004/COROLLA-SED-WG-JPP/ZZE120L-AEMNKW/category/groups/vin/JTDBM20E500071506 | '
  'https://www.toyodiy.com/parts/q?vin=JTDBM28E800031392 | https://auto.ru/cars/used/sale/toyota/corolla/1160661114-eda98d10/ | '
  'https://www.toyota-global.com/company/history_of_toyota/75years/vehicle_lineage/car/id60004185A/index.html | '
  'https://www.drom.ru/catalog/toyota/corolla/g_2000_664/ | https://aalammotors.com/parts/toyota/corolla-e12/ | '
  'https://www.drom.ru/catalog/toyota/corolla_altis/319743/ | https://pressroom.toyota.com.au/PressRelease?pr-code=19c08e23-27ac-44eb-a46f-c233d30650c6 | '
  'https://www.jdmfsm.info/Auto/Japan/Toyota/Corolla/E120%20Corolla%20Matrix%20Allex%20Runx%20%282000-2006%29/2001-2007%20Corolla%20NZE120%20NZE121%20ZZE121%20ZZE122%20CE120%20Service%20Manual%20General%20%28RM01J1E%29/htmlweb/rm01j1e/ncf/ncf270e/m_in_0014.pdf | '
  'https://www.tc-v.com/specifications/toyota/corolla%2Bsedan/g_4wd_at_1.5/26882/ | https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200402/10016696/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200409/10023186/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200404/10017971/ | https://auto.drom.ru/shchelkovo/toyota/corolla/502540081.html | '
  'https://auto.drom.ru/petropavlovsk-kamchatskiy/toyota/corolla/315946352.html | '
  'https://auto.ru/cars/used/sale/toyota/corolla/1133637234-6803a334/ | https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200008/1008141/'),
 'Toyota Corolla Sedan 2003-2007 RU':(
  '同一改款组包含多种市场车身。日规 1.3、1.5 前驱和 1.5/1.8 四驱经动力、传动、整备质量及丰田原厂车型码匹配。欧规 4ZZ-FE 四门 5MT 改款为 4410×1710×1470，图拉州有 2004 年 PTS 实车，源汽油 AMT 与 MT 按同车身归并毫米。北美 XRS（ZZE131）四门是 4530×1700×1475。'
  '1.6 110 PS ZZE121L-DE 四门按俄规 3ZZ-FE、C50 5MT / A246E 4AT 的核准尺寸 4385×1710×1470，以及丰田瑞典与土耳其的地区规格 4410×1710×1470 重新计算。源 1.6 MultiMode 仍缺同一车身的变速器证据。日规 1.5 AT 110 PS、1060 kg 的 DBA-NZE121 四门经丰田日本目录确认原 4410×1695×1470。'
  '丰田 2004 年 4 月的发布确认 170 SAE hp XRS，北美原配件档确认 2004 年内有实车制造。车里雅宾斯克 2005 年广告标为 XRS 164 hp，VIN 只显示日本制造的 JTD 前缀，卖家也未确认 2ZZ-GE 或 6MT，暂不作为加拿大产 XRS 的俄区实车证据。'
  '2003–2004 年已证的北美普通三厢用 ZZE130L 识别，日规四门按 NZE120/121/124 或 ZZE122/124 识别。132 PS 前驱手动用俄区 1NX 样本匹配北美车体，132 PS 自动用日本 ZZE122 厂表，分别重算。126 SAE hp 5MT/4AT 对应 2006/2007 款，自 2005 年起计入，保留普通版和 Sport 的两种车高。北美普通版和 XRS 都是 4530 mm、同为 OZON 3XL；XRS 在俄区的实车生产年仍独立待核。',
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200309/10014884/ | https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200404/10017971/ | '
  'https://media.toyota.co.uk/the-2004-toyota-corolla/ | https://auto.drom.ru/zaokskiy/toyota/corolla/454340547.html | '
  'https://ru.scribd.com/document/821889572/Росс-Jp-мт02-e03226р1-Toyota | '
  'https://toyotasverigebroschyr.com/webbroschyr/produktblad_arkiv/Corolla/cor_pf_web_0405-1.pdf#page=3 | '
  'https://turkiye.toyota.com.tr/Files/KILAVUZ/COROLLA/COROLLA_OM12A67T_2006.pdf#page=322 | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/200412/10040982/ | '
  'https://media.toyota.ca/content/dam/media-toyota/general/specifications/CorollaSEd_Specs_E.pdf#page=1 | https://www.theautochannel.com/news/2004/04/23/191246.html | '
  'https://media.toyota.ca/content/dam/media-toyota/general/specifications/06corolla_specs_e.pdf#page=1 | '
  'https://media.toyota.ca/content/dam/media-toyota/general/specifications/07corolla_spec_e.pdf#page=1 | '
  'https://media.toyota.ca/content/dam/media-toyota/general/specifications/ToyotaPriceChartAug03_05.pdf#page=1 | '
  'https://partsouq.com/en/catalog/toyota/diagram/NA/2004/COROLLA-MATRIX-NAP/ZZE131L-DEFSFA/category/1/diagram/1101/illustration/111532/vin/2T1BY32E15C403994 | '
  'https://auto.drom.ru/chelyabinsk/toyota/corolla/842305582.html | https://www.autoweek.com/news/a2103886/2003-sema-high-performance-corolla-xrs-model-coming-may/'),
 'Toyota Corolla Sedan 1991-2002 RU':(
  '丰田通用市场 EPC 151330 核到 E100 的生产末月为 2001 年 11 月；末月变体为右舵 AE101R、CE100R、EE100R 三厢。日本 151130 到 2002 年 6 月的车型为 AE109V 商用车。欧洲和北美目录的 E100 三厢均在 1997 年结束。'
  '丰田 Indus 记录当地第九代首车于 2002 年 2 月下线；海关拍卖表中的 2002 年候选为 NZE121（E120）。'
  '巴基斯坦还有报道和二手车评将 E100 Limited 或 2.0D 称作 2002 款，未附能复查自然年生产日期的铭牌。尾期销售资料保留，源库按 EPC 的生产年月。'
  '项目俄区 Drom 缓存中，2000–2002 年有明确车身类型的第七代均为旅行车。俄区库图利克车的广告标题写 2001 年，卖家说明写 1991 年；比斯克广告归为 2001 年 E100，前后实拍为 E120。'
  '批量对照丰田日本 183 条四门规格，按动力、传动、驱动和整备质量修正 EE101、AE100、AE101、AE104、CE100、CE104 共 16 条源配置。1993 年 5 月改款前长 4270、改款后长 4275，宽 1685；普通前驱、GT 和四驱分别高 1380、1375 和 1395 mm。未将日规尺寸套用于晚期巴基斯坦车。'
  '苏库尔海关另有 2001 年 Corolla X，车架号 NZE121-0039032 为 E120，与 E100 缺证无关。'
  '已按车型生产期更正三厢末年，保留 2001 年俄区 E100 三厢与同期北美 E130 的实车证据缺口，晚期巴基斯坦外廓也待厂方规格。',
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-COROLLA/ | '
  'https://download1.fbr.gov.pk/Tenders/2022615863039883AuctionDirectorateI%26I-CustomsSukkur.pdf#page=2 | '
  'https://toyota-indus.com/wp-content/uploads/2022/10/IMC-Sustainability-Report-2022.pdf#page=13 | https://www.psx.com.pk/psx/files-attachment/?file=152024.pdf#page=4 | '
  'https://toyota-indus.com/wp-content/uploads/2026/01/Toyota-2025-Sustainablity-Report-20-MB.pdf#page=14 | https://download1.fbr.gov.pk/Tenders/20161223912557104AuctionMCCPeshawar23122016.pdf#page=3 | '
  'https://toyotaepc.com/toyota/corolla-sed-cp-wg/GR/side-member | https://www.megazip.net/zapchasti-dlya-avtomobilej/toyota/corolla-38234/ee100-56182/ee100r-aemds-930112 | '
  'https://toyota-epc.aftermarketcatalog.com/vehicle/GR/151330/info | https://toyota-epc.aftermarketcatalog.com/vehicle/JP/151130/info | '
  'https://mbib.ru/p-kutulik/toyota/corolla/sedan/used/29915925-c1d970 | https://biysk.mbib.ru/toyota/corolla/e100/sedan/used/30070189-f9a703 | '
  'https://ecarpak.blogspot.com/2014/10/pakistan-assembled-corolla-part-1-e100.html | https://www.youtube.com/watch?v=f_ymEEj8E5s'),
 'Volkswagen Caddy Maxi MPV 2020-2026 RU':(
  '原厂乘用车工程图确认标准车身 4853×1855×1800、轴距 2970 mm，4954 mm 含拖钩，已按标准车身修正。'
  '2025 年已证莫斯科已登记的第五代 Maxi。斯摩棱斯克 Auto.ru 字段标 2026，车主说明写 2025；同城、黑色、100 公里的 Drom 同车广告写明 2025 年及自有电子车辆护照。另一条标为 2026 的莫斯科灰车由卖家写为 2025。'
  '2023 年符拉迪沃斯托克和莫斯科的明确 Maxi 均为按单采购；克拉斯诺达尔 56550 km 黑车的同车刊载也写从境外订购。普斯科夫七座车的外观实拍可证为第五代乘用车，广告未给轴距且电子车辆护照仍用将来时。'
  '俄区 СБКТС ТС RU А-DE.АС63.61894 直接确认 2021 年 M1 Maxi 4853×1855×1800，普通轴距 2021 年证书另列 4500×1855×1798。两份证书分别与当前 A0 车身外廓一致，均早于本对 2023–2026 原待核段。俄区 2023、2024、2026 年 Maxi 待实车证据。',
  'https://www.volkswagenprestavby.cz/media/33991/converter-guidelines-the-caddy-en-25-2025_.pdf#page=31 | https://auto.drom.ru/moscow/volkswagen/caddy/904490255.html | https://auto.ru/cars/used/sale/volkswagen/caddy/1129883214-dc5ad6d4/ | https://auto.drom.ru/smolensk/volkswagen/caddy/520907333.html | https://moskva.mbib.ru/volkswagen/caddy/iv/minivan/used/29641961-eed15a | https://auto.ru/cars/used/sale/volkswagen/caddy/1161059297-11d3dd38/ | https://autochoicepskov.ru/cars/detail/5915-volkswagen-caddy-maks-komplektatsiya-7-mest.html | https://krasnodar.mbib.ru/volkswagen/caddy/minivan/used | https://sertauto.ru/sbkts/2025/tc-ru-a-deac6361894 | https://sertauto.ru/sbkts/2025/tc-ru-a-depb0207301'),
 'Renault Scenic MPV 2016-2022 RU':(
  '雷诺 2021 年瑞士目录和 2022 年法国厂册均确认短轴五座为 4406×1866×1653、轴距 2734 mm。法国厂册另列 4634 mm 的 Grand，选码宜看短轴或 Grand，因为 Grand 也有五座。'
  '2021 年图伊马济广告虽然挂短轴目录，卖家写七座 Grand。别尔哥罗德蓝色 1.3 AT、156000 km 在 Auto.ru 标 Scenic，Drom 同车写 Grand，跨站卖家说明为七座。'
  '莫斯科 2021 年 1.3 TCe MT Intens 为白俄罗斯待运，同年两条 Intens 自动在明斯克。俄区证书目录按 Renault RFA 关联 54 个链接，20 份读到出厂年。2021 年有两辆不同 VIN，商业名均简写 Scenic，外廓均长 4635 mm，其中一份轴距为 2804 mm，均判为 Grand。'
  '可定位的 4407 mm 短车身证书出厂年为 2019 或 2020。证书外廓 4407×1866×1645 与 Drom 的短车身配置一致，可用车长复核简写的车型名。俄区 2021–2022 短轴仍待明确实车。',
  'https://cdn.group.renault.com/ren/ch/renault-new-cars/pricelists/202101_14.2_Scenic_A4_DEU.pdf#page=4 | https://autocatalogarchive.com/wp-content/uploads/2022/01/Renault-Scenic-Grand-Scenic-2022-FR.pdf#page=24 | '
  'https://renault.rousseau-auto.com/wp-content/uploads/2021/04/Brochure-Renault-Scenic.pdf#page=36 | https://auto.drom.ru/tuymazy/renault/scenic/294969625.html | '
  'https://auto.drom.ru/moscow/renault/scenic/540919439.html | https://auto.drom.ru/minsk/renault/scenic/831648648.html | https://auto.drom.ru/minsk/renault/scenic/659239134.html | '
  'https://auto.ru/belgorod/cars/renault/2021-year/used/do-1900000/ | https://auto.drom.ru/belgorod/renault/grand_scenic/450345377.html | https://voronezh.mbib.ru/renault/scenic | '
  'https://sertauto.ru/sbkts/2025/tc-ru-a-frpe7703724 | https://sertauto.ru/sbkts/2025/tc-ru-a-frox2014554 | https://sertauto.ru/sbkts/2025/tc-ru-a-frpc9500626 | https://www.drom.ru/catalog/renault/scenic/441639/'),
 'Volkswagen Touran Cross MPV 2010-2015 RU':(
  '2015 年日规 CrossTouran 车型码 DBA-1TCTHW，普通 1.4 使用 1TCTH。乌苏里斯克 2015 年 1.4 140 PS 右舵实车侧面无 Cross 轮拱包边和侧裙，为普通版候选。'
  '本轮从 Drom 现售及归档的 2015 年页面交叉去重，检查了 42 条车档的动力、方向盘、代际和型号。俄区有 PTS 提示的 140 PS 旧代条目多为 Highline 或 Comfortline；没有车型字段可定位到 Cross 的条目。'
  '按俄区证书目录 Volkswagen＋1T 逐份关联 124 个链接，75 份成功读到出厂年，其中 7 份为 2015 年。3 份证书外廓 4527×1829×1659，与现行二代毫米一致；另有 4535×1830×1670 的二代外廓。'
  '2 份 4397×1794×1674 与大众普通 Touran 英规原厂图一致。余下 1 份 CTHC 103 kW 使用普通版 205/55R16，证书外廓为 4488×1794×1638，未见 Cross 型号。日规原厂型录的 Cross 为 4405×1800×1680，使用前 215/50R17、后 235/45R17；2015 年俄区 Cross 仍待证。'
  '另有在乌克兰清关的德国版 2.0 TDI Cross，不能证俄区。保留 2015 Cross 的制造范围，继续查俄区实际进口。',
  'https://www.drom.ru/catalog/volkswagen/touran/2015/ | https://auto.drom.ru/volkswagen/touran/year-2015/ | '
  'https://auto.drom.ru/archive/volkswagen/touran/year-2015/ | https://auto.drom.ru/archive/volkswagen/touran/year-2015/page2/ | '
  'https://auto.drom.ru/ussuriisk/volkswagen/touran/604617133.html | https://auto.drom.ru/habarovsk/volkswagen/touran/635280274.html | '
  'https://auto.ria.com/auto_volkswagen_cross_touran_40603123.html | '
  'https://sertauto.ru/sbkts/2025/tc-ru-a-depa1523093 | https://sertauto.ru/sbkts/2025/tc-ru-a-deoc9116875 | '
  'https://sertauto.ru/sbkts/2025/tc-ru-a-deha9804752 | https://xr793.com/wp-content/uploads/2022/12/2014-VW-Touran-UK.pdf#page=22 | '
  'https://autocatalogarchive.com/wp-content/uploads/2019/07/VW-Touran-2015-JPN.pdf#page=18'),
 'Volkswagen Passat Wagon 2023-2026 RU':(
  '斯柯达和大众斯洛伐克年报确认 B9 Variant 于 2023 年在布拉迪斯拉发量产，大众经销交付自 2024 年第一季度开始。欧盟型式 e1*2018/858*00366*00 的 2023-11-29 首版为 CJ 旅行车，长宽 4917×1849 mm、高 1470–1497 mm、轴距 2841 mm，与当前库值一致。'
  'Drom 普斯科夫和克拉斯诺达尔的 2023 年候选照片均为 B8。莫斯科和乌苏里斯克的 B9 实车均标注 2024 年，奥伦堡归入 B9 旅行车的候选照片为中国市场三厢。保留 2023 生产年，俄区 2023 年制造的 B9 仍缺可核实的实车或铭牌。',
  'https://www.kenteken.tv/etgnummer-variant-uitvoering-details.php?tgknummer=e1%2A2018%2F858%2A00366%2A00&uitvoering=FD7FD7GC004NSON4WEA&variant=ACDXPAX0 | '
  'https://www.skoda-auto.com/_doc/2e83bf34-7532-4df9-be92-4e0842efe6d5#page=41 | '
  'https://sk.volkswagen.sk/content/dam/companies/sk_vw_slovakia/podnik/vyrocne_spravy/Vyrocna_sprava_2023.pdf#page=6 | '
  'https://www.volkswagen-newsroom.com/en/press-releases/configurator-open-pre-sales-of-the-all-new-passat-have-now-started-17924 | '
  'https://auto.drom.ru/pskov/volkswagen/passat/755092913.html | https://auto.drom.ru/krasnodar/volkswagen/passat/759081367.html | '
  'https://auto.drom.ru/moscow/volkswagen/passat/105345602.html | https://auto.drom.ru/ussuriisk/volkswagen/passat/945911046.html | '
  'https://auto.drom.ru/orenburg/volkswagen/passat/154193099.html'),
 'Mazda Proceed Levante L143.7 W64.2 H65.6 SUV 1995-1997 RU':(
  '1995–1997 年俄区均找到三门与五门实车。已核 76 PS 三门 TF31W 和五门 TJ31W。所有现有三门配置同映射 XS，所有五门配置同映射 L；1.6、92 PS 和其他未修原配置的精确毫米仍待匹配。',
  'https://www.goo-net.com/catalog/MAZDA/PROCEED_LEVANTE/model2/ | https://www.drom.ru/catalog/mazda/proceed_levante/specs/dimensions/'),
 'Mitsubishi Pajero iO L144.7 W66.1 H67.3 SUV 1998-2007 RU':(
  '四条日规三门配置按 H66W、H61W、H62W、H67W 和整备质量精确匹配，车高由 1710 改为 1700 mm。'
  '2003 年俄区 PTS 候选为实际 2003 年 9 月制造的出口版，VIN 款年为 2004。日本三门目录止于 2002 年，2004 年尚有通用出口短轴目录，2005 年有欧洲 Pinin 出厂档案。'
  '欧规意大利产 Pinin H67W 2.0 GDI 5MT 三门外廓为 3735×1695×1690，与日规 iO 短车身不同。'
  '西班牙登记税车型表也把 2002–2006 年的 Montero iO 2.0 GDI 三门另列为 95 kW。俄区 2004–2005 年仍缺能锁定本组三门 iO 的单车资料。',
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-PAJERO_IO/ | '
  'https://partsouq.com/catalogs/mitsubishi/vehicle/vin/jmymrh67w2z000118/c122r/ | '
  'https://partsouq.com/catalogs/mitsubishi/vehicle/vin/jmp0nh66w5x008995/cx6r/ | '
  'https://pajero4x4.ru/bbs/phpBB2/viewtopic.php?start=120&t=35338 | '
  'https://www.drom.ru/catalog/mitsubishi/pajero_pinin/220810/ | '
  'https://www.boe.es/boe/dias/2019/12/31/pdfs/BOE-A-2019-18749.pdf#page=530'),
 'Mitsubishi Pajero iO L156.5 W66.1 H67.3 SUV 1998-2007 RU':(
  '日规五门 H76W MPI 116 PS 的车高为 1700 mm，160 PS TR 涡轮 4AT 有 1690 与 1715 mm 两种。'
  '源目录整备质量与日本工厂目录不同，按五门、功率、传动及涡轮型式修复外廓，分别保留原整备质量和两种 TR 车高。',
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-PAJERO_IO/200404/10019474/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-PAJERO_IO/200007/4006648/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-PAJERO_IO/200501/10025367/'),
 'Daihatsu Rocky L145.9 W64.4 H67.9 SUV 1989-1998 RU':(
  '源尺寸组共用 3705×1635×1725 mm。大发原厂目录和 FIA 文件确认这是日规 F300S 1.6 的一项外廓，同一底盘还见宽 1580 mm 或长 3825 mm 的版本。'
  '本组的 2.0 汽油与 2.8 柴油需要另按出口 Rocky 的 F7/F8 底盘、短长轴和车顶匹配。日本市场的 F300S Rocky 与欧洲出口名 Feroza 是同一系，欧规 Rocky 名称则另用于 F7/F8。待查俄区在册车型的铭牌与车身，不能凭车名合并。',
  'https://u-catch.daihatsu.co.jp/catalog/ROCKY/GRADE__5002150/ | '
  'https://toyota.jp/ucar/catalog/brand-DAIHATSU/car-ROCKY/199203/5002263/ | '
  'https://toyota.jp/ucar/catalog/brand-DAIHATSU/car-ROCKY/199203/5002260/ | '
  'https://historicdb.fia.com/sites/default/files/car_attachment/1589598001/homologation_form_number_1019_group_t1.pdf#page=23'),
 'Maruti Gypsy L137.6 W58.9 H55.3 SUV 1983-2019 RU':(
  '已按两份原厂册修复 1.0 45 hp 四挡。1988 年 MG410 窄轮距硬顶是 4010×1460×1880 mm、软顶高 1910 mm；1999 年同发动机的 2375 mm 轴距宽轮距版为 4010×1540，硬顶高 1845、软顶高 1875 mm。'
  '00 两边 1.0 均写 730 kg，与原册窄版 950/915 kg 及宽版 1000/965 kg 不符。'
  '1996 年 MG413W 同期试车与厂方工程师访谈列 60 bhp 化油器，另有目录把 1000 kg 的 66 hp 列为喷射、长 4100 mm。'
  '66 hp 的外廓待按出口认证和软硬顶定位。俄区整车及年份仍缺证。',
  'https://samurai.autowp.ru/sources/brochures/in/1988-06_gypsy-mg410_brochure_CP-M/index.html | '
  'https://samurai.autowp.ru/sources/brochures/in/1999-07_gypsy-e-king_brochure_LE-GY-01/index.html | '
  'https://www.scribd.com/document/458380894/The-King-and-The-Classic-Auto-India-August-1996 | '
  'https://www.auto-data.net/en/maruti-gypsy-1.3-i-gypsy-king-66hp-10836'),
 'Volkswagen Transporter MPV 2003-2009 RU':(
  '俄区可找到 2003 年短轴乘用 T5，但当前 A0 的 2176 mm 是中高顶规格。大众车身手册将普通顶和中高顶分列，'
  '同是短轴、同是 T5 的公告不能互相替代；当前候选未明确车顶高度。',
  'https://auto.ru/cars/used/sale/volkswagen/transporter/1133127958-52136895/ | '
  'https://blog.le-parnass.com/catalogue_pdf/2009-09_transporter.pdf#page=31 | '
  'https://storage.customized-solution.com/csp-public/content/Technische-Informationen/Transporter/Transporter_2009-2015/Body_builder_guidelines_Transporter_EN_11-2014.pdf#page=35'),
 'Skoda Superb Liftback 2023-2026 RU':(
  '沃罗涅日经销商 47,256 km 的 2024 年黑色车曾被平台标作 IV，车辆实拍见旧款车标、分段式下部进气口和第三代改款前脸。四代 2024 年俄区实车仍待核。',
  'https://quto.ru/inventory/voronegskayaoblast/skoda/superb/iv/15894095 | '
  'https://www.skoda-storyboard.com/en/press-kits/all-new-skoda-superb-world-premiere-press-kit/exterior-new-modern-solid-design-elements-improved-aerodynamics-and-sculptural-design/'),
 'Audi A5 Sportback Liftback 2019-2025 RU':(
  '一汽奥迪原厂中国 2025 款 F5 典藏版列 4765×1843×1353/1359 mm（满载），不能直接作为通用 A0 空载尺寸。'
  '德国 Audi 2025 款订单表仍列 204 PS 四驱 F5FAZY/F5FBZY/F5FCZY。鄂木斯克同动力 F5 候选在车型列表标为代订，缺俄区实车及出厂年月。'
  '喀山广告文字写 F5，但实拍为 B10 前脸和齐平式门把手；希姆基及萨马拉 Royaleks 5549 km 的车均由 F5 改标 B10，未用于 F5 年份取证。',
  'https://www.audi.cn/content/dam/OneWeb/faw_vw/pdf/2025/a5_new/A5_sportback_%E8%BD%A6%E5%9E%8B%E6%8A%98%E9%A1%B5.pdf#page=5 | '
  'https://www.audi.de/dam/nemo/models/misc/pdf/my-2025/preislisten/preisliste_a5-sportback.pdf#page=8 | '
  'https://auto.ru/cars/used/sale/audi/a5/1134034315-c73bfed3/ | https://auto.ru/cars/audi/a5-sportback/2025-year/all/ | '
  'https://kazan.mbib.ru/audi/a5/liftback/used/29570885-b81635 | https://cars.avtocod.ru/avto-s-probegom/audi/a5-5600121.html | '
  'https://auto.ru/cars/used/sale/audi/a5/1161150349-33335b49/'),
 'Porsche 911 Coupe 2024-2026 RU':(
  '保时捷将 992.2 Carrera 的 4542 mm 和 GTS 的 4553 mm 分列。RU 无版本记录使用 4553 mm，基础 Carrera 实车已核，'
  '不能据此统一该组配置。两种车长均超过当前 3M 对应的原始尺码车长上限，待按原配置核定三维。',
  'https://newsroom.porsche.com/en/press-kits/911/Exterior--design-and-body.html | '
  'https://download.newsroom.porsche.com/dam/jcr%3A7f3751ae-477c-48a5-b087-31f4fde1c124/pag-911-carrera-en.pdf.PDF#page=3'),
 'Toyota Land Cruiser L196.7 W73.6 H81.5 SUV 1984-2007 RU':(
  '同一个来源组的 18 条五门配置被写成 4995×1870×2070 mm，车型库同时给了 2980 mm 轴距。丰田 2007 年澳洲原厂册明确将 2980 mm 分给 Troop Carrier，五门 76 Wagon 列 2730 mm，另外有各自的长宽高。1998 年 4995 mm 见于 75 Troop Carrier 的原厂目录，与泛用的五门尺寸标签冲突。俄区有 2007 年 HZJ76，但车身身份不能用于确认该组毫米。后续需按原始底盘及配置匹配。',
  'https://xr793.com/wp-content/uploads/2023/10/2007-Toyota-Land-Cruiser-70-AUS.pdf#page=5 | '
  'https://xr793.com/wp-content/uploads/2024/03/1998-Toyota-Land-Cruiser-70-Series-AUS.pdf#page=10 | '
  'https://global.toyota/en/mobility/toyota-brand/features/landcruiser/history/evolution/heavy-duty.html | '
  'https://auto.ru/cars/used/sale/toyota/land_cruiser/1120654386-0e4d15f2/'),
 'Toyota Lite Ace MPV 1996-2007 RU':(
  '丰田 1996 年同期推出 Lite Ace 商用厢式车和 Lite Ace Noah。米努辛斯克有 1999 年普通 Lite Ace 1.8 AT、PTS 参数一致，'
  '新西伯利亚和伊尔库茨克也有同期货厢车候选。原始组把每个配置都记为 4475×1695×1935 mm，'
  '独立规格可查到同长度和宽度的 1870 mm 与 1950 mm 车顶。按当前 A0 试算，1870 mm 是 2XXL，1935 或 1950 mm 是 5M。'
  '实车记录支持两种车型身份，需再核车顶与配置的对应关系，不能直接给货厢版本统一尺码。',
  'https://global.toyota/en/newsroom/toyota/25714266.html | '
  'https://auto.drom.ru/minusinsk/toyota/lite_ace/349514455.html | '
  'https://auto.drom.ru/novosibirsk/toyota/lite_ace/684074239.html | '
  'https://auto.drom.ru/irkutsk/toyota/lite_ace/124958498.html | '
  'https://www.drom.ru/catalog/toyota/lite_ace/57304/ | '
  'https://www.goo-net.com/catalog/TOYOTA/LITEACE_VAN/100330/'),
 'Mitsubishi Lancer Cedia Sedan 2000-2007 RU':(
  '日本目录 28 条四门配置确认，1.5 四驱为 4360×1695×1435；1.5 100 PS 前驱另有 4370 mm 的 Touring/Sport Edition。'
  '1.8 130 PS 的 GH/TA-CS5A 前驱 1170 kg 为 4480×1695×1430，四驱为 4480×1695×1435，已按配置重算。'
  '新西伯利亚车主的 2000 年 1.8 CVT SE-R 照片与 GH-CS5A 三厢相符。2003 年克拉斯诺亚尔斯克和阿穆尔河畔共青城候选的挂牌动力与 PTS 不符，克拉斯诺达尔候选的挂牌年份与 PTS 不符。2003 年同配置须另查。',
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER_CEDIA/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER_CEDIA/200105/4007368/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER_CEDIA/200105/4007373/ | https://www.drom.ru/reviews/mitsubishi/lancer_cedia/51479/ | '
  'https://auto.drom.ru/krasnoyarsk/mitsubishi/lancer_cedia/512589010.html | https://auto.drom.ru/komsomolsk/mitsubishi/lancer_cedia/432911260.html | '
  'https://auto.drom.ru/krasnodar/mitsubishi/lancer_cedia/754496046.html'),
 'Mitsubishi Lancer Sedan 2000-2007 RU':(
  '2007 年俄区有 Lancer IX CS3A 与 Lancer X CY 实车。俄规 2007 年 CS3A Invite 为 4535×1715×1445。'
  'Mitsubishi 俄语 2005 手册列短版 4480×1695（CS9A 2.0 MT 车高 1415，已修），俄区 2005–2008 型式证书另记短三厢 4470×1695、'
  '高 1415–1445；证书有效期不能代替实际生产年份。澳规原厂 2006 型录确有 4470×1695×1430 的 ES/LS 三厢，'
  '同一型录 VR-X 三厢长 4535 mm；尚缺能对应澳规短车身或其他短车身的俄区实车。另有一辆早车身广告标题和车主描述分写 2005 与 2006。'
  '2007 年基洛夫有 Gulf 1.3 AT 75 hp，资料与 PTS 一致，但实拍是后期蜂窝格栅与保险杠；不能用早期 CS1A 欧规手册去证明这辆车长 4480 mm。'
  '档案归入早期组的达戈梅斯 2006 年 1.6 AT、顿河畔罗斯托夫 2006 年 1.6 MT 和莫斯科 2007 年 1.6 MT，实拍同样为后期蜂窝格栅及单宽下进气口，目录标签不足以确认短版外廓。'
  '希腊三菱 2007 价目表仍列 CS1ASNJEL6，同代代号在两个外观阶段有延用可能，价目不能独立证明俄区实车车身和生产年。'
  '日本 CS2A 1.5 MX-E 在 2005 年 12 月至 2008 年 5 月的明确规格是 4535×1695×1430 mm。'
  '源表 1.5 CVT 100 PS、1130 kg 对应日规 TA-CS2A Lancer Cedia Extra 四门直喷版，目录外廓 4360×1695×1430，车型期 2001 年 5 月至 2003 年 2 月。'
  '源表 1.5 CVT 90 PS、1110 kg 也能与 Cedia 的 LA-CS2A MX/MX-E 前驱四门匹配，厂表 4360×1695×1430；2003 年后 Lancer 的 90 PS 前驱 CVT 档列 1130 kg。'
  '源库 Cedia 组已经有同名 100 PS CVT 四门，尺寸同厂表但源整备质量为空；普通 Lancer 组的同配置不能用来证明 2006–2007 年短车身，待核对配置身份承接。'
  '俄区拍卖成交文件提供 CS2A-0802861 与 PTS，三菱 EPC 按车架号查到 2005 年 7 月制造、日规四门 MX-E 前驱 CVT，'
  '同期目录的 1130 kg 车型为 4470×1695×1430，确认 2005 年另有日规短车身进口。'
  '同一代目录的 4470 mm 条目含其他生产时段，不能泛用于 2006–2007；日本广岛 2007 年 CS2A 拍卖记录也不能证明俄区在册实车。'
  '俄区两条 2006 年官方拍卖三厢车按完整 VIN 查到 4 月、9 月出厂，均为欧洲 CS3A SNJEL6 1.6 5MT。'
  '复看两份拍卖册的正面照片，两车均有后期前格栅与单宽下进气口，后一辆照片上的车牌亦与拍卖单一致。'
  '与三菱 2006 年车身手册的后期外观和 4535×1715×1445 对应，这两辆不再作为 4470–4480 mm 短车身候选。'
  '欧洲 SNJEL6 的前保险杠总成图按 2005 年 7 月上旬划段，后段通用目录仍同时列 6400B378 和 MN161297 系列，缺 VIN 级单件适用信息。'
  '芬兰登记资料可证 4480 mm 的 CS9A 2.0 MT Intense 至少在 2006 年已上牌；俄区同名车型仍须核对生产型式，不能单凭 Intense 名称或 CS9A 代码确定尺寸。'
  '原厂 2006 年车身手册在 4535 mm 改款三厢中仍列 CS9A SNHML6，因此同一型号后缀也不能单独判短身。俄区 2007 年 2.0 MT Intense 实车对应 4535×1715×1435，不能作为短身证据。'
  '2007 年哈巴罗夫斯克日规 1.5 CVT 四驱有俄区 PTS，匹配该时期 DBA-CS2A 90 PS 四驱的 4535×1695×1435 mm。'
  '批量按日本目录核实 1100 kg 手动、1130 kg CVT 前驱、1210 kg CVT 四驱和 1200 kg 的 1.8 CVT。源组的日规短车身为 4470 mm；2005 年 12 月起 1.5 同配置为 4535 mm，已按动力、传动、整备质量写入毫米。'
  '三菱 2005 年 10 月售后增补说明单列俄区 1295 kg CS9A SRHML6 2.0 4AT 外廓 4535×1715×1415，已修正。'
  '后期组的日规 1.5 90 PS 配置也已按日本目录纠正外廓，前驱手动和 CVT 为 4535×1695×1430，四驱 CVT 为 4535×1695×1435，仍对应在售 3XL。'
  '按 Drom 2006–2007 早期 IX 分类批量复看实拍，其中多数为旅行车，含误归入 1.6 三厢的柳别尔齐车辆；该列表不能作为 4480 mm 三厢的证据。'
  'ADAC 转列厂家数据，德国 1.6 MT Comfort 三厢（10.2003–05.2006）为 4480×1695×1445。欧规右舵 CS1A 原厂零件目录把前保险杠与格栅拆成 2005 年 6 月下旬以前和 7 月上旬起两段，可用车型和生产期定位，不能把这个市场的断点直接套到所有进口版。'
  '俄区经销商在 2005 年 10 月已开始销售 2006 年款改款。2006 年沃罗涅日 1.3 MT 出租车和库尔塔耶沃芬兰进口 1.6 MT 的实拍均见后期前脸；2007 年沃斯克列先斯克 1.3 MT Invite 82 PS 对应 4535×1715×1445，布良斯克同配置候选的首图仅为内饰。'
  '俄区《5 Колесо》2006 年 4 月同期试驾描述了改款的菱形格栅，随文 1.6 MT 98 PS 规格表列 4480×1695×1446 mm，和改款车身手册有出入。文章未注明试驾车出厂年月、VIN 或外廓测量依据，因此保留为短尺寸候选。'
  '源组 TA-CS5A 1.8 AT 165 PS、1280 kg 已按日规四门修为 4595×1695×1415；2005 年 12 月后的 1270 kg 同名四门为 4535×1695×1415。海参崴 2006 年标注 Ralliart 的候选实为旅行车且仅有车身和发动机报关单。'
  '2007 年 2 月海湾版 CS3A 1.6 CVT 能从零件目录锁定制造期及市场。俄区 2007 年的 1.3 AT 海湾候选动力不同，仍需独立对应其前后保险杠或型式证书。'
  '雷宾斯克 2006 年 1.5 MT 91 hp 车已清关，有 PTS 副本。平台泛用配置页写 4480 mm，照片显示竖条格栅，广告标左舵、公开车架号前三位 JMB。'
  '日本 MLIT 目录的 4G15、1468 cc、5MT 和 1100–1110 kg 与平台通用动力参数接近，但 2006 年日规右舵 DBA-CS2A 对应 4535×1695×1430，仍需该左舵车的市场代码或登记外廓。'
  '源目录 2.4 MT/AT 162 hp、1330 kg 统一抄 4480 mm。三菱加拿大 2005 型录将 2378 cc、162 SAE hp 的 5MT/4AT 四门归为 Ralliart；'
  '美国 2006 原厂型录外廓 180.5×66.8×53.7 in，已折为 4585×1697×1364 mm。俄区同年 CS7A 四门实车仍缺证。'
  '圣彼得堡 Прагматика 的 2007 年 1.6 AT 98 hp 四门车（档 403408，VIN JMBSRCS3A7U022277）已清关。经销商正面和侧前实拍可见改款蜂窝格栅与单宽下进气口；该车归后期外观证据，不能支持早期 4470–4480 mm 三厢。'
  '2006–2007 年待补可将短车身与俄区实车同时锁定的出厂型式、前后保险杠编号或登记外廓。',
  'https://driff.ru/auto/mitsubishi/lancer/403408-prodam-mitsubishi-lancer-benzin-2007-god-serebristyy-423000-rubley-sankt-peterburg.html | '
  'https://driff.ru/img/2026-11/1200x820-403408_2.jpg | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER_CEDIA/200105/4007365/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER_CEDIA/200105/4007362/ | '
  'https://importarchive.com/brochures/mitsubishi/mitsubishilancer2006_02/mitsubishilancer2006_02_020.jpg | '
  'https://www.fabrikant.ru/v2/trades/auction-new/journal/BODUM0tWtwYiCrzbJ0iRzg/qsbmVH6kiRl61Ip6qtP1Vw#page=1 | '
  'https://www.megazip.net/search?q=CS2A-0802861 | https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER/200501/10025923/ | '
  'https://www.autokonfiskat.org/print-form/lots/256355#page=3 | https://www.megazip.net/search?q=JMBSNCS3A6U024883 | '
  'https://www.autokonfiskat.org/print-form/lots/228468#page=3 | https://www.megazip.net/search?q=JMBSNCS3A7U009226 | '
  'https://www.megazip.net/zapchasti-dlya-avtomobilej/mitsubishi/lancer-4379/cs3a-10527/snjel6-165598/front-bumper-support-1886219 | '
  'https://auto.drom.ru/moscow/mitsubishi/lancer/630394297.html | '
  'https://www.drom.ru/catalog/mitsubishi/lancer/11935/ | https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER/200512/10030906/ | '
  'https://auto.drom.ru/vladivostok/mitsubishi/lancer/788418586.html | https://partsouq.com/catalogs/mitsubishi/vehicle/vin/jmystcs3a7u732507/c14kj/ | '
  'https://auto.ru/cars/used/sale/mitsubishi/lancer/1131777600-6193bbbd/ | https://auto.ru/catalog/cars/mitsubishi/lancer/2334567/7772063/specifications/7772063__8297226/ | '
  'https://auto.drom.ru/habarovsk/mitsubishi/lancer/359487209.html | https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER/200512/10030897/ | '
  'https://manualmachine.com/mitsubishi/lancer2006/3868141-user-manual/ | https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-LANCER/200302/10003089/ | '
  'https://www.mlit.go.jp/common/000037052.pdf#page=11 | https://www.drom.ru/catalog/mitsubishi/lancer/54557/ | '
  'https://www.centuryu.com/uploads/1/4/4/6/144698822/2005_mi_cars.pdf#page=7 | https://www.drom.ru/catalog/mitsubishi/lancer/202207/ | '
  'https://www.auto123.com/en/news/2005-mitsubishi-lancer-ralliart-road-test/28847/?page=8 | '
  'https://auto.drom.ru/lyubertsy/mitsubishi/lancer/394356955.html | '
  'https://www.drom.ru/catalog/mitsubishi/lancer/164368/ | '
  'https://www.ajoneuvodata.fi/532/auton-tiedot/471085.html | '
  'https://autoportal.ua/ru/newcars/mitsubishi-lancer/test-drives/3594.html | '
  'https://zinref.ru/avtomobili/Mitsubishi/201_010_00_Mitsubishi_Lancer_2006_year_manual_english/001.htm | '
  'https://www.drom.ru/catalog/mitsubishi/lancer/217549/ | https://auto.drom.ru/simferopol/mitsubishi/lancer/522232214.html | '
  'https://mmc-manuals.ru/manuals/lancer_ix/maintenance/Lancer_MY2005_Workshop_Manual_rus/WM/GR00000800-00.pdf#page=20 | '
  'https://xr793.com/wp-content/uploads/2023/04/2006-Mitsubishi-Lancer-AUS.pdf#page=20 | '
  'https://ruscoc.ru/ru/home/mitsubishi-lancer-lancer-wagon-cs0-sertifikat-ross-jp-mt02-e04342/%D0%A0%D0%9E%D0%A1%D0%A1%20jp.MT02.E04342.pdf#page=2 | '
  'https://auto.drom.ru/moscow/mitsubishi/lancer/794290489.html | '
  'https://auto.drom.ru/kirov/mitsubishi/lancer/631871608.html | '
  'https://auto.ru/cars/used/sale/mitsubishi/lancer/1161001240-7ea9d68c/ | '
  'https://auto.ru/cars/used/sale/mitsubishi/lancer/1160965872-5efdaffb/ | '
  'https://auto.ru/cars/used/sale/mitsubishi/lancer/1160403617-6f9033d0/ | '
  'https://avtomarket.ru/testdrives/Mitsubishi/Lancer/_pervyj_shag_/ | '
  'https://www.mitsubishi-motors.gr/images/user/PRICE_LISTS/%CE%A4%CE%99%CE%9C%CE%9F%CE%9A%CE%91%CE%A4%CE%91%CE%9B%CE%9F%CE%93%CE%9F%CE%A3%20%CE%9B%CE%A4%CE%A0%CE%A6%20%CE%9C%CE%9C%202007.pdf#page=1 | '
  'https://www.drom.ru/catalog/mitsubishi/lancer/54556/ | https://www.drom.ru/catalog/mitsubishi/lancer/g_2005_347/ | '
  'https://www.drom.ru/world/japan/mitsubishi/lancer/1354586/ | '
  'https://www.adac.de/rund-ums-fahrzeug/autokatalog/marken-modelle/mitsubishi/lancer/7generation/996194/ | '
  'https://www.megazip.net/zapchasti-dlya-avtomobilej/mitsubishi/lancer-4379/cs1a-10789/snjer6-165597 | '
  'https://www.sostav.ru/news/2005/11/11/64/ | https://www.drom.ru/reviews/mitsubishi/lancer/11199/ | '
  'https://auto.ru/cars/used/sale/mitsubishi/lancer/1160883803-64a43d2b/ | '
  'https://auto.drom.ru/voskresensk/mitsubishi/lancer/373400090.html | https://www.drom.ru/catalog/mitsubishi/lancer/217550/ | '
  'https://auto.drom.ru/bryansk/mitsubishi/lancer/645309408.html'),
 'GAC GS8 Traveller SUV 2021-2026 RU':(
  '俄区厂家尺寸图明确汽油 Traveller 为 5110×1976×1780，普通二代为 4980×1950×1780，轴距均为 2920 mm；两款原厂外廓均与现行库值一致。'
  '2023 年候选包括喀山经销商缓存的 5110 mm 汽油 GX Traveller，当前原地址已跳转回库存总页。'
  '中国智能汽车指数公开报告中，同一 VIN 车型段 LMGJU3G88P1016 的邻近样本是 2023 年普通 GS8 GAC6501JDA6D，喀山车缺实拍或铭牌，不能仅凭库存标题确认。'
  '伏尔加格勒经销商同一辆 29,794 km 车辆的前后实拍为普通 GS8 前脸与无外挂箱的尾门，'
  '支持 Car.ms 的 GT 标注，排除 Drom 列表的 Traveller 标注。2024 年 12 月俄区认证列汽油 Traveller 为 GAC6511JDA6D，普通 GS8 为 GAC6501JDA6B。广汽 2023 年报所列 10 月上市的旅行 SUV 是 ES9 新能源车型。'
  '广汽英文车主手册印记为 2024 年 9 月，与俄区认证使用相同的 GAC6511JDA6D 型号，并给出 Traveller 5110 mm 车长。它确认该型号当时已见于原厂家资料，俄区 2023 年出厂实车仍需单车证据。'
  '批量核对俄区召回清单 16944 个唯一 VIN，第 10 位为 P 的有 5595 个（LMGJU3G5 860 个、LMGJU3G8 4735 个）。清单未列配置，不能把车型年 P 或 LMGJU3G8 前缀直接归给 Traveller。喀山候选 VIN 未列入此次召回，仍需实车铭牌、整车登记或照片。'
  '中国经销商 2023 年实拍确认该外观当年已经出现，俄区 2023 年仍缺能核实车身型号的实车档案。',
  'https://dialog-auto.ru/cars/new/auto-lmgju3g88p1016905/ | '
  'https://www.autoindex.org.cn/upload/default/20240325/3bf3cf880928a7262bc4bdb2c3578edb.pdf#page=2 | '
  'https://auto.drom.ru/chernomorskiy/gac/year-2023/suv/all/page2/?neighborhood=1&unsold=1 | '
  'https://car.ms/listings/1133402707/ | https://volgograd.mbib.ru/gac/gs8/suv/used/29370185-2e2182 | '
  'https://gac.ru/media-link/gs8-brochure#page=10 | https://gac.ru/news/gac-obuyavlyaet-cenu-cpecialnoj-versii-krossovera-gs8nbsptraveller | '
  'https://www.manualslib.com/manual/4118199/Gac-Motor-Gs8-2025.html | https://en.gacmotorsaudi.com/pdfs/gs8_2026_user_eng_manual.pdf#page=244 | '
  'https://gac.ru/news/realizaciya-otzyvnoj-kampanii-dlya-nekotoryh-avtomobilej-gac-gs8 | '
  'https://api.rbsmi.ru/attachments/779180768a2a7f620d2621f63c9bd8ff2276d297/store/2cfc1974b422a658648d678bddd15f1fef2ec2028bdffb1497cbba883099/gac-gs8.pdf | '
  'https://auto.drom.ru/moscow/gac/gs8/580227426.html | https://auto.ifeng.com/c/8QaJnw7aSP3 | '
  'https://xn----7sbhaldrafo0catmhegeecb4a9nme.xn--p1acf/document/eaes-ru-s-cnml26v0084824/ | '
  'https://static.cninfo.com.cn/finalpage/2024-03-29/1219444071.PDF#page=31'),
 'Mitsubishi Delica Van MPV 1994-2007 RU':(
  '1999 年开始的马自达供货 SK 系短轴 Van，1.8 MT 90 PS 已对到 GC-SK82VM，1250 kg、2220 mm 轴距，修正为 4285×1630×1850。'
  '新增五条配置的外廓按日规底盘和整备质量重算。SK82VM 与 SKF2VM 两条后驱手动普通顶在 2005 年 11 月改款前后分别宽 1630 和 1635 mm。'
  'SK82MM 1.8 95 PS 四驱 1460 kg 的手动挡可核 1865 和 1985 mm 两种高度，自动挡同质量可核 1985 mm。79 PS 后驱 2.2 手动的 SK22VM 标准地板及低平地板分别高 1850 和 1860 mm。'
  '俄区 2000 年有 1.8 MT 普通顶车主档，2001 年有 2.2 四驱 Van，2002–2003 年有 1.8 后驱 Van。2000 年的 2.2 R2 后驱自动档仍缺车身号。四个 102 PS 配置实际对应 2010 年起的 SKP2，其余质量或车顶未能匹配的自动挡保留待核。',
  'https://www.drom.ru/catalog/lcv/mitsubishi/delica_van/51304/ | https://www.drom.ru/catalog/lcv/mitsubishi/delica_van/g_1999_1132/ | '
  'https://car.rakuten.co.jp/maker/mitsubishi/delica-van/fmc284757/ | https://www.drom.ru/catalog/lcv/mitsubishi/delica_van/51250/ | '
  'https://www.drom.ru/catalog/lcv/mitsubishi/delica_van/51201/ | https://www.drom.ru/reviews/mazda/bongo/34857/ | '
  'https://www.goo-net.com/catalog/MITSUBISHI/DELICA_VAN/847160/'),
 'Mitsubishi Delica MPV 1994-2007 RU':(
  '4595×1695×1950 对应 1994 年起的部分 Space Gear 高顶，轴距 2800 mm。1997 年改款后车长规格不同。'
  '三条重叠期可定位的日规配置已修复。GF-PC4W 2.4 145 PS 手动 1610 kg 是 5055 mm 长轴高顶，E/GF-PA4W 2.4 145 PS 自动 1660 kg 有两种标准轴车顶，'
  'KD-PD8W 和 KH-PE8W 2.8 柴油 140 PS 四驱自动 2050 kg 分别为 1965、2060 mm。另按目录年份确认 E-PD4W 2.4 145 PS 四驱自动 1860 kg 两种高度分见 1994 年和 1996 年资料，属于 1999 年 Van 上市前的候选。'
  '源组中 SK 系 1.8 和 2.2 柴油的归属待核，3.0 及其他 Space Gear 动力需继续匹配重量、轴距和车顶。',
  'https://www.drom.ru/catalog/mitsubishi/delica/105438/ | https://www.drom.ru/catalog/mitsubishi/delica/g_1997_308/ | '
  'https://www.drom.ru/catalog/lcv/mitsubishi/delica_van/g_1999_1132/ | https://www.drom.ru/catalog/mitsubishi/delica/105419/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-DELICA_SPACE_GEAR/199906/4003446/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-DELICA_SPACE_GEAR/199906/4003442/ | '
  'https://gazoo.com/catalog/maker/MITSUBISHI/DELICA_SPACE_GEAR/199405/4007573/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-DELICA_SPACE_GEAR/199405/4004616/ | '
  'https://toyota.jp/ucar/catalog/brand-MITSUBISHI/car-DELICA_SPACE_GEAR/199606/4004638/'),
 'Mercedes-Benz Vito L1 MPV 2003-2010 RU':(
  'Mercedes-Benz 2008 年厂表对标准顶乘用 Kombi 的 111 CDI 109 PS、115 CDI 150 PS 四驱给出车高约加 67 mm。L1 两驱 1875 mm、四驱名义 1942 mm。该规格不覆盖 Mixto 及货转客，俄区逐年存在另按证据。',
  'https://de.scribd.com/document/355838358/Vito-Kombi-Datenblatt-de-COM-09-2008-j | https://www.drom.ru/catalog/mercedes-benz/vito/g_2003_9838/'),
 'Mercedes-Benz Vito L2 MPV 2003-2010 RU':(
  '标准顶乘用版 L2 两驱 1875 mm、四驱名义 1942 mm，按原厂 Kombi 车身和驱动区分。俄区逐年存在另按证据。',
  'https://de.scribd.com/document/355838358/Vito-Kombi-Datenblatt-de-COM-09-2008-j | https://www.drom.ru/catalog/mercedes-benz/vito/g_2003_9838/'),
 'Mercedes-Benz Vito L3 MPV 2003-2010 RU':(
  '原厂标准顶四驱名义高度 1939 mm，且俄区有 2008 年 111 CDI AT 4X4 L3。两驱源组的 1903 mm 和标准顶厂表 1872 mm 仍须核具体配置和车顶。',
  'https://de.scribd.com/document/355838358/Vito-Kombi-Datenblatt-de-COM-09-2008-j | https://auto.drom.ru/krasnodar/mercedes-benz/vito/113533109.html'),
 'Mercedes-Benz Vito L1 MPV 2010-2014 RU':(
  '俄规 W639 改款 4763×1901×1875 两驱匹配原始 2XXL，在售 2L；1942 mm 四驱匹配原始 5M，在售 2XXL。源组共用车高的四驱与两驱配置须分别核对。',
  'https://www.drom.ru/catalog/mercedes-benz/vito/specs/dimensions/'),
 'Mercedes-Benz Vito L2 MPV 2010-2014 RU':(
  '俄规 W639 改款 5008×1901×1875 两驱和 1942 mm 四驱的原始尺码分别为 5L 和 5XL，在售均为 2XXL。须按具体 4x4 动力、传动和乘用身份核实毫米。',
  'https://www.drom.ru/catalog/mercedes-benz/vito/specs/dimensions/'),
 'Toyota Town Ace MPV 1996-2007 RU':(
  '2000、2001 年已证商用 Town Ace 和乘用 Noah 均有俄区进口车。Drom 日规 Town Ace 的 4435×1695×1870 对应改款前普通顶。'
  '1999 年目录的 KR42V 1.8 82 PS 后驱长 4475 mm，普通顶为 1870 mm，高顶为 1950 mm。手动和自动两条均已按整备质量和原始配置补齐两种外廓。俄区赤塔两辆实拍可辨普通顶，其中 2001 年车另有外接行李架。'
  '这两条按原厂车顶选码，普通顶为在售 2L，高顶为 2XXL。'
  '3C-E 79 PS 柴油四条已按 CR42V 后驱 1340/1350 kg 和 CR52V 四驱 1460/1470 kg 核实，原 4435 mm 更正为 4475 mm，保留各驱动的普通顶和高顶。GK-KR52V 汽油四驱由 2004-12 起，不能用于 2000–2001 年选码。'
  '俄区 2000 年两辆柴油候选的车架为 CM7/CM8，分别为冷藏改装和栏板卡车，尚缺同期 CR42V、CR52V 封闭 Van 对应车顶的实车。',
  'https://www.gtnet.co.jp/catalog_etc/00100_09100/199912_2.html | https://www.gtnet.co.jp/catalog_etc/00100_09100/199912_09109.html | '
  'https://www.drom.ru/catalog/toyota/town_ace/specs/dimensions/ | https://www.drom.ru/catalog/toyota/town_ace/57066/ | https://www.drom.ru/catalog/toyota/town_ace/57070/ | '
  'https://www.goo-net.com/catalog/TOYOTA/TOWNACE_VAN/ | https://www.advicsaftermarket.co.jp/pdf/PADDEST200331.pdf#page=28 | '
  'https://auto.drom.ru/spec/moscow/toyota/town-ace/truck/isothermal/351571698.html | https://auto.drom.ru/spec/tulun/toyota/town-ace-truck/truck/flatbed/900089145.html'),
 'Toyota Town Ace Noah MPV 1996-2007 RU':(
  'Toyota GAZOO 的 Noah 分驱动和车顶。Drom 中 4435×1695×1935 是改款前部分高顶规格，1998 年底改款有 4475×1695×1935，也有低于 1935 的普通顶及其他 4WD 高度。'
  '原厂结构化档案已确认 3C-TE 94 PS 的两条自动配置。KH-CR40G 后驱与 KH-CR50G 四驱各按普通顶、高顶和两款 Tourer 写回不同外廓。'
  '已核四驱各版本都为在售 2XXL；已核后驱中 4475×1695×1865 普通车身为 2L，高顶与 Field Tourer、Road Tourer 为 2XXL。'
  '乌索利耶西伯利亚 2000 年 94 PS 自动四驱有 PTS，照片可作为普通顶参考。3S-FE 130 PS 自动按 SR40G 后驱 1460 kg 和 SR50G 四驱 1560 kg 更新。俄区 2000 年阿巴坎 SR40G Royal Lounge 高顶和克拉斯诺亚尔斯克 SR40G Road Tourer 均与 PTS 一致。2001 年卡缅纳奥比有同型后驱 Royal Lounge，新西伯利亚有 SR50G 四驱 Royal Lounge，车顶按自身等级确认。'
  '丰田 EPC 651150 的 16 条 3C-TE 四门车型均为自动，手动至 1998 年底只见 3C-T。源标 94 PS 手动的两条按 1450/1580 kg 匹配后期 LD 自动档普通顶，分别重算 4475×1695×1865 和 4475×1695×1900，保留原标签供追溯。丰田目录中的 2.0 130 PS 后驱手动 1260 kg 与原 4435×1695×1935 mm 一致，原厂型式 E-SR40G SW 高顶，已查到的是改款前版本。',
  'https://electronicpartscatalogue.com/en/toyota/catalog/JP/651150 | https://www.drom.ru/catalog/toyota/town_ace_noah/29674/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/ | https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/199812/1006516/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/200012/1000042/ | https://www.drom.ru/catalog/toyota/town_ace_noah/specs/dimensions/ | '
  'https://auto.drom.ru/usoliye-sibirskoe/toyota/town_ace_noah/181407008.html | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/199610/1006509/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/199812/1006494/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/200005/1007728/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-TOWNACE_NOAH/200105/1010891/ | '
  'https://auto.drom.ru/abakan/toyota/town_ace_noah/303956072.html | https://auto.drom.ru/krasnoyarsk/toyota/town_ace_noah/684226389.html | '
  'https://auto.drom.ru/kamen-na-obi/toyota/town_ace_noah/859152936.html | https://auto.drom.ru/novosibirsk/toyota/town_ace_noah/401484109.html'),
 'Lada (ВАЗ) 2110 Консул Sedan 1995-2014 RU':(
  'Drom 的 4950×1700×1440 截至 2004，Auto.ru 同引 4950 和 3142 轴距。2005 年 АвтоВАЗ 融资备忘录仍提到 Консул，部分车型史称造至 2006。'
  'АвтоВАЗ 总工程师部门的车型史刊有 1997 年首辆 21109 的照片。参与设计的 Ю. Нутрихин 记载，轴距较普通车加长 500 mm、总计约十辆；同册另列 21108 Премьер 只加长 170 mm，1998–2007 年两处合计 370 辆。'
  '《За рулём》另称 3142 mm 的 21109 仅造两台。本轮采用该刊车型档案明确给出的俄区 1997–2006 年按订单生产期。'
  '《За рулём》的 4913 mm 对应早期样车。另有 4965×1700×1430、轴距 3192 的资料未注明配置年份，末期尺寸留待核。'
  '原来覆盖至 2006 的实车链接实际报道的是 2000 年 12 月发车。同期陶里亚蒂报道确认该批两辆由 АвтоКомплект 与 АвтоВАЗ 试制部门合作组装，追查订单时需兼查这两个单位。车档两条中一辆标为 2001 年出厂，另一辆俄区博物馆车辆未标出厂年。'
  'Drom 在卡缅纳奥比和克拉斯诺亚尔斯克的两条车档虽标 21109，侧面实拍均为常规 2110，没有 B 柱后独立加长段；新西伯利亚同标签车档无可核实车身图片。后续车源标签须与真实车身或铭牌交叉验证。'
  '2003 年同期报道依据厂方更名通知，分别列 21109 为 Lada 110 Консул、21108 为 Lada 110 Премьер；追查订单与登记时需按型号排除混称。'
  '2003 年初报道将 Лада-Консул 列在 2002 年收到合计约 6000 套散件的五家陶里亚蒂企业中；2005 年地方行业报道仍将它列为 VAZ 衍生车型企业。两条均未单列 21109 的生产量或生产年份。'
  '按现行 A0 试算，当前 4950×1700×1440、未注明年份的完整三维，以及仅把当前车长换为 4913 的试算均得 3XXL-550、在售 3XXL。普通 2110 为 3M。2005–2006 按车型生产范围和车身区分，末期个体出厂年月及外廓差异未单列。',
  'https://www.drom.ru/catalog/lada/2110/specs/dimensions/ | '
  'https://auto.ru/catalog/cars/vaz/2110/6257199/23392654/specifications/ | '
  'https://www.zr.ru/content/articles/906050-/ | https://www.zr.ru/content/articles/961119-istoriya-vaz-2110/?page=3 | https://gpvn.ru/vaz/110/21109.php | '
  'https://data.cbonds.info/emissions/4907/AVTOVAZ_CLN_English_Oct_05.pdf#page=14 | '
  'https://porschecarshistory.com/wp-content/old/biblio3/112/03.pdf | https://oldcarfoto.ru/list.php?mid=3781 | https://www.niann.ru/?id=46379 | '
  'https://tlt.ru/vaz/speczakaz-dlya-avtovaza/1059171/ | '
  'https://www.autonews.ru/news/5825a1429a794747431222cb | https://www.avtosreda.ru/news-common/rossiiskii-avtoprom-jiv/ | '
  'https://auto.drom.ru/kamen-na-obi/lada/2110/881604267.html | https://auto.drom.ru/krasnoyarsk/lada/2110/488206385.html | '
  'https://auto.drom.ru/novosibirsk/lada/2110/872794221.html | https://www.zr.ru/content/news/20296-vazov_bolshe_net/'),
 'Toyota Land Cruiser L196.7 W73.6 H81.5 SUV 1984-2007 RU':(
  '源站把多个配置都套成 4995×1870×2070。俄区实车已证实有 1990–1993 代日规五门 Prado LJ78 2.4 柴油对应的 2.5d 档，'
  '原厂窄体和宽体均长 4585 mm，宽分别为 1690 和 1790 mm，高也随配置变化。须识别 LJ78G/W，另行核实 HZJ76 等重型五门。',
  'https://auto.ru/catalog/cars/toyota/land_cruiser/20506915/20507043/specifications/ | '
  'https://www.toyota-global.com/company/history_of_toyota/75years/vehicle_lineage/car/id60012614/ | '
  'https://auto.drom.ru/nakhodka/toyota/land_cruiser_prado/187830566.html | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-LAND_CRUISER_PRADO/199208/1005563/ | '
  'https://toyota.jp/ucar/catalog/brand-TOYOTA/car-LAND_CRUISER_PRADO/199108/1005540/'),
 'Toyota Corolla Touring Wagon 2018-2026 RU':(
  '三种日规配置已按原厂资料修复。旧款源区间缩至 2019–2023，2023 保留欧洲改款交接。俄区也有 2020 欧规 1.2 左舵车，'
  '英国原厂常规版为 4650×1790×1435。其余配置市场归属、4653 原始读数和 2023 年俄区旧款实车仍待核。',
  'https://auto.drom.ru/moscow/toyota/corolla/565336388.html | '
  'https://media.toyota.co.uk/wp-content/uploads/sites/5/pdf/211214M-Corolla-Tech-Spec.pdf#page=4'),
 'Toyota Corolla Touring Wagon 2022-2026 RU':(
  '两种可定位日规配置已修复。前驱 1.8 混动及其他配置按市场归属仍待核。',
  'https://toyota.jp/pages/contents/carlineup/archive/corollatouring/2022-10/pdf/corollatouring_main_s_202210.pdf#page=17'),
 'Toyota Yaris Hatchback 2020-2026 RU':(
  '旧款 XP210 各配置的源长 3490 mm 已修为 3940 mm。日规窄体与欧规宽体按可识别配置区分，'
  '个别 72 hp／125 hp 源配置的市场和改款边界仍待核。',
  'https://toyota.jp/pages/contents/carlineup/archive/yaris/2021-05/pdf/yaris_main_s_202105.pdf#page=5 | '
  'https://www.toyota-media.de/assets/document/QdmP2GloBnbnMEKM04V7ZeADk?download=true#page=4'),
 'Mercedes-Benz S-Класс Pullman Sedan 2005-2009 RU':(
  'VV221 Pullman Guard 原厂车长 6356 mm 已修复。1871×1473 同见普通 W221 的规格，实际 Guard 高度待原厂技术表确认。',
  'https://media.mercedes-benz.com/en/article/3ac7e072-f683-494d-81ac-9e2b88a6fb2f | '
  'https://www.automobile-catalog.com/car/2009/1567820/mercedes-benz_s_600_pullman_guard.html'),
 'Mercedes-Benz S-Класс Pullman Sedan 2009-2013 RU':(
  'VV221 Pullman Guard 原厂车长 6356 mm 已修复。1871×1479 同见普通长轴 W221 型录，实际 Guard 高度待原厂技术表确认。',
  'https://media.mercedes-benz.com/en/article/3ac7e072-f683-494d-81ac-9e2b88a6fb2f | '
  'https://www.car-mbenz.com/content/media_library/retailer/product/pc/s-class/s-class_wv221_limousine_technicaldata_06-2009.pdf#page=10'),
 'Toyota Corolla Fielder Wagon 2017-2025 RU':(
  '4400×1695×1475 对应标准前驱，原厂列标准四驱高 1500 mm，已按配置修复。W×B、行李架等套件尺寸待核。',
  'https://toyota.jp/pages/contents/corollafielder/003_p_008/pdf/spec/corollafielder_spec_201710.pdf#page=1 | '
  'https://auto.drom.ru/moscow/toyota/corolla_fielder/653276951.html'),
 'Jeep Grand Cherokee L SUV 2021-2026 RU':(
  '原组宽 1949。Jeep 北美 2021 手册列车身宽 1979、折叠后视镜宽 1964，2022 手册两项均列 1968。'
  '俄区已有长轴实车，宽度仍需按车型年、市场和测量口径对应。',
  'https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2021_JP_Gr_Cherokee_L_SPq5pn3n0vptltq7b53pfbb8fl6i.pdf#page=6 | '
  'https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2022_Jeep_Grand_Cherokee_L_Specificationsuknmov01j0n0fllgjdd66htvu0.pdf'),
 'Jeep Grand Cherokee SUV 2013-2022 RU':(
  '斯摩棱斯克实车证明 2022 年仍有旧 WK2 3.6 AT 290 hp。Jeep 同年北美 WK 型录给 4822×1943×1761（至行李架），'
  '到天线为 1779；库内该配置是 4828×1943×1802。该组也含其他市场与年份，需按具体车型年和装备复核。',
  'https://auto.ru/cars/used/sale/jeep/grand_cherokee/1127620881-b0642684/ | '
  'https://digimag.rrd.com/Chrysler/DNL/2022-CDN-Fleet_Buyers-Guide-ENG.pdf#page=49'),
 'Toyota Land Cruiser 78 SUV 2007-2023 RU':(
  '俄区已有 2012/2016 年 4.2 HZJ78 和 2022 年 4.0 GRJ78、4.5 VDJ78 三门实车。00 来源把三款全写成 5210×1690×2115；'
  '2021 经销商规格列 4.2 为 4990×1775×2115、4.0 为 4990×1770×2115；Toyota 南非原厂 4.2 为 4990×1770×2115；'
  'Toyota 澳规原厂 4.5 WorkMate 和 GXL 分别为 5210/5220×1790×2115。'
  '已修复三款手动的宽度，并将 4.0/4.2 手动改为原厂基础车长 4990 mm。'
  'Toyota Australia 的 LC78 自动挡资料对应 2023 年末换装的 2.8；旧年段两条自动记录仍须核对原厂型号或改装来源。',
  'https://auto.ru/cars/used/sale/toyota/land_cruiser/1132563513-d0c0d819/ | '
  'https://auto.drom.ru/istra/toyota/land_cruiser/241041732.html | '
  'https://auto.ru/cars/used/sale/toyota/land_cruiser/1119574572-6783e40a/ | '
  'https://admin.carexllc.com/uploads/1680768869-FP_961_LC78_2021_TOYOTA_en_HDTC-1.pdf#page=1 | '
  'https://pressroom.toyota.com.au/PressRelease?pr-code=d75a8b54-11c8-47fe-968a-a038bf040e72 | '
  'https://media.cdntoyota.co.za/toyotacms/attachments/ckltzt80b1dod0qnvbdosrz4f-land-cruiser-78-spec.pdf#page=2 | '
  'https://pressroom.toyota.com.au/PressRelease?pr-code=4863af45-1948-40ab-bc77-b3b4fdf00d84 | '
  'https://dam.alfuttaim.com/dx/api/dam/v1/collections/9c8bd88c-8cd0-416f-9263-66f830efa619/items/c913abba-f69f-4297-853f-6fb37464cd42/renditions/b5f446fe-5894-4df6-8b66-5150a0e2f215?binary=true#page=366'),
 'Toyota Land Cruiser 78 SUV 2023-2026 RU':(
  '2025 年 4.5 柴油 LC78 与 LC300 都有俄区实车。2024 年出口 4.0 AT GRJ78L-RJTRKV 规格含车顶架，为 5130×1800×2330；'
  '澳规 78 按 WorkMate/GXL 及装备另列尺寸。源组 5140×1790×2115 需按市场、发动机和装备对应。'
  '俄区 2026-12 GDJ78 申报列出 13 辆及 VIN，能证明该批次的车型与申报时间；尚需出厂年月和实车规格确认 2026 年的本尺寸组。',
  'https://auto.ru/cars/used/sale/toyota/land_cruiser/1160578272-788afa8e/ | '
  'https://assets-global.website-files.com/5e790c2681ac2715fe869d8b/65aa17388db0650491c5429f_2024%20Model%20Toyota%20Land%20Cruiser%20Hard%20Top%20LC78%2C%204.0L%20Petrol%204WD%20AT%20%28SFX.LC78OP-E1%29.pdf#page=1 | '
  'https://www.toyota.com.au/-/media/toyota/main-site/vehicle-hubs/lc70/files/20261008_lc70_spec_table_gto010119.pdf#page=1 | '
  'https://pub.fsa.gov.ru/rds/declaration/view/22261138/ | https://vaskov.pro/sertifikaty/declaration/22261138'),
 'Opel Astra Sedan 2006-2014 RU':(
  'G Classic 和 H 两种三厢在俄区均有实车。Opel 俄语车主手册四门车身高度 1458（不含天线），Opel 2009 塞尔维亚技术表和俄区 1.6 配置目录列 1447。'
  '按 A0 生效规则试算，两种高度均为 3L，OZON 在售映射均为 3XL。保留俄语手册高度，11 mm 的测量条件仍待核。',
  'https://www.drom.ru/catalog/opel/astra/specs/dimensions/ | '
  'https://www.opel-acb.co.rs/pdf/astraH.pdf#page=8 | '
  'https://public-servicebox.opel.com/OVddb/OV/ru_RU/Astra_H/2010_2016/2010_5/manual_user/Astra_H_4_ru.pdf#page=256'),
}
market_findings={
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2005):(
  '进口商页面列出 2005 年 SK82VM 日本车源和拆件进口报价。页面上的已交付评价分别对应其他车型，2005 年俄区整车交付或实际使用待核。',
  'https://cars-from-japan.ru/katalog/mitsubishi-delica-sk82vm'),
 ('Mitsubishi Delica Van MPV 1994-2007 RU',2007):(
  '纳霍德卡挂牌为 2007 年 SKF 前缀、有原始 PTS 的柴油车，卖家明确为带独立货箱的底盘车，待找本组原厂一体式短轴厢式车。',
  'https://auto.drom.ru/spec/nakhodka/mitsubishi/delica/truck/isothermal/240349555.html'),
 ('Audi A3 Sedan 2020-2024 RU',2020):(
  '莫斯科 FRESH 1342689 是 2020 年 8Y 五门掀背。符拉迪沃斯托克 35000 km 的 1.5 三厢按单采购。2020 年俄区标轴 8Y 三厢仍待核。',
  'https://freshauto.ru/cars/audi-a3-1342689/ | https://auto.ru/moskva/cars/audi/a3/2020-year/21837610/used/'),
 ('Mitsubishi Delica MPV 1994-2007 RU',2007):(
  '卢加 2007 年 Chamonix Aero 3.0 七座的车主注明进口后更换车身，变更已入 PTS。阿尔马维尔 PA5 候选的挂牌年份与 PTS 不符。两条均待补原车身的制造年。',
  'https://auto.drom.ru/spb/mitsubishi/delica/918690380.html | https://auto.drom.ru/armavir/mitsubishi/delica/541922096.html'),
 ('Lada (ВАЗ) 2110 Консул Sedan 1995-2014 RU',2005):(
  '2005 年融资说明提到子公司生产该车型，未列该年出厂编号、产量或外廓。陶里亚蒂市档案将 21109 单列在原型研发栏，亦无当年生产记录。',
  'https://data.cbonds.info/emissions/4907/AVTOVAZ_CLN_English_Oct_05.pdf#page=14 | https://tgl.ru/structure/department/promyshlennost/196/'),
 ('Lada (ВАЗ) 2110 Консул Sedan 1995-2014 RU',2006):(
  '试车作者记载 2006 年在展厅实际驾驶 21109，文章未给出该车制造年份。《За рулём》一篇回顾写 1997–2006 年生产，'
  '同刊另一篇把 3142 mm 轴距的 21109 记为两辆样车。两文都未列出 2006 年制造的单车记录。'
  '仍需明确车型和制造年份的铭牌、登记或厂方交付记录。',
  'https://autotest.pro/test-draiv/test-draiv-vaz-21109-pocem-konsul-dla-naroda/ | https://oldcarfoto.ru/list.php?mid=3781 | '
  'https://www.zr.ru/content/articles/802148-samye-n/ | https://www.zr.ru/content/articles/923202-13-vazovskikh-desyatok/?page=1'),
 ('Audi A3 L Sedan 2020-2024 RU',2020):(
  '奥迪 2020 年报确认青岛当年生产 A3 Sportback 和 A3 L 三厢，合计 3805 辆。中国生态环境部 2020 年 11 月清单已经列名一汽大众 FV7148BADCG。'
  '一汽大众同期消息对应 3 月 AU381/0 CN_KL 项目首车下线，11 月 12 日为三厢长轴整车量产下线，2021 年 1 月上市。另见 2021 年 FV7148BADCG（LFV2A28YXM6602248）的哈萨克斯坦进口记录。'
  '第 339 批汽车公告的同型资料确认该型两种长度 4548 和 4554 mm，宽高 1814×1429、轴距 2680 mm，与厂册一致。大众集团半年报记录中国市场在 2021 年上半年正式上市。'
  '俄区 2020 年长轴 A3L 已由 СБКТС 独立核实。面向俄区的两条其他 2020 年中国候选于当年 7–8 月在中国登记，均为上一代标准轴距 Limousine，车源仍在中国。',
  'https://emea-dam.audi.com/adobe/assets/urn%3Aaaid%3Aem%3A24b8d186-99f8-4da9-805f-9dbbac218526/original/as/audi-report-2020_mobile.pdf#page=38 | '
  'https://uploads.vw-mms.de/system/production/documents/cws/002/038/file_en/a9c703fce4bb1cd14b01e4b478239afe2aac3ddd/HY_2021_e.pdf?1686297520=#page=17 | '
  'https://www.mee.gov.cn/ywgz/dqhjbh/ydyhjgl/202011/P020201125551206040527.pdf#page=32 | https://zc.cn-truck.com/gonggao/147975_FV7148BADCG | '
  'https://www.autohome.com.cn/news/202003/978647.html | https://info.xcar.com.cn/202011/news_2053648_1.html | https://en.nbd.ltd/trader/info/MCNBD118361033 | '
  'https://sertauto.ru/sbkts/2025/tc-ru-a-cnoo1430501#page=1 | https://dva.pro/lot/audi-a3-cn-4586398/ | https://dva.pro/lot/audi-a3-cn-4637019/ | '
  'https://www.guanhai.com.cn/p/30345.html | https://www.faw-vw.com/development-journey?phase=4 | https://www.audi.cn/content/dam/OneWeb/faw_vw/pdf/2023%E6%9B%B4%E6%96%B0%E8%BD%A6%E5%9E%8B%E6%8A%98%E9%A1%B5/0925/A3%20Limousine_2023%20Q3.pdf#page=5'),
 ('Dodge Caravan Grand MPV 1984-1990 RU',1989):(
  '库尔干另有 1989 年 3.3 AT 车主记录。同期目录的 3.3 L 对应两种轴距，短评没有实拍、车尾铭牌或轴距，暂不能归为 Grand。',
  'https://www.drom.ru/reviews/dodge/caravan/5kopeek/1989-all/#635209 | https://www.drom.ru/catalog/dodge/caravan/g_1987_5987/ | https://www.drom.ru/catalog/dodge/grand_caravan/g_1987_6010/'),
 **{(ident,1990):(
  '叶先图基 Aviauto 档 22864307 列 1990 年 Grand，车主称 3.3 L、1995 年从美国进口，聚合标题标 3.5 L。原实拍和 VIN 未取得，无法将这一候选分配到第一代或第二代长轴。',
  'https://www.aviauto.ru/essentuki/ransport/avtomobili/dodge/drugie/ad22864307')
    for ident in ('Dodge Caravan Grand MPV 1984-1990 RU','Dodge Caravan Grand MPV 1990-1995 RU')},
 ('Dodge Caravan MPV 1990-1995 RU',1995):(
  '拉杜什金实拍为第二代短轴，但平台注明广告年份及排量与 PTS 均不一致。加拿大车主的 1995 年短轴只证明该年仍有车型。俄区 1995 年待补登记或出厂年份一致的实车。',
  'https://auto.drom.ru/ladushkin/dodge/caravan/517588491.html | https://www.drom.ru/reviews/dodge/caravan/78019/'),
 **{('Honda Accord Sedan 2011-2015 RU',year):(
  '本田德国 2014 年资料分别列 CU1、CU2、CU3 三厢。爱沙尼亚 2014 年登记的 CU2、澳大利亚 2015 年 1 月制造的 Accord Euro 证明海外仍有。项目俄区缓存 2014–2015 年的 27 条三厢均归第九代，八代进口实车仍缺证。俄规经销技术档案列 4726×1840×1440，轴距 2705。',
  'https://deapps.honda.de/inhalt/service/downloads/tyrepdf/Teilegutachten_TUEH-TB_2009-093.06.pdf#page=6 | '
  'https://autoportaal.ee/ru/used-cars/114819 | https://www.carsales.com.au/cars/details/2015-honda-accord-euro-luxury-navi-auto-my15/OAG-AD-26333835/ | '
  'https://www.major-honda.ru/old_models/accord_arh/honda_accord_2012/specifications/')
    for year in (2014,2015)},
 ('Suzuki Escudo L140.2 W64.4 H49.6 SUV 1988-1998 RU',1998):(
  '原厂史列 1997 年 11 月全面换代，日本底盘及日规车型目录的初代三门截至 1997 年。TA01W-944642 的 1998 年 1 月是初次登记月，制造年月留空。按日本生产期在源库修正到 1997 年。',
  'https://www.suzuki.co.jp/about/museum/home/pdf/smvc.pdf#page=14 | https://www.drom.ru/catalog/suzuki/escudo/ | https://www.monster-sport.com/product/car/suzuki/escudo/bodyinfo.html | '
  'https://www.beforward.jp/suzuki/escudo/bf80400/id/74537/'),
 ('Suzuki Escudo L162.4 W64.4 H66.7 SUV 1988-1998 RU',1998):(
  'TD01W 日本生产系列止于 1997 年。巴尔瑙尔 TD01W 拆车由卖方标作 1998 年，未提供可核验的整车生产年月。同组 TD61W 2.5 五门在日本配件目录分别列到 1997 年 10 月和 1998 年 2 月。两份适配表不能解决实际生产期差异，五门组保留 1998 年，待查底盘生产记录。',
  'https://www.monster-sport.com/product/car/suzuki/escudo/bodyinfo.html | '
  'https://j-fbk.com/files/JFBK-catalog.pdf#page=193 | https://www.powerfilter.com/suzuki/escudo.htm | '
  'https://baza.drom.ru/barnaul/spares/suzuki-escudo-103523170.html'),
 ('Dodge Caravan Grand MPV 2000-2007 RU',2007):(
  '阿斯特拉罕及戈利齐诺两条 2007 年 3.3 AT 车主档案的实拍均为第五代方形大灯和前脸。奥布宁斯克 3.3 AT SE 同属第五代。'
  '莫斯科 Drom 526576952 的 PTS 匹配提示、2D8 VIN 前缀与五代前脸亦对应五代；同城 Auto.ru 的 2.4 AT 152 hp 档案则为四代短轴。'
  '同期道奇技术表列四代 2007 款 Grand 轴距 3030 mm，外廓 5093×1997×1750 mm（带行李架），短轴 2878 mm。'
  '俄媒 2010 年记录四代车以约三年车龄进口，但未将这批车按轴距区分。莫斯科拆车索引有 2007 年 3.0 候选，详情描述为柴油，缺 VIN 和照片。东南同期生产的是 3.0 汽油长轴，不能凭排量将拆车归入该版本。俄区第四代长轴 2007 年实车待证。',
  'https://www.drom.ru/reviews/dodge/grand_caravan/5kopeek/2007-all/#973847 | '
  'https://www.drom.ru/reviews/dodge/grand_caravan/5kopeek/2007-all/#3353206 | '
  'https://auto.drom.ru/obninsk/dodge/grand_caravan/573377682.html | https://auto.drom.ru/moscow/dodge/grand_caravan/526576952.html | '
  'https://auto.ru/cars/used/sale/dodge/caravan/1129454221-06b4c060/ | '
  'https://s3.amazonaws.com/chryslermedia.iconicweb.com/mediasite/specs/2007DodgeCaravanFASpecifications.pdf#page=9 | '
  'https://www.zr.ru/archive/zr/2010/01/a-karavan-idet | '
  'https://www.auto2you.ru/dodge-220767-47644.html | '
  'https://www.presseportal.ch/de/pm/100013313/100530306 | '
  'https://auto.sina.com.cn/salon/SOUTHEAST/dndodge/ldgbtklhh/car.shtml'),
 **{(f'Ford Transit Connect {base} Van 2002-2009 RU',2002):(
  '截至 2011 年 10 月的 Автостат 车队数据在俄区列有 30 辆 2002 年制造的 Connect，统计未按轴距拆开。'
  'Ford 原厂维修手册可用 VIN 第 4、10 位 T/U 分短轴/长轴，第 11 位 2 确认 2002 年。需补各轴距可定位的整车记录。',
  'https://www.zr.ru/archive/reis/2012/03/ford-transit-connect | '
  'https://workshop-manuals.com/ford/transit.tourneo_connect_2002.5_06.2002/mechanical_repairs/1_general_information/100_service_information/100-01_identification_codes/description_and_operation/identification_codes/')
    for base in ('SWB','LWB')},
 ('Ford Transit Connect LWB Van 2002-2009 RU',2009):(
  '欧洲目录将改款前车身列至 2009 年 2 月。俄区看到的 2009 年长轴档案标为改款型，改款前长轴实车待证。',
  'https://www.drom.ru/catalog/lcv/ford/transit_connect/g_2001_10878/ | https://auto.ru/rossiya/cars/ford/transit_connect/used/do-9000000/'),
 ('Ford Transit Connect SWB Van 2009-2013 RU',2009):(
  'Ford 的 2009 年改款技术表列短轴，俄区 2010 年报道确认新版已上市。2009 年制造的俄区改款短轴车待证。',
  'https://www.fordpers.be/content/old/news-2011_pdf_2009-05-27_connect_mca_nl.pdf#page=10 | '
  'https://www.zr.ru/content/articles/129386-ford_transit_connect_v_legkom_vese/'),
 ('Fiat Doblo MPV 2015-2022 RU',2015):(
  'Fiat 公告确认 2015 年二代改款乘用版已在欧洲发售。莫斯科 2015 年的 1.4 MT 77 PS 车有 PTS，车身是一代 223。圣彼得堡 Максимум 的实车有原 PTS，也为 1.4 78 PS 一代。雅尔塔候选标 2014 年 1.6 柴油 120 PS，实拍有后排座椅和对开尾门，缺轴距和出厂类型；Fiat 改款首批英、德资料均未列 120 PS 柴油，德国在 2015 年 Euro 6 动力升级时列入该机型。'
  '俄区型式批准 ТС RU Е-IT.МТ02.00597 从 2016 年 12 月起针对 N1，Fiat 原厂手册区分 A 乘用版与 Z/W 货运或 Combi 存在座椅的版本。俄区单车证书 ТС RU А-IT.АП18.17582 对应 2018 年 M1 五座短轴，4406×1832×1845 mm、轴距 2755 mm。俄区经销商记录新版正式上市在 2018 年，2015 年制造的 263 改款短轴进口实车待证。',
  'https://www.media.stellantis.com/em-en/fiat/press/world-preview-of-the-new-fiat-doblo | '
  'https://auto.ru/cars/used/sale/fiat/doblo/1133033770-a8b9d72f/ | https://www.foris-fiat.ru/news/75/ | '
  'https://maximum-auto.ru/in-stock/fiat/doblo/e6041579-ac4c-11f1-8178-00155d093a00/ | '
  'https://auto.drom.ru/vitebsk/fiat/doblo/613570185.html（2015 年短轴车在白俄罗斯） | https://auto.drom.ru/yalta/fiat/doblo/618618983.html | '
  'https://www.media.stellantis.com/uploads/de/DE/2014/FIAT/Technische_Daten/141216_F_Doblo_TD.pdf#page=2 | '
  'https://www.media.stellantis.com/de-de/fiat/press/fiat-doblo-auch-die-turbodiesel-erfullen-ab-sofort-euro-6-norm | '
  'https://hpt.su/documents/otts/%D1%82%D1%81-ru-e-it.%D0%BC%D1%8202.00597.html | https://sertauto.ru/sbkts/2025/tc-ru-a-itape1817582'),
 ('Fiat Doblo Long MPV 2015-2022 RU',2015):(
  'Fiat 2015 年技术表确认 263 改款 3105 mm 长轴。俄区同年展会记录为展示，乌克兰有 2015 年制造的原厂长轴乘用车登记。俄区该年改款长轴柴油乘用实车待证。',
  'https://www.media.stellantis.com/uploads/it/2015/FIAT/Schede_Tecniche/152020_Fiat_Scheda-tecnica-Fiat-Doblo_ITA.pdf#page=2 | '
  'https://dvizhok.su/i/files/images/PDF/34.pdf#page=10 | https://auto.ria.com/auto_fiat_doblo_38316291.html'),
 **{('Fiat Doblo Maxi MPV 2009-2015 RU',y):(
  '改款前 263 长轴 M1 五座按 2014 Fiat 俄文手册核为 4740×1832×1845/1895，按整备质量落到 105 PS 和 135 PS 手动配置。90 PS 手动仍需 M1 车型码。同代俄区乘用候选可见短轴 1.4 95 hp 或 1.3 柴油 90 hp；俄区仍需 3105 mm 轴距的工厂乘用 Maxi，需核对底盘和货改客。',
  'https://www.media.stellantis.com/uploads/uk/UK/2010/FIAT_PROF/PRESS/100225_fpro_doblo_pressinfo.pdf#page=13 | '
  'https://auto.ru/cars/fiat/doblo/20067130/used/do-2400000/')
  for y in range(2009,2016)},
 ('Fiat Doblo Maxi MPV 2009-2015 RU',2010):(
  '丹尼洛夫 2010 年进口 263 的 PTS、动力和年份可对上，配置目录及实车仍需核 3105 mm 轴距。短轴 263 候选不能充当 Maxi。',
  'https://auto.drom.ru/danilov/fiat/doblo/678230587.html'),
 ('Fiat Doblo Maxi MPV 2009-2015 RU',2012):(
  'Auto.ru 有 2012 年 1.6 105 hp Maxi、原始 PTS 的候选，但平台和卖家均标货厢；同年俄区乘用 Maxi 仍需证据。',
  'https://auto.ru/cars/used/sale/fiat/doblo/1124464457-5e6cf26a/'),
 ('Citroen C4 Picasso MPV 2013-2016 RU',2013):(
  '二代五座已在欧洲发布。已见实车候选位于白俄罗斯。莫斯科 92907 km 候选由当地经销商确认为二代 Grand。'
  '同城 94198 km 候选的实拍亦见 Grand 从 A 柱延伸的车顶饰条，配置栏列第三排。兰格帕斯 150 hp、180000 km 候选的广告标题省略 Grand，车主描述明确写 Grand 七座。'
  '俄语 Drom 五座试驾实为巴黎租车。斯塔夫罗波尔 120 hp 手动候选有 2013 年和当地单据描述，但原广告已撤，未能定位车身代号或实拍。2013 年二代五座俄区实车仍待证。',
  'https://www.stellantis.com/content/dam/stellantis-corporate/archives/psa/financial-documents/2013/2013-10-23_en_0.pdf#page=3 | '
  'https://auto.drom.ru/moscow/citroen/c4_picasso/382179710.html | https://www.panavto.ru/sales/autos/mileage/citroen/2143/38536/ | '
  'https://moskva.mbib.ru/citroen/c4-picasso/ii/minivan/used/30146691-27eb1a | https://auto.drom.ru/langepas/citroen/c4_picasso/533557407.html | '
  'https://www.drom.ru/reviews/citroen/c4_picasso/78914/ | https://auto.drom.ru/stavropol/citroen/c4_picasso/421719096.html'),
}
def segments(values):
 spans=[]
 for y in sorted(values):
  if spans and spans[-1][1]==y-1:spans[-1][1]=y
  else:spans.append([y,y])
 return ' / '.join(str(a) if a==b else f'{a}–{b}' for a,b in spans)

research_tasks=defaultdict(lambda: {'pairs':{},'years':set(),'only_missing_years':set(),'checks':set()})
def queue_task(target,pair,rank,check,missing_years=(),only_missing_years=()):
 task=research_tasks[target]
 task['pairs'][rank,pair]=weight(pair)
 task['years'].update(missing_years)
 task['only_missing_years'].update(only_missing_years)
 task['checks'].add(check)

for rank,(a,b) in enumerate(ranked,1):
 counts=Counter()
 outcomes=defaultdict(list)
 fixeddims=any(
  rep.get(i,{}).get('配置尺寸') or {'L-MM','W-MM','H-MM'} & rep.get(i,{}).get('修复值',{}).keys()
  for i in (a,b))
 dimension_status=('尺寸来源错误，部分规格已修' if any(i in size_findings for i in (a,b))
                   else '尺寸来源错误，已修') if fixeddims else ''
 for row in pairs[a,b]:
  y=int(row['交叠年']);outside=any(y not in years(now[i]) for i in (a,b));pa,pb=pick(a,y),pick(b,y)
  distinct=bool(pa[1][0] and pb[1][0] and (pa[1][0]!=pb[1][0] or (pa[0]==pb[0]=='俄规尺寸目录' and pa[1][1]!=pb[1][1]) or pa[0]==pb[0]=='俄区厂商同期发售'))
  ver='年份写宽，已修' if outside else '俄区两款均有记录' if distinct else '缺证待核'
  counts[ver]+=1
  outcomes[ver].append(y)
  missing='、'.join(side for side,data in [('A',pa),('B',pb)] if not data[1][0])
  if ver=='缺证待核':
   outcomes[missing or '待区分'].append(y)
  need=(f'{missing} 侧需要该年份、车身及版本可唯一对应的俄规记录或俄区实车' if missing else '需要可区分两款的独立记录') if ver=='缺证待核' else ''
  if need:
   for i in (a,b):
    if (i,y) in market_findings:
     note,url=market_findings[i,y]
     need+=f'；{i}：{note} {url}'
  months=sorted(official_months(a,y)&official_months(b,y)) if distinct and not outside else []
  item=[rank,weight((a,b)),a,b,y,ver,dimension_status,pa[0],*pa[1],pb[0],*pb[1],
        disp(sorted(checks[a,y])),disp(sorted(checks[b,y])),row['修复后A在售选择'],row['修复后B在售选择'],
        ' / '.join(rep[i]['来源'][0] for i in (a,b) if i in rep),need,disp(sorted(sold(now[a]))),disp(sorted(sold(now[b]))),disp(months)]
  detail.append(item)
  if ver=='缺证待核':pending.append(item)
 summary.append([rank,weight((a,b)),int(cars[a]['尺寸组销量']),int(cars[b]['尺寸组销量']),a,b,counts['俄区两款均有记录'],counts['年份写宽，已修'],counts['缺证待核'],int(fixeddims)])
 pair=(a,b)
 for side,i in (('A',a),('B',b)):
  missing_years=outcomes[side]+outcomes['A、B']
  if missing_years:
   queue_task((i,),pair,rank,'俄区实车或俄规来源',missing_years,outcomes[side])
  if i in size_findings:
   queue_task((i,),pair,rank,'尺寸来源')
 if outcomes['待区分']:
  queue_task(pair,pair,rank,'区分两款',outcomes['待区分'])
 findings=[size_findings[i] for i in (a,b) if i in size_findings]
 range_report.append([rank,weight((a,b)),a,b,now[a]['YEAR'],now[b]['YEAR'],
                      *(segments(outcomes[state]) for state in ('俄区两款均有记录','年份写宽，已修','缺证待核')),
                      ' | '.join(note for note,_ in findings),' | '.join(url for _,url in findings),
                      *(segments(outcomes[state]) for state in ('A','B','A、B','待区分'))])
head='销量排名|涉及组代理销量|来源A|来源B|车型年|年份结论|尺寸结论|A依据类型|A依据链接|A记录|B依据类型|B依据链接|B记录|A同三维目录市场|B同三维目录市场|A修前在售|B修前在售|纠错依据|待补证据|A修后在售|B修后在售|俄规供应期可证重叠月份'
write('1167对按销量排序.csv','销量排名|涉及组代理销量|A组销量|B组销量|来源A|来源B|两款获证年数|已剔除交叠年数|待核年数|含已修尺寸',summary)
write('逐年核实.csv',head,detail)
write('缺证待核.csv',head,pending)
range_head='销量排名|涉及组代理销量|来源A|来源B|A库内起止年|B库内起止年|俄区两款均获证区间|已排除重叠区间|待核区间|尺寸来源待核|尺寸证据|仅A缺证区间|仅B缺证区间|两侧缺证区间|有证据但未区分区间'
write('按代际区间复核.csv',range_head,range_report)
write('尺寸来源差异待核.csv','尺寸ID|组代理销量|代际|版本|当前毫米组合|俄规目录候选毫米组合|俄规规格记录|记录年月|来源',
      sorted(discrepancies,key=lambda r:(-int(r[1]),r[0],r[6])))
fix=[]
def configuration_table(row):
 tuples=json.loads(row['多配置原始毫米']) if row['多配置原始毫米'] else [dims(row)]
 return ' / '.join(' × '.join(map(str,item[:3])) for item in tuples)
def auto_codes(row):
 return disp(dict.fromkeys(json.loads(row['分配置自动尺码']))) if row['分配置自动尺码'] else row['自动尺码']
for i,rule in rep.items():
 fix.append([i,cars[i]['YEAR'],now[i]['YEAR'],cars[i]['版本'],now[i]['版本'],configuration_table(cars[i]),configuration_table(now[i]),cars[i]['自动尺码'],now[i]['自动尺码'],now[i]['尺寸组销量'],rule['依据'],' | '.join(rule['来源'])])
write('已修复并重算.csv','尺寸ID|修前YEAR|修后YEAR|修前版本|修后版本|修前长宽高mm|修后长宽高mm|修前自动码|修后自动码|尺寸组代理销量|核实结论|来源',fix)
print('逐年',Counter(v[5] for v in detail),'完整核实对',sum(r[8]==0 for r in summary),'部分',sum(r[8]>0 and r[6]+r[7]>0 for r in summary),'尺寸修复关联对',sum(r[9] for r in summary))
print('规格',len(specs),sum(bool(v) for v in specs.values()),'档案',len(arc),'关联身份',len(ids))
print(*summary[:12],sep='\n')
def scan(table, by_configuration=False):
 groups=defaultdict(list)
 for i,r in table.items():groups[tuple(r[k] for k in ('MAKE','MODEL','结构','CAB','BED'))].append(i)
 found=set()
 for members in groups.values():
  for a,b in combinations(members,2):
   left,right=table[a],table[b]
   overlap=set(years(left))&set(years(right))
   if not overlap or len(sold(left)|sold(right))<=1:continue
   if by_configuration and (a in CONFIGURATION_STARTS or b in CONFIGURATION_STARTS):
    overlap={y for y in overlap if len(sold(left,y)|sold(right,y))>1}
   if overlap:found.add(tuple(sorted((a,b))))
 return found
before,group_level,after=scan(cars),scan(now),scan(now,by_configuration=True)
assert before=={tuple(sorted(pair)) for pair in ranked}
print('复扫',len(before),len(after),'解除',len(before-after),'新增',len(after-before))
write('重算后交叠增减.csv','变化|来源A|来源B', [('解除',*p) for p in sorted(before-after)]
      +[('新增',*p) for p in sorted(after-before)]
      +[('组级异码按配置起点排除',*p) for p in sorted(group_level-after)])
new_overlap_findings={
 ('Mitsubishi Lancer Cedia Sedan 2000-2007 RU','Mitsubishi Lancer Sedan 2000-2007 RU',frozenset({2003})):(
  '按北美 Ralliart 实际出厂年找俄区登记，核对与日规 Cedia 同年异码',
  '修正北美 2.4 Ralliart 后，该来源组的 3XL 进入与 Cedia 的 2003 年交集。三菱北美在 2003 年发布这款四门并计划当年秋季交车；2003 年 11 月已有同期实车试驾。俄区当年出厂的同款登记与首批车型外廓仍需核验。',
  'https://www.theautochannel.com/news/2003/02/12/154882.html | '
  'https://www.theautochannel.com/news/2003/11/11/172656.html'),
 ('Toyota Town Ace MPV 1992-1996 RU','Toyota Town Ace MPV 1996-2007 RU',frozenset({1996})):(
  '核对 1996 年适用配置，按 7K-E 的实际目录年份限制选码',
  '1996 年是两组唯一共享年份。重算新增的 2XXL 对应晚期 KR42V 1.8 82 PS 7K-E 高顶，日规的 7K-E 目录起点为 1998 年 12 月。不可把这条外廓用于 1996 年的交接段。',
  'https://defi.nippon-seiki.co.jp/wp-content/uploads/2025/03/guide-201007.pdf#page=9 | '
  'https://221616.com/catalog/toyota/townacevan/199610_200802/100288/'),
}
pending_ranges=[r for r in range_report if r[8] or r[9]]
for a,b in sorted(after-before):
 overlap=set(years(now[a]))&set(years(now[b]))
 check='核实改款区间与重复来源'
 findings=[size_findings[i] for i in (a,b) if i in size_findings]
 if finding:=new_overlap_findings.get((a,b,frozenset(overlap))):
  check,note,url=finding
  findings.insert(0,(note,url))
 queue_task((a,b),(a,b),'重算新增',check,overlap)
 pending_ranges.append(['重算新增',weight((a,b)),a,b,now[a]['YEAR'],now[b]['YEAR'],'','',segments(overlap),
    ' | '.join(note for note,_ in findings),' | '.join(url for _,url in findings),'','','',
    check])
def remains_size_conflict(row):
 return tuple(sorted(row[2:4])) in after

write('按代际区间待核.csv',range_head+'|当前A0仍异码',
      [(*row,'是' if remains_size_conflict(row) else '否') for row in sorted(pending_ranges,key=lambda row:-row[1])])
assert {pair for task in research_tasks.values() for _,pair in task['pairs']}=={tuple(row[2:4]) for row in pending_ranges}
queue=[]
for target,task in research_tasks.items():
 pairs_for_task=sorted(task['pairs'],key=lambda item:(-task['pairs'][item],str(item[0])))
 priority=task['pairs'][pairs_for_task[0]]
 ranks=[rank for rank,_ in pairs_for_task]
 notes=[size_findings[i] for i in target if i in size_findings]
 queue.append([priority,len(pairs_for_task),disp(target),disp(sorted(task['checks'])),segments(task['years']),
               segments(task['only_missing_years']),disp(ranks),' | '.join(note for note,_ in notes),
               ' | '.join(link for _,link in notes)])
queue.sort(key=lambda row:(-row[0],-bool(row[5]),-row[1],row[2]))
write('按缺证车型核查队列.csv','关联对最高代理销量|关联对数|核查对象尺寸ID|核查事项|缺证区间|至少一对仅缺本侧的区间|原销量排名|尺寸待核说明|参考链接',queue)
print('按证据对象归并',len(queue),'项',sum(row[1]>1 for row in queue),'项关联多对')
versions=[]
for node,name in [('dimension-library','尺寸库_RU.json'),('structure-review','车型结构_RU.json'),('size-calculation','RU/全量/全量表.json')]:
 folder=root/'json'/node;manifest=json.loads((folder/'manifest.json').read_bytes())
 entry=next(v for v in manifest['deliverables'] if v['file']==name)
 path=folder/name
 assert hashlib.sha256(path.read_bytes()).hexdigest()==entry['sha256']
 table={r['DIMENSION-ID']:r for r in rows(path)}
 assert set(table)==set(now)
 for i in rep:
  assert all(table[i][k]==now[i][k] for k in audit_fields)
 versions.append([node,entry['versioned_file'],entry['sha256'],len(table)])
write('交付版本.csv','节点|RU表版本|SHA256|行数',versions)

if args.previous_a0:
 previous={r['DIMENSION-ID']:r for r in rows(args.previous_a0)}
 assert previous.keys()==now.keys()
 assert all(previous[i]['尺寸组销量']==now[i]['尺寸组销量'] for i in now)
 changed_fields=(*audit_fields,'自动尺码','分配置自动尺码')
 changes=[]
 for i,new in now.items():
  old=previous[i]
  if not any(old[k]!=new[k] for k in changed_fields):continue
  rule=rep[i]
  previous_trim_dimensions=defaultdict(set)
  for variant in json.loads(old['多配置原始毫米'] or '[]'):
   for _,trim in variant[3]:
    previous_trim_dimensions[trim].add(tuple(variant[:3]))
  trims=disp(trim + (f"（{item['原整备质量kg']} kg）" if '原整备质量kg' in item else '')
             for item in rule.get('配置尺寸',[]) for trim in item['原配置']
             if previous_trim_dimensions.get(trim,{dims(old)})!=
                {tuple(item['核实毫米']),*(tuple(mm) for mm in item.get('其他核实毫米',[]))})
  changes.append([i,old['YEAR'],new['YEAR'],configuration_table(old),configuration_table(new),auto_codes(old),auto_codes(new),
                  disp(sorted(sold(old))),disp(sorted(sold(new))),new['尺寸组销量'],trims,
                  rule['依据'],' | '.join(rule['来源'])])
 if changes or not args.rebuild_ru:
  write('本轮修复与重算.csv','尺寸ID|修前年份|修后年份|修前尺寸（mm）|修后尺寸（mm）|修前自动尺码|修后自动尺码|修前OZON|修后OZON|组代理销量|已修配置|依据|来源',changes)
 print('本轮 A0 变化行数',len(changes))
active_conflicts=[row for row in pending_ranges if remains_size_conflict(row)]
print('待核对数',len(pending_ranges),'年份缺证',sum(bool(row[8]) for row in pending_ranges))
print('当前仍异码待核',len(active_conflicts),'年份缺证',sum(bool(row[8]) for row in active_conflicts))
print('距当前异码待核不超过 20 对还需核实',max(0,len(active_conflicts)-20),'对')
