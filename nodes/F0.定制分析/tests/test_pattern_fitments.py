import json
import runpy
from pathlib import Path


def test_parse_preserves_uncertainty_variants_and_drawing_conflicts():
    node = Path(__file__).resolve().parents[1]
    module = runpy.run_path(str(node / 'src/pattern_board.py'))
    archive = json.loads((node / 'data/pdf/定制版型档案.json').read_text(encoding='utf-8'))
    rules = json.loads((node / 'data/版型解析规则.json').read_text(encoding='utf-8'))
    result = module['parse_fitments'](archive, rules)
    rows = {r['id']: r for r in result['patterns']}
    assert result['pattern_count'] == len(rows) == 31
    assert rows['PAT-027']['year_ranges'] == [{'start': '1965', 'end': '2004'}]
    assert rows['PAT-022']['pattern_code'] == '02080426'
    assert rows['PAT-022']['year_ranges'] == [{'start': '2004', 'end': '2026'}]
    assert rows['PAT-001']['year_ranges'] == []
    assert rows['PAT-001']['doors'] == '2'
    assert rows['PAT-030']['doors'] == '4'
    assert rows['PAT-031']['doors'] == '2'
    assert rows['PAT-017']['version'] == 'C3&C8'
    assert rows['PAT-019']['year_ranges'] == []
    assert rows['PAT-005']['side_panel_length'] == '510'
    assert rows['PAT-005']['side_panel_height'] == '135'
    assert rows['PAT-005']['title_dimensions'] == {'length': '475', 'height': '130'}
    assert rows['PAT-018']['side_panel_length'] == '455'
    assert rows['PAT-018']['title_dimensions']['length'] == '450'
    assert all(r['dimension_unit'] is None for r in rows.values())
    assert rows['PAT-001']['side_panel_length'] == '440'
    assert rows['PAT-001']['additional_allowance'] == '(+12x2)'
