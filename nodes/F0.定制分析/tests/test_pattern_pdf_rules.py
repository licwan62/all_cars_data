"""Manual page mappings must identify the actual source pattern unambiguously."""
import json
import re
import importlib.util
from pathlib import Path

import pymupdf


def test_pattern_names_preserve_variants_and_leading_zero_codes():
    node = Path(__file__).resolve().parents[1]
    spec = importlib.util.spec_from_file_location('pattern_split', node / 'src/split_pattern_pdfs.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    rules = json.loads((node / 'data/版型拆分规则.json').read_text(encoding='utf-8'))['patterns']
    names = {r['id']: module.pattern_filename(r) for r in rules}
    assert len(set(names.values())) == 31
    assert names['PAT-017'] == 'Chevrolet Corvette_C3&C8_475-115.pdf'
    assert names['PAT-019'] == 'Porsche 911_B_430-115.pdf'
    assert names['PAT-021'] == 'Toyota Prius_02261217_460-130.pdf'
    assert names['PAT-004'] == 'Tesla Model 3_475-130.pdf'
    assert names['PAT-030'] == 'MINI Cooper_4DR_32001426_405-125.pdf'
    assert names['PAT-031'] == 'MINI Cooper_2DR_32001426_390-125.pdf'
    assert names['PAT-013'] == 'Subaru Outback_SP_445-125.pdf'
    assert next(r['model'] for r in rules if r['id'] == 'PAT-013') == 'Outback Sport'


def test_pattern_page_identity_and_coverage():
    node = Path(__file__).resolve().parents[1]
    config = json.loads((node / 'data/版型拆分规则.json').read_text(encoding='utf-8'))
    rules = config['patterns']
    sources = node / config['source_directory']
    assert len(rules) == 31
    assert len({r['id'] for r in rules}) == 31
    assert len({(r['source_pdf'], r['actual_page']) for r in rules}) == 31
    normalize = lambda s: re.sub(r'\s+', '', s).lower().replace('x', '*')
    for rule in rules:
        assert rule['vehicle'] == rule['make'] + ' ' + rule['model']
        with pymupdf.open(sources / rule['source_pdf']) as doc:
            assert normalize(rule['actual_label']) in normalize(doc[rule['actual_page']-1].get_text())
    for name in {r['source_pdf'] for r in rules}:
        with pymupdf.open(sources / name) as doc:
            expected = {1} if name == 'DODGE-CHALLENGER.pdf' else set(range(1, len(doc)+1))
            assert {r['actual_page'] for r in rules if r['source_pdf'] == name} == expected
