import csv
import json
import sys
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(PROJECT / "code"), str(PROJECT.parents[1] / "lib")]

from us_pickup_lengths import apply_length_audit, years


def inputs():
    with (PROJECT / "data/us/super_duty_lengths.csv").open(encoding="utf-8-sig", newline="") as f:
        cells = list(csv.DictReader(f))
    rows = {}
    for c in cells:
        identity = c["来源ID"]
        span = identity.split()[-4]
        start = int(span[:4])
        generation = sum(start >= y for y in (1999, 2008, 2011, 2017, 2023))
        rows[identity] = {"DIMENSION-ID": identity, "YEAR": span, "L-IN": c["旧L-IN"],
                          "MAKE": "Ford", "MODEL": "F-250/F-350 Super Duty", "结构": "Pickup",
                          "CAB": c["CAB"], "BED": c["BED"], "分类": "皮卡", "版本": "",
                          "代际": f"gen{generation}", "W-IN": "80", "H-IN": "80"}
    return list(rows.values()), cells


def test_years_dimensions_and_migrations():
    rows, cells = inputs()
    result, migration = apply_length_audit(rows, cells)
    catalog = json.loads((PROJECT / "data/us/super_duty_length_sources.json").read_text(encoding="utf-8"))
    refs = {s["id"] for s in catalog["sources"]}
    for c in cells:
        assert set(c["依据"].split("|")) <= refs
        matches = [r for r in result if int(c["YEAR"]) in years(r["YEAR"])
                   and (r["CAB"], r["BED"]) == (c["CAB"], c["BED"]) and r["版本"] != "F-350"]
        assert [r["L-IN"] for r in matches] == ([c["L-IN"]] if c["处置"] == "采用" else [])
    assert len(cells) == 140
    assert any(r["YEAR"] == "1999-2001" and r["版本"] == "F-250" and r["L-IN"] == "243.3" for r in result)
    assert any(r["YEAR"] == "1999-2001" and r["版本"] == "F-350" and r["L-IN"] == "247.7" for r in result)
    assert any(r["YEAR"] == "2004" and r["L-IN"] == "231.9" for r in result)
    assert any(r["YEAR"] == "2005-2007" and r["L-IN"] == "261.8" for r in result)
    assert [(m["适用年份"], m["新DIMENSION-ID"]) for m in migration if not m["新DIMENSION-ID"]] == [("2025", "")]
    old = {r["DIMENSION-ID"]: years(r["YEAR"]) for r in rows}
    for m in migration:
        assert years(m["适用年份"]) <= old[m["旧DIMENSION-ID"]]


def test_incomplete_audit_rejected():
    rows, cells = inputs()
    with pytest.raises(ValueError, match="覆盖不完整"):
        apply_length_audit(rows, cells[:-1])
