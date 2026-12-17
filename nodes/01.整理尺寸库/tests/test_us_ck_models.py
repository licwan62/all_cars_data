import json
import shutil
import sys
from pathlib import Path

import pytest

PROJECT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(PROJECT / "code"), str(PROJECT.parents[1] / "lib")]
from us_ck_models import apply_ck_dimensions, build_ck_tables, model_index, model_scope
from us_model_splits import fingerprint


def reviewed_parents(directory):
    data = PROJECT / "data/us/chevrolet_ck"
    shutil.copytree(data, directory)
    path = directory / "sources.json"
    rules = json.loads(path.read_text(encoding="utf-8"))
    parents = []
    for label, year, cab, bed, gen, variant in [
        ("longhorn", "1972", "Regular", "8.5", "gen2", "Longhorn"),
        ("stepside", "1972", "Regular", "9", "gen2", ""),
        ("rv", "1987-1988", "Regular", "6.5", "gen3", "R/V"),
        ("extended", "1988-1989", "Extended", "6.5", "gen4", ""),
        ("drw", "1992", "Extended", "8", "gen4", "DRW"),
        ("classic", "1999-2000", "Crew", "8", "gen4", "DRW"),
    ]:
        parents.append(dict(zip(
            ["DIMENSION-ID", "YEAR", "CAB", "BED", "代际", "版本", "MAKE", "MODEL"],
            [label, year, cab, bed, gen, variant, "Chevrolet", "C/K"],
        )))
    rules["parent_fingerprints"] = {r["DIMENSION-ID"]: fingerprint(r) for r in parents}
    rules["parent_constraints"] = {"drw": {"rear_wheels": "DRW"}, "classic": {"rear_wheels": "DRW", "drive": "4WD", "series": "3500"}}
    path.write_text(json.dumps(rules, ensure_ascii=False), encoding="utf-8")
    return parents


def test_factory_catalog_and_scoped_matches(tmp_path):
    folder = tmp_path / "ck"
    parents = reviewed_parents(folder)
    facts, links = build_ck_tables(parents, folder)
    catalog = {r["MODEL"]: r for r in model_index(facts)}
    assert set(catalog) == {
        "C10", "K10", "C20", "K20", "C30", "K30", "R10", "V10", "R20", "V20", "R30", "V30",
        "R2500", "R3500", "V3500", "C1500", "K1500", "C2500", "K2500", "C3500", "K3500",
    }
    assert catalog["R2500"]["原厂目录已见车型年"] == "1989"
    assert catalog["K1500"]["仅工程目录车型年"] == "1999"
    assert "2000" not in catalog["K1500"]["原厂目录已见车型年"]
    assert sum(int(r["已收录配置数"]) for r in catalog.values()) == len(facts)
    assert {int(r["YEAR"]) for r in facts} == set(range(1960, 2001))
    assert all(not r["L-IN"] or r["尺寸口径"] for r in facts)
    confirmed = {(r["原DIMENSION-ID"], r["YEAR"], r["MODEL"]) for r in links if r["核对结果"] == "已核配置"}
    assert {m for k, y, m in confirmed if k == "longhorn"} == {"C20", "C30"}
    assert {m for k, y, m in confirmed if k == "stepside"} == {"C30"}
    assert {m for k, y, m in confirmed if k == "rv"} == {"R10", "V10"}
    assert not any(k == "extended" and y == "1988" for k, y, m in confirmed)
    assert ("extended", "1989", "C2500") in confirmed
    assert {m for k, y, m in confirmed if k == "drw"} == {"C3500", "K3500"}
    assert {r["MODEL"] for r in links if r["原DIMENSION-ID"] == "classic"} == {"K3500"}
    assert {r["核对结果"] for r in links if r["原DIMENSION-ID"] == "classic"} == {"待核供售及后轮", "待核后轮"}
    longhorn = {r["MODEL"]: r["H-IN"] for r in facts if r["YEAR"] == "1972" and r["版本"] == "Longhorn"}
    assert longhorn == {"C20": "69.25", "C30": "69.5"}
    unrelated = dict(parents[0], MAKE="GMC", **{"DIMENSION-ID": "unrelated"})
    rebuilt = apply_ck_dimensions([*parents, unrelated], facts)
    assert rebuilt[0] == unrelated
    assert not {r["DIMENSION-ID"] for r in parents} & {r["DIMENSION-ID"] for r in rebuilt}
    children = {r["DIMENSION-ID"]: r for r in rebuilt[1:]}
    assert {r["MODEL"] for r in children.values()} == set(catalog)
    assert set(children) == {r["正式DIMENSION-ID"] for r in facts if r["L-IN"]}
    assert all(not r["正式DIMENSION-ID"] for r in facts if r["核实范围"].startswith("工程目录"))
    provisional = [r for r in children.values() if "待核" in r["迭代状态"]]
    assert len(provisional) == 1 and provisional[0]["MODEL"] == "R2500"
    with pytest.raises(ValueError, match="独立尺寸身份冲突"):
        apply_ck_dimensions(rebuilt, facts)


def test_source_year_and_parent_changes_fail_closed(tmp_path):
    folder = tmp_path / "ck"
    parents = reviewed_parents(folder)
    with pytest.raises(ValueError, match="组合尺寸行已变更"):
        build_ck_tables(parents[1:], folder)
    path = folder / "sources.json"
    rules = json.loads(path.read_text(encoding="utf-8"))
    rules["sources"]["B01"]["year"] = 1973
    path.write_text(json.dumps(rules, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(ValueError, match="车型年或目录页不符"):
        build_ck_tables(parents, folder)
    for model, year in [("C10", 1988), ("C1500", 1987), ("R30", 1992), ("C3500HD", 2000)]:
        with pytest.raises(ValueError):
            model_scope(model, year)
