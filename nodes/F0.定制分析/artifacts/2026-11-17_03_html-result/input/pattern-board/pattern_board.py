"""Immutable, self-contained pattern gallery for the F0 reading page."""
import base64
import hashlib
import html
import json
import re
import io
from pathlib import Path

import pymupdf
from PIL import Image, ImageChops

ARCHIVE = Path('nodes/F0.定制分析/data/pdf/定制版型档案.json')
PARSE_RULES = ARCHIVE.parent.parent / '版型解析规则.json'
FITMENT_JSON = '定制版型适配解析.json'
BOARD_TEMPLATE = Path(__file__).with_name('pattern_board.html')


def pattern_images(page):
    """Crop actual PDF pixels; retain annotations and render a separate side view."""
    scale = 2000 / max(page.rect.width, page.rect.height)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
    image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)

    def trim(im):
        ink = ImageChops.difference(im, Image.new('RGB', im.size, 'white')).convert('L')
        box = ink.point(lambda p: 255 if p > 35 else 0).getbbox()
        if box:
            x0, y0, x1, y1 = box
            return im.crop((max(0, x0-16), max(0, y0-16), min(im.width, x1+16), min(im.height, y1+16)))
        return im

    # Green pattern outlines form two separated drawing regions in these PDFs.
    # Split in the empty gap, keeping the lower region's dimension annotations.
    pixels = image.load()
    green_rows = [y for y in range(image.height) if any(
        pixels[x, y][1] > pixels[x, y][0] + 25 and pixels[x, y][1] > pixels[x, y][2] + 15
        for x in range(0, image.width, 2))]
    gaps = [(b-a, a, b) for a, b in zip(green_rows, green_rows[1:]) if b-a > image.height * .035]
    side = image
    if gaps:
        _, a, b = max(gaps)
        side = image.crop((0, (a+b)//2, image.width, image.height))

    def encode(im):
        stream = io.BytesIO()
        trim(im).save(stream, format='PNG', optimize=True)
        return base64.b64encode(stream.getvalue()).decode('ascii')

    return encode(image), encode(side)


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
               {'file': BOARD_TEMPLATE.relative_to(root).as_posix(), 'sha256': digest(BOARD_TEMPLATE)},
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
            thumb, side = pattern_images(page)
        records.append({key: r.get(key, '') for key in
                        ['id', 'vehicle', 'make', 'model', 'actual_label', 'display_label', 'pdf_file', 'source_pdf',
                         'actual_page', 'dimension_review_status', 'pdf_sha256']})
        records[-1].update(thumbnail=thumb, side_image=side, pdf=base64.b64encode(path.read_bytes()).decode('ascii'))
        records[-1]['actual_label'] = r.get('display_label', r['actual_label'])
        records[-1]['fitment'] = next(f for f in info['fitments']['patterns'] if f['id'] == r['id'])
    data = json.dumps(records, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('&', '\\u0026')
    fitments = json.dumps(info['fitments'], ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('&', '\\u0026')
    return BOARD.replace('__PATTERN_DATA__', data).replace('__FITMENT_DATA__', fitments).replace('__VERSION__', html.escape(info['archive']['version']))


BOARD = BOARD_TEMPLATE.read_text(encoding='utf-8')
