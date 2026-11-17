"""Immutable, self-contained pattern gallery for the F0 reading page."""
import base64
import hashlib
import html
import json
import re
from pathlib import Path

import pymupdf

ARCHIVE = Path('nodes/F0.定制分析/data/pdf/定制版型档案.json')
PARSE_RULES = ARCHIVE.parent.parent / '版型解析规则.json'
FITMENT_JSON = '定制版型适配解析.json'


def parse_fitments(archive, rules):
    records = []
    for r in archive['patterns']:
        label = r.get('display_label', r['actual_label'])
        dimensions = re.search(r'(?<!\d)(\d{3})\s*[-*×]\s*(\d{3})(?!\d)', label)
        if not dimensions:
            raise ValueError(f"未识别版型尺寸：{r['id']}")
        length, height = dimensions.groups()
        door = re.search(r'([24])DR', label, re.I)
        code_match = re.search(r'(?<!\d)\d{8}(?!\d)', label)
        code = code_match.group() if code_match else None
        years = []
        if r['id'] in rules['year_code_patterns']:
            year_code = code[-4:] if code else re.search(r'-(\d{4})(?!\d)', label).group(1)
            expand = lambda y: str((2000 if int(y) < rules['century_pivot'] else 1900) + int(y))
            start, end = expand(year_code[:2]), expand(year_code[2:])
            if int(start) > int(end):
                raise ValueError(f"年份倒序：{r['id']}")
            years = [{'start': start, 'end': end}]
        override = rules['drawing_dimension_overrides'].get(r['id'])
        pending = []
        if not years:
            pending.append('未标注可解析年份区间')
        if not door:
            pending.append('门数未标注')
        if override:
            pending.append(override['basis'] + ' 尺寸冲突待确认。')
        records.append({
            'id': r['id'], 'vehicle': r['vehicle'], 'make': r['make'], 'model': r['model'],
            'year_ranges': years, 'year_status': '年份编码解析，待确认' if years else '待确认',
            'version': rules['version_labels'].get(r['id'], door.group(0).upper() if door else ''),
            'doors': door.group(1) if door else None, 'pattern_code': code,
            'side_panel_length': override['length'] if override else length,
            'side_panel_height': override['height'] if override else height,
            'dimension_unit': r.get('dimension_unit'),
            'dimension_basis': override['basis'] if override else '标题长-高标注；未将附加量并入侧片尺寸',
            'title_dimensions': {'length': length, 'height': height},
            'dimension_status': '标题与图内标注冲突，待确认' if override else '按版型标题解析',
            'additional_allowance': re.search(r'\([^)]*\)', label).group() if '(' in label else None,
            'source_label': label, 'pdf_file': r['pdf_file'], 'pdf_sha256': r['pdf_sha256'],
            'source_pdf': r['source_pdf'], 'source_page': str(r['actual_page']),
            'fitment_status': '资料解析，未作实车适配核验', 'pending': pending,
        })
    return {'schema': 'vehicle-custom-pattern-fitment/v1', 'archive_version': archive['version'],
            'basis': rules['basis'], 'dimension_note': '尺寸按原标注保留字符串；原资料未明确单位，单位为null。',
            'pattern_count': len(records), 'patterns': records}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inspect_board(root):
    root = Path(root)
    archive = json.loads((root / ARCHIVE).read_text(encoding='utf-8'))
    sources = [{'file': ARCHIVE.as_posix(), 'sha256': digest(root / ARCHIVE)},
               {'file': PARSE_RULES.as_posix(), 'sha256': digest(root / PARSE_RULES)},
               {'file': 'nodes/F0.定制分析/src/pattern_board.py', 'sha256': digest(Path(__file__))}]
    for record in archive['patterns']:
        path = root / ARCHIVE.parent / record['pdf_file']
        assert path.resolve().parent == (root / ARCHIVE.parent).resolve()
        if digest(path) != record['pdf_sha256']:
            raise ValueError(f"版型PDF与档案哈希不一致：{record['pdf_file']}")
        sources.append({'file': path.relative_to(root).as_posix(), 'sha256': record['pdf_sha256']})
    rules = json.loads((root / PARSE_RULES).read_text(encoding='utf-8'))
    return {'archive': archive, 'sources': sources, 'fitments': parse_fitments(archive, rules)}


def render_board(root, info):
    root = Path(root)
    for source in info['sources']:
        if digest(root / source['file']) != source['sha256']:
            raise ValueError('版型展示来源在构建期间发生变化')
    records = []
    for r in info['archive']['patterns']:
        path = root / ARCHIVE.parent / r['pdf_file']
        with pymupdf.open(path) as doc:
            if len(doc) != 1:
                raise ValueError(f'版型必须为单页：{path}')
            page = doc[0]
            scale = 720 / max(page.rect.width, page.rect.height)
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))
            thumb = base64.b64encode(pixmap.tobytes('png')).decode('ascii')
        records.append({key: r.get(key, '') for key in
                        ['id', 'vehicle', 'make', 'model', 'actual_label', 'display_label', 'pdf_file', 'source_pdf',
                         'actual_page', 'dimension_review_status', 'pdf_sha256']})
        records[-1].update(thumbnail=thumb, pdf=base64.b64encode(path.read_bytes()).decode('ascii'))
        records[-1]['actual_label'] = r.get('display_label', r['actual_label'])
        records[-1]['fitment'] = next(f for f in info['fitments']['patterns'] if f['id'] == r['id'])
    data = json.dumps(records, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('&', '\\u0026')
    fitments = json.dumps(info['fitments'], ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('&', '\\u0026')
    return BOARD.replace('__PATTERN_DATA__', data).replace('__FITMENT_DATA__', fitments).replace('__VERSION__', html.escape(info['archive']['version']))


BOARD = r'''
<style>
.pattern-board{margin:18px 0 22px;padding:20px;background:#fff;border:1px solid var(--line);border-radius:8px;scroll-margin-top:16px}.pattern-top{display:flex;justify-content:space-between;align-items:start;gap:14px;flex-wrap:wrap}.pattern-top h2{font-size:20px;margin:0 0 7px}.pattern-intro{font-size:12px;color:#637e85;line-height:1.7}.pattern-tools{display:flex;gap:9px;flex-wrap:wrap;margin:16px 0 12px;align-items:center}.pattern-tools input{max-width:440px}.pattern-tools select{padding:7px 10px;border:1px solid #c3d1d5;border-radius:4px;background:white;font-size:12px}.pattern-tools span{font-size:12px;color:#637e85}.pattern-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.pattern-card{min-width:0;border:1px solid #dce7e8;border-radius:6px;overflow:hidden;background:#fff}.pattern-thumb{display:block;width:100%;height:180px;object-fit:contain;background:#f7faf9;padding:9px;cursor:zoom-in}.pattern-info{padding:12px}.pattern-info h3{font-size:14px;margin:0 0 6px;color:#173b44}.pattern-label{font-size:12px;color:#46636b;min-height:32px;line-height:1.6;overflow-wrap:anywhere}.pattern-file{font-size:10px;line-height:1.5;color:#789097;margin-top:8px;overflow-wrap:anywhere}.pattern-actions{display:flex;gap:8px;margin-top:10px}.pattern-warning{font-size:11px;background:#fff0da;color:#8c4e06;padding:6px 8px;border-radius:4px;line-height:1.6;margin-top:8px}.pattern-dialog{border:0;border-radius:8px;padding:0;width:min(1200px,94vw);max-width:94vw;height:90vh;max-height:90vh}.pattern-dialog::backdrop{background:#15363ec9}.pattern-modal-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap}.pattern-modal-head strong{flex:1;min-width:120px;font-size:14px}.pattern-dialog iframe{border:0;width:100%;height:calc(100% - 100px);background:#eef3f4}.pattern-modal-note{font-size:11px;color:#637e85;margin:8px 16px}.pattern-board .empty{grid-column:1/-1;text-align:center}.pattern-jump{font-size:12px;color:#087b74;text-decoration:none}
@media(max-width:1200px){.pattern-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:850px){.pattern-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.pattern-board{padding:14px}.pattern-tools input{max-width:none}}@media(max-width:520px){.pattern-grid{grid-template-columns:1fr}.pattern-tools>*{width:100%}.pattern-thumb{height:220px}}@media print{.pattern-tools,.pattern-actions,.pattern-dialog{display:none}.pattern-card{break-inside:avoid}}
</style>
<section class="pattern-board" id="pattern-board" aria-labelledby="pattern-heading">
<div class="pattern-top"><div><h2 id="pattern-heading">当前可用定制版型</h2><div class="pattern-intro">用户提供的版型资料 · 档案版本 __VERSION__ · Tesla 使用无散热版<br>版型图与 PDF 已内嵌，可离线预览和下载；年份来自标题编码解析；未标注项显示待确认。侧片长、高保留原值，单位待确认；不代表已核实实车适配。</div></div><a class="pattern-jump" href="#files">查看定制分析报告 ↓</a></div>
<div class="pattern-tools"><input id="pattern-search" type="search" placeholder="搜索车型、版型编号、尺寸…" aria-label="搜索定制版型"><select id="pattern-make" aria-label="按品牌筛选版型"><option value="">全部品牌</option></select><button class="action" id="pattern-reset">重置</button><button class="action" id="pattern-export">导出版型清单 CSV</button><button class="action" id="pattern-json-export">下载适配 JSON</button><span id="pattern-count" role="status" aria-live="polite"></span></div>
<div class="pattern-grid" id="pattern-grid"></div>
</section>
<dialog class="pattern-dialog" id="pattern-dialog" aria-labelledby="pattern-modal-title"><div class="pattern-modal-head"><strong id="pattern-modal-title"></strong><button class="action" id="pattern-modal-download">下载 PDF</button><button class="action" id="pattern-close">关闭预览</button></div><p class="pattern-modal-note" id="pattern-modal-note">如浏览器未显示 PDF，请使用“下载 PDF”。</p><iframe id="pattern-frame" title="单版型 PDF 预览"></iframe></dialog>
<script id="pattern-fitment-data" type="application/json">__FITMENT_DATA__</script>
<script id="pattern-board-data" type="application/json">__PATTERN_DATA__</script>
<script>
(()=>{
'use strict';
const items=JSON.parse(document.getElementById('pattern-board-data').textContent), byId=id=>document.getElementById(id), grid=byId('pattern-grid'), dialog=byId('pattern-dialog');
let visible=items, selected=null, previewUrl=null;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const pdfBlob=r=>{const raw=atob(r.pdf), bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));return new Blob([bytes],{type:'application/pdf'});};
function save(blob,name){const url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function download(r){save(pdfBlob(r),r.pdf_file);}
function preview(r){selected=r;byId('pattern-modal-title').textContent=r.pdf_file;byId('pattern-modal-note').textContent=(r.dimension_review_status?r.dimension_review_status+'。':'')+'如浏览器未显示 PDF，请使用“下载 PDF”。';if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(pdfBlob(r));byId('pattern-frame').src=previewUrl;dialog.showModal();}
for(const make of [...new Set(items.map(r=>r.make))].sort()){const o=node('option',make);o.value=make;byId('pattern-make').append(o);}
function render(){const q=byId('pattern-search').value.trim().toLocaleLowerCase(),make=byId('pattern-make').value;visible=items.filter(r=>(!make||r.make===make)&&(!q||[r.vehicle,r.actual_label,r.pdf_file,JSON.stringify(r.fitment)].join(' ').toLocaleLowerCase().includes(q)));grid.replaceChildren();byId('pattern-count').textContent=`${visible.length} / ${items.length} 个版型 · ${new Set(visible.map(r=>r.vehicle)).size} 个车型`;
for(const r of visible){const card=node('article',undefined,'pattern-card'),img=node('img');img.className='pattern-thumb';img.src='data:image/png;base64,'+r.thumbnail;img.alt=r.pdf_file+'版型图';img.loading='lazy';img.tabIndex=0;img.setAttribute('role','button');img.setAttribute('aria-label','预览 '+r.pdf_file);img.onclick=()=>preview(r);img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();preview(r);}};const info=node('div',undefined,'pattern-info');info.append(node('h3',r.vehicle),node('div',r.actual_label,'pattern-label'));const f=r.fitment,years=f.year_ranges.map(y=>y.start+'–'+y.end).join('、')||'待确认';info.append(node('div','年份区间：'+years+' · '+f.year_status,'pattern-label'),node('div','版本：'+(f.version||'未标注')+' · 门数：'+(f.doors||'待确认'),'pattern-label'),node('div','侧片长：'+f.side_panel_length+' · 侧片高：'+f.side_panel_height+'（单位待确认）','pattern-label'));if(f.pending.length)info.append(node('div',f.pending.join('；'),'pattern-warning'));if(r.dimension_review_status)info.append(node('div',r.dimension_review_status,'pattern-warning'));info.append(node('div',r.pdf_file,'pattern-file'));const actions=node('div',undefined,'pattern-actions'),open=node('button','预览 PDF','action'),dl=node('button','下载 PDF','action');open.onclick=()=>preview(r);dl.onclick=()=>download(r);actions.append(open,dl);info.append(actions);card.append(img,info);grid.append(card);}
if(!visible.length)grid.append(node('p','没有匹配的版型，请调整搜索词或品牌。','empty'));
}
byId('pattern-search').oninput=render;byId('pattern-make').onchange=render;byId('pattern-reset').onclick=()=>{byId('pattern-search').value='';byId('pattern-make').value='';render();};byId('pattern-close').onclick=()=>dialog.close();dialog.onclose=()=>{byId('pattern-frame').removeAttribute('src');if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;};byId('pattern-modal-download').onclick=()=>{if(selected)download(selected);};
byId('pattern-json-export').onclick=()=>{const full=JSON.parse(byId('pattern-fitment-data').textContent);save(new Blob([JSON.stringify({...full,pattern_count:visible.length,patterns:visible.map(r=>r.fitment)},null,2)+'\n'],{type:'application/json;charset=utf-8'}),'定制版型适配解析.json');};
byId('pattern-export').onclick=()=>{const quote=s=>'"'+String(s??'').replaceAll('"','""')+'"';const rows=[['品牌','车型','年份区间','年份状态','版本','门数','侧片长','侧片高','单位','版型标题','PDF文件名','需确认事项'],...visible.map(r=>[r.make,r.model,r.fitment.year_ranges.map(y=>y.start+'–'+y.end).join('、'),r.fitment.year_status,r.fitment.version,r.fitment.doors,r.fitment.side_panel_length,r.fitment.side_panel_height,'待确认',r.actual_label,r.pdf_file,r.fitment.pending.join('；')])];save(new Blob(['\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'定制版型清单.csv');};
render();
})();
</script>
'''
