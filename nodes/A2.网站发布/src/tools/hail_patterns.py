"""Add the provisional hail pattern project to the published pattern workspace."""
import json
import re
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import pymupdf


PROJECT_NAME = "防冰雹通用"
SOURCE_NAME = re.compile(r"([A-Z0-9]+(?:-[0-9]+)?)_HAIL(?:-画板 \d+)?\.pdf")


def make_record(site: Path, archive_name: str, filename: str, pdf: bytes) -> dict:
    match = SOURCE_NAME.fullmatch(filename)
    if not match:
        raise ValueError(f"Unexpected hail pattern file: {filename!r}")
    code = match[1]
    pattern_id = f"HAIL-{code}"
    with pymupdf.open(stream=pdf, filetype="pdf") as document:
        if document.page_count != 1:
            raise ValueError(f"Expected a single pattern page: {filename}")
        page = document[0]
        size = re.compile(rf"{re.escape(code)}\s*(?:-\s*)?(\d+)\s*[*×]\s*(\d+)")
        labels = [line.strip() for line in page.get_text().splitlines() if size.fullmatch(line.strip())]
        if len(labels) != 1:
            raise ValueError(f"Expected one size label for {code}: {labels}")
        label = labels[0]
        length, height = size.fullmatch(label).groups()
        bounds = pymupdf.Rect()
        for _, box in page.get_bboxlog():
            bounds |= pymupdf.Rect(box)
        margin = max(bounds.width, bounds.height) * 0.02
        clip = (bounds + (-margin, -margin, margin, margin)) & page.rect
        scale = 2000 / max(clip.width, clip.height)
        thumbnail = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=clip).tobytes("png")

    def save(content, suffix):
        relative = f"assets/custom-patterns/{pattern_id}-{sha256(content).hexdigest()[:16]}.{suffix}"
        (site / relative).write_bytes(content)
        return relative

    source_pdf = f"{archive_name}/{filename}"
    identity = dict(id=pattern_id, project="hail", vehicle=PROJECT_NAME, make="通用", model=PROJECT_NAME,
                    pdf_file=filename, source_pdf=source_pdf)
    fitment = dict(identity, year_ranges=[], year_status="通用版型", version=code, doors=None, pattern_code=code,
                   side_panel_length=length, side_panel_height=height, dimension_unit=None,
                   dimension_status="按版型标题解析", dimension_basis="长、高按图纸标题原文记录，单位待确认。",
                   title_dimensions=dict(length=length, height=height), additional_allowance=None,
                   source_label=label, source_page="1", pdf_sha256=sha256(pdf).hexdigest(),
                   fitment_status="暂定", pending=["暂定，未作实车适配核验"])
    return dict(identity, actual_label=label, actual_page="1", fitment=fitment,
                thumbnail=save(thumbnail, "png"), pdf=save(pdf, "pdf"))


def replace_once(page: str, old: str, new: str) -> str:
    if page.count(old) != 1:
        raise ValueError(f"Unexpected pattern workspace markup: {old}")
    return page.replace(old, new, 1)


def add_project_scope(page: str) -> str:
    if 'data-pattern-scope="hail"' in page:
        return page
    replacements = (
        ('data-pattern-scope="custom" aria-pressed="false">定制</button>',
         'data-pattern-scope="custom" aria-pressed="false">定制</button>\n'
         f'  <button class="action" type="button" data-pattern-scope="hail" aria-pressed="false">{PROJECT_NAME}</button>'),
        ("  scopedItems=scope==='all'?items:items.filter(r=>isGeneral(r)===(scope==='general'));",
         "  scopedItems=scope==='hail'?items.filter(r=>r.project==='hail'):\n"
         "    scope==='all'?items:items.filter(r=>isGeneral(r)===(scope==='general'));\n"
         "  document.querySelector('.pattern-footnote').hidden=scope==='hail';"),
        ("['侧片长',f.side_panel_length,'dimension'],['侧片高',f.side_panel_height,'dimension']",
         "[r.project==='hail'?'标题标注长':'侧片长',f.side_panel_length,'dimension'],"
         "[r.project==='hail'?'标题标注高':'侧片高',f.side_panel_height,'dimension']"),
        ("const f=r.fitment;if(f.dimension_status.includes('冲突'))",
         "const f=r.fitment;if(r.project==='hail')panel.append(node('div',f.fitment_status,'pattern-warning'));"
         "if(f.dimension_status.includes('冲突'))"),
        ("if(r.fitment.dimension_status.includes('冲突'))",
         "if(r.project==='hail')info.append(node('div',r.fitment.fitment_status,'pattern-warning'));"
         "if(r.fitment.dimension_status.includes('冲突'))"),
        ("\napplyScope('all');", "\napplyScope(new URLSearchParams(location.search).get('project')==='hail'?'hail':'all');"),
    )
    for old, new in replacements:
        page = replace_once(page, old, new)
    return page


def install_hail_patterns(site: Path, archive: Path) -> dict:
    path = site / "custom-analysis.html"
    page = add_project_scope(path.read_text(encoding="utf-8"))
    assets = site / "assets/custom-patterns"
    assets.mkdir(parents=True, exist_ok=True)
    with ZipFile(archive) as bundle:
        sources = [(member.filename if member.flag_bits & 2048 else member.filename.encode("cp437").decode("gb18030"),
                    member) for member in bundle.infolist()]
        if not sources:
            raise ValueError("The hail pattern archive is empty")
        records = [make_record(site, archive.name, filename, bundle.read(member))
                   for filename, member in sorted(sources, key=lambda source: source[0])]

    def edit_data(name, update):
        nonlocal page
        pattern = rf'(<script id="{name}" type="application/json">)(.*?)(</script>)'
        match, = re.finditer(pattern, page, re.DOTALL)
        data = update(json.loads(match[2]))
        serialized = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
        page = page[:match.start(2)] + serialized + page[match.end(2):]
        return data

    combined = edit_data("pattern-board-data", lambda old: [r for r in old if r.get("project") != "hail"] + records)
    if len({r["id"] for r in combined}) != len(combined):
        raise ValueError("Duplicate pattern ID")
    edit_data("pattern-fitment-data", lambda metadata: dict(metadata, pattern_count=len(combined)))
    path.write_text(page, encoding="utf-8", newline="\n")
    return {"project": PROJECT_NAME, "status": "暂定", "patterns": [record["id"] for record in records],
            "pattern_assets": [record[key] for record in records for key in ("pdf", "thumbnail")]}
