import base64
import hashlib
import io
import json
import re
import runpy
import sys
import tarfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pymupdf
from PIL import Image

WORK = Path(__file__).resolve().parent
ROOT = WORK.parents[2]
PROJECT = ROOT / 'nodes/A2.网站发布'
SOURCE = ROOT.parent / 'Car Cover Cloth Simulation/PDF/通用'
sys.path.insert(0, str(PROJECT / 'src'))
from run import RunBatch, sha256, site_file_list, source_hashes
from tools.ecs_site_install import read_release, same_files
from tools.validate_publish_site import validate_publish_site


def embedded(page, name):
    pattern = re.compile(r'(<script id="' + name + r'" type="application/json">)(.*?)(</script>)', re.S)
    (match,) = pattern.finditer(page)
    return pattern, json.loads(match[2])


def replace_data(page, pattern, value):
    data = json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('&', '\\u0026')
    return pattern.sub(lambda match: match[1] + data + match[3], page)


def restore_directory(page):
    # The site theme hides the original directory. Keep all pattern choices accessible.
    style = '''<style>
@media screen {
  .car-glass #pattern-board .pattern-directory { display: flex; }
  .car-glass #pattern-board .pattern-workbench { grid-template-columns: minmax(160px, 230px) minmax(280px, 1fr) minmax(205px, 270px); }
}
@media screen and (max-width: 850px) {
  .car-glass #pattern-board .pattern-workbench { grid-template-columns: 170px minmax(0, 1fr); }
}
</style>'''
    return page.replace('</head>', style + '</head>', 1)


def new_pattern(path, pdf, asset_dir, render):
    with pymupdf.open(stream=pdf, filetype='pdf') as doc:
        (page,) = tuple(doc)
        code = path.name.split('_', 1)[0]
        (label,) = [line.strip() for line in page.get_text().splitlines() if line.startswith(code + ' |')]
        length, height = re.search(r'\|\s*(\d+)\s*-\s*(\d+)', label).groups()
        full, side = render(page)
    pattern_id = 'GEN-' + code
    group = '通用' + path.parent.name
    pdf_sha = hashlib.sha256(pdf).hexdigest()

    def save(kind, content, suffix):
        digest = hashlib.sha256(content).hexdigest()[:16]
        target = asset_dir / f'{pattern_id}-{kind}-{digest}.{suffix}'
        with target.open('xb') as stream:
            stream.write(content)
        return target.relative_to(asset_dir.parents[1]).as_posix()

    def image_asset(kind, encoded):
        with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
            output = io.BytesIO()
            image.save(output, 'WEBP', lossless=True)
        return save(kind, output.getvalue(), 'webp')

    source = '通用/' + path.relative_to(SOURCE).as_posix()
    record = dict(id=pattern_id, vehicle=group, make='通用', model=path.parent.name,
                  pdf_file=path.name, actual_label=label, source_pdf=source, actual_page='1')
    record['fitment'] = dict(id=pattern_id, vehicle=group, make='通用', model=path.parent.name,
        year_ranges=[], year_status='通用版型', version=code, doors=None, pattern_code=code,
        side_panel_length=length, side_panel_height=height, dimension_unit=None,
        dimension_basis='按图纸标题记录长、高与附加量', title_dimensions=dict(length=length, height=height),
        dimension_status='按版型标题解析', additional_allowance=re.search(r'\([^)]*\)', label)[0] if '(' in label else None,
        source_label=label, pdf_file=path.name, pdf_sha256=pdf_sha, source_pdf=source, source_page='1',
        fitment_status='通用版型图纸', pending=[])
    record.update(thumbnail=image_asset('full', full), side_image=image_asset('side', side), pdf=save('pdf', pdf, 'pdf'))
    return record


def main():
    baseline = WORK / 'baseline'
    with tarfile.open(WORK / 'baseline.tar.gz') as archive:
        archive.extractall(baseline, filter='data')
    manifest = baseline / 'release-manifest.json'
    assert manifest.read_bytes() == (WORK / manifest.name).read_bytes()
    original = read_release(manifest.read_bytes())
    site = baseline / 'car'
    assert same_files(site, original['files'])
    page_path = site / 'custom-analysis.html'
    page = page_path.read_bytes().decode('utf-8')
    board_pattern, records = embedded(page, 'pattern-board-data')
    fitment_pattern, metadata = embedded(page, 'pattern-fitment-data')
    sources = sorted(p for p in SOURCE.rglob('*.pdf') if p.name.endswith('-版型.pdf') or p.name == '5XL_0928.pdf')
    assert len(sources) == 12
    renderer = ROOT / 'nodes/F0.定制分析/src/pattern_board.py'
    render = runpy.run_path(str(renderer))['pattern_images']
    new = [new_pattern(p, p.read_bytes(), site / 'assets/custom-patterns', render) for p in sources]
    assert len({r['id'] for r in records + new}) == len(records) + len(new)
    page = replace_data(page, board_pattern, records + new)
    metadata['pattern_count'] = len(records) + len(new)
    page = replace_data(page, fitment_pattern, metadata)
    page = page.replace('当前可用定制版型', '定制与通用版型', 1).replace('按品牌筛选版型', '按品牌或通用版型筛选', 1)
    page = page.replace('个车型`', '组车型或通用版型`', 1)
    page = page.replace("const years=f=>", "const years=f=>f.year_status==='通用版型'?'—':", 1)
    page = page.replace("const version=f=>", "const version=f=>f.year_status==='通用版型'?f.version:", 1)
    page_path.write_bytes(restore_directory(page).encode('utf-8'))
    files = site_file_list(site)
    differences = {f['path'] for f in files if original['files'].get(f['path']) != f['sha256']}
    assert differences == {'custom-analysis.html'} | {r[k] for r in new for k in ('thumbnail', 'side_image', 'pdf')}
    assert set(original['files']) <= {f['path'] for f in files}
    for record in new:
        assert sha256(site / record['pdf']) == record['fitment']['pdf_sha256']
        for key in ('thumbnail', 'side_image'):
            with Image.open(site / record[key]) as image:
                image.verify()
    validation = validate_publish_site(site)
    (WORK / 'new-patterns.json').write_text(json.dumps(new, ensure_ascii=False), encoding='utf-8')
    print(f'Prepared {len(new)} PDFs and {len(new)*2} preview images; {len(records)} existing patterns.')
    return manifest, sources, renderer, site, files, validation, new


def record_candidate(manifest, sources, renderer, site, files, validation, new):
    browser = json.loads((WORK / 'browser.json').read_bytes())
    assert browser['verified'] == len(new) and browser['page_sha256'] == sha256(site / 'custom-analysis.html')
    data = json.loads((site / 'data/generated/size-match-data.json').read_bytes())
    with RunBatch.create(PROJECT / 'artifacts', 'website-patterns', PROJECT / 'data') as batch:
        batch.input(manifest, 'ecs-release-manifest.json')
        batch.input(Path(__file__), 'prepare.py')
        batch.input(renderer, 'pattern_board.py')
        for path, record in zip(sources, new, strict=True):
            assert sha256(path) == record['fitment']['pdf_sha256']
            batch.input(path, path.name)
        archive = batch.extra('website.zip', compress=False)
        with ZipFile(archive, 'x', compression=ZIP_DEFLATED, compresslevel=4) as bundle:
            for item in files:
                bundle.write(site / item['path'], item['path'])
        candidate = dict(parent_manifest=sha256(manifest), origin=data['origin'], files=files,
                         archive=sha256(archive), sources=source_hashes(),
                         charts={'added_patterns': [r['id'] for r in new]}, browser=browser, validation=validation)
        batch.output('网站界面候选.json').write_text(json.dumps(candidate, ensure_ascii=False), encoding='utf-8')
        batch.finish({'status': 'passed', 'basis': 'ecs-release', 'site_files': len(files)})
        print(batch.directory.resolve())


if __name__ == '__main__':
    if sys.argv[1:] == ['--candidate']:
        manifest = WORK / 'baseline/release-manifest.json'
        site = manifest.parent / 'car'
        new = json.loads((WORK / 'new-patterns.json').read_bytes())
        sources = [SOURCE / r['source_pdf'].split('/', 1)[1] for r in new]
        record_candidate(manifest, sources, ROOT / 'nodes/F0.定制分析/src/pattern_board.py', site,
                         site_file_list(site), validate_publish_site(site), new)
    else:
        main()
