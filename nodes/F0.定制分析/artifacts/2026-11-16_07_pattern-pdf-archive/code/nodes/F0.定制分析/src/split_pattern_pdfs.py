"""Split manually mapped reference patterns, validating every page by rendering."""
import hashlib
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pymupdf
from pypdf import PdfReader, PdfWriter

NODE = Path(__file__).resolve().parents[1]
ROOT = NODE.parents[1]
sys.path.insert(0, str(ROOT / 'lib'))
from artifact_batch import RunBatch, sha256
from node_paths import node_output


def compact(value):
    return re.sub(r'\s+', '', value).lower().replace('×', '*').replace('x', '*')


def pattern_filename(rule):
    if 'filename' in rule:
        filename = rule['filename']
        if not re.fullmatch(r'[^/\\:*?"<>|]+\.pdf', filename):
            raise ValueError(f"无效版型文件名：{rule['id']}")
        return filename
    label = rule['actual_label'].strip()
    # Match complete make/model prefixes, tolerating spaces or hyphens in titles.
    def prefix_pattern(value):
        return r'[\s-]*'.join(re.escape(word) for word in value.split())
    candidates = [rule['vehicle'], rule['model']]
    for prefix in candidates:
        match = re.match(prefix_pattern(prefix) + r'(?=$|[\s|\-])', label, re.I)
        if match:
            label = label[match.end():].strip(' |-')
            break
    # Some titles concatenate make and model, e.g. PORSCHE911-B.
    combined = rule['make'] + rule['model']
    label = re.sub(r'^' + re.escape(combined) + r'(?=$|[\s|\-])', '', label, flags=re.I).strip(' |-')
    size = re.search(r'\d{3}\s*[-*×]\s*\d{3}', label)
    if size is None:
        raise ValueError(f"标题缺少尺寸：{rule['id']}")
    variant = label[:size.start()].strip(' |-')
    dimensions = re.sub(r'\s+', '', label[size.start():])
    parts = [rule['vehicle']]
    if rule.get('doors'):
        parts.append(rule['doors'])
    if variant:
        parts.append(variant)
    parts.append(dimensions)
    # Windows reserves these characters; preserve their readable full-width forms.
    substitutions = str.maketrans({'/': '／', '\\': '＼', ':': '：', '*': '×', '?': '？', '"': '＂', '<': '＜', '>': '＞', '|': '-'})
    return '_'.join(parts).translate(substitutions).rstrip(' .') + '.pdf'


def main():
    rules = json.loads((NODE / 'data/版型拆分规则.json').read_text(encoding='utf-8'))
    sources = NODE / 'data/pdf'
    originals = NODE / rules.get('source_directory', 'data/pdf')
    previous_file = sources / '定制版型档案.json'
    previous = json.loads(previous_file.read_text(encoding='utf-8')) if previous_file.exists() else {'patterns': []}
    pipeline = json.loads((ROOT / 'pipeline.json').read_text(encoding='utf-8'))
    upstream = next(n for n in pipeline['nodes'] if n['id'] == 'size-calculation')
    full_path = node_output(ROOT, upstream) / 'US/全量/全量表.json'
    full = json.loads(full_path.read_text(encoding='utf-8'))
    mi, mo = full['columns'].index('MAKE'), full['columns'].index('MODEL')
    valid = {(r[mi], r[mo]) for r in full['rows']}
    for r in rules['patterns']:
        assert (r['make'], r['model']) in valid
        assert r['vehicle'] == r['make'] + ' ' + r['model']
    inventory = []
    # Only inventoried originals are sources, never generated single-pattern PDFs.
    for name in rules['source_files']:
        path = originals / name
        with pymupdf.open(path) as doc:
            used = {r['actual_page'] for r in rules['patterns'] if r['source_pdf'] == path.name}
            inventory.append({'file': path.relative_to(ROOT).as_posix(), 'sha256': sha256(path),
                              'page_count': len(doc), 'selected_pages': sorted(used),
                              'unselected_pages': [i for i in range(1, len(doc)+1) if i not in used]})
    with RunBatch.create(NODE / 'artifacts', 'pattern-pdf-archive', data_dir=NODE / 'data', day=datetime.now(ZoneInfo('Asia/Shanghai')).date()) as batch:
        batch.input(full_path)
        records = []
        for rule in rules['patterns']:
            src = originals / rule['source_pdf']
            page_index = rule['actual_page'] - 1
            reader = PdfReader(src)
            logical = pattern_filename(rule)
            dest = batch.output(logical)
            writer = PdfWriter()
            writer.add_page(reader.pages[page_index])
            with dest.open('wb') as stream:
                writer.write(stream)
            with pymupdf.open(src) as original, pymupdf.open(dest) as split:
                a, b = original[page_index], split[0]
                text = a.get_text()
                assert len(split) == 1
                assert compact(rule['actual_label']) in compact(text), (rule['id'], text)
                assert a.rect == b.rect and a.rotation == b.rotation
                scale = min(1, 1600 / max(a.rect.width, a.rect.height))
                pa, pb = a.get_pixmap(matrix=pymupdf.Matrix(scale, scale)), b.get_pixmap(matrix=pymupdf.Matrix(scale, scale))
                assert (pa.width, pa.height, pa.samples) == (pb.width, pb.height, pb.samples), rule['id']
                render_hash = hashlib.sha256(pa.samples).hexdigest()
            title_edit = None
            if rule.get('doors'):
                # Add the user-specified door variant beside the existing title.
                # Preserve the drawing and all original title/dimension text.
                with pymupdf.open(dest) as edited:
                    page = edited[0]
                    spans = [s for b in page.get_text('dict')['blocks'] if 'lines' in b
                             for line in b['lines'] for s in line['spans']]
                    title = next(s for s in spans if '32001426' in s['text'])
                    position = (title['bbox'][2] + title['size'] * 0.4, title['origin'][1])
                    unit = page.rect.width / page.mediabox.width
                    page.insert_text((position[0] / unit, position[1] / unit), rule['doors'],
                                     fontsize=title['size'] / unit, fontname='helv')
                    edited.set_metadata({**edited.metadata, 'title': rule['vehicle'] + ' ' + rule['display_label']})
                    payload = edited.tobytes(garbage=4, deflate=True)
                dest.write_bytes(payload)
                with pymupdf.open(src) as original, pymupdf.open(dest) as edited:
                    assert rule['doors'] in edited[0].get_text()
                    text = edited[0].get_text()
                    a, b = original[page_index], edited[0]
                    clip = pymupdf.Rect(0, title['bbox'][3] + title['size'], a.rect.width, a.rect.height)
                    pa = a.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=clip)
                    pb = b.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=clip)
                    assert pa.samples == pb.samples, '标题以外的版型图发生变化'
                title_edit = {'basis': '用户补充门数：390-125为2DR，405-125为4DR',
                              'operation': '原始标题旁增加门数标注；原文字与版型图保留',
                              'drawing_render_validation': 'identical_below_title'}
            records.append({**rule, 'availability': '用户提供的当前可用版型',
                            'source_path': src.relative_to(ROOT).as_posix(), 'source_sha256': sha256(src),
                            'pdf_file': logical,
                            'pdf_sha256': sha256(dest), 'pdf_page_count': 1,
                            'extracted_page_text': text, 'title_edit': title_edit,
                            'render_validation': {'status': 'identical_before_title_annotation' if title_edit else 'identical', 'scale': scale, 'pixel_sha256': render_hash},
                            'fitment_status': '未作实车适配核验', 'dimension_unit': None})
        archive = {'schema': 'vehicle-custom-pattern-archive/v1', 'version': batch.version,
                   'basis': '用户提供资料；按PDF实际标识及页码纠正清单，经用户授权',
                   'scope': '独立参考资料整理；未重算定制分析或发布NAS；尺寸单位未推断',
                   'pattern_count': len(records), 'sources': inventory, 'patterns': records,
                   'pdf_directory': sources.relative_to(ROOT).as_posix(),
                   'naming_rule': '标准车型_版型或版本_尺寸.pdf；删除标题中重复的车型，无版本时省略该段；保留编号和附加尺寸，星号采用×',
                   'model_standardization': {'source': full_path.relative_to(ROOT).as_posix(), 'sha256': sha256(full_path), 'columns': ['MAKE', 'MODEL']},
                   'tesla_variant': '无散热，来源TESLA-XY3S.pdf',
                   'file_resolution': 'data/pdf中的当前档案按pdf_file相对路径读取；历史档案按pdf_directory及同批run.json的outputs/sha256追溯'}
        batch.output('定制版型档案.json').write_text(json.dumps(archive, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
        lines = ['# 定制版型拆分核对', '', '已按 PDF 实际标识拆分31个版型。原始资料在data/参考/版型原始PDF保留可重建依据，data/pdf只保留31份单版型。所有单页在标题补注前均通过原页与拆分页逐像素一致校验；MINI Cooper按用户补充390-125为2DR、405-125为4DR，新增门数标题后单独核对版型图区像素一致。', '',
                 '数字标识保留为字符串（含前导零）；尺寸保留原文，单位不作推断；不代表已核验车型年份或实车适配。', '',
                 '|序号|车型|实际版型标识|原PDF页码|清单差异|', '|---|---|---|---|---|']
        for r in records:
            lines.append(f"|{r['id']}|{r['vehicle']}|{r.get('display_label', r['actual_label']).replace('|', '/')}|{r['actual_page']}|{r['correction'] or '无'}|")
        lines += ['', 'Tesla采用TESLA-XY3S.pdf无散热版；不采用TESLA-XY3S_带散热.pdf。Wrangler采用标识增强版；DODGE-CHALLENGER.pdf第2、3页不属于指定版型页，保留在原文件中。', '',
                  '当前31份PDF、JSON档案及本说明写入data/pdf。命名：标准车型_版型或版本_尺寸.pdf；标题中重复车型去除，无版本时省略该段，保留原编号和附加尺寸。MAKE和MODEL逐项匹配当前A0全量表。', '',
                  '重建命令：`python nodes/F0.定制分析/src/split_pattern_pdfs.py`。档案为独立参考整理批次，不替代F0正式分析接口。']
        batch.output('拆分核对说明.md').write_text('\n'.join(lines)+'\n', encoding='utf-8')
        targets = {name: sources / name for name in batch.outputs}
        if len({pattern_filename(r) for r in rules['patterns']}) != len(records):
            raise ValueError('版型文件名重复')
        if set(targets) & set(rules['source_files']):
            raise ValueError('版型文件名与原始资料冲突')
        record = batch.finish({'status': 'passed', 'pattern_count': len(records),
                               'pixel_identical_pages_before_title_annotation': len(records),
                               'title_annotated_pages': sum(bool(r['title_edit']) for r in records)}, publish_paths=targets)
        # Remove only the explicitly inventoried originals and replaced generated files.
        stale = {r['pdf_file']: r['pdf_sha256'] for r in previous['patterns'] if r['pdf_file'] not in targets}
        stale.update({name: sha256(originals / name) for name in rules['source_files'] if originals != sources})
        for name, digest in stale.items():
            path = sources / name
            assert path.resolve().parent == sources.resolve()
            if path.exists():
                if sha256(path) != digest:
                    raise ValueError(f'待清理文件已被修改：{name}')
                path.unlink()
        print(json.dumps({'batch': record['batch'], 'patterns': len(records)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
