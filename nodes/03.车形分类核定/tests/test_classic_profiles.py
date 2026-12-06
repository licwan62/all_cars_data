import csv
import json
import sys
from pathlib import Path

NODE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(NODE / "code"))
import pytest
from build_cover_shape_output import apply_reviewed_shapes, publish_shape_names


def test_chinese_profile_and_classic_boundaries():
    with (NODE / "data/cover_shape/classic_profiles.csv").open(encoding="utf8") as handle:
        rules = list(csv.DictReader(handle))
    cases = [
        ("Ford", "Model T", "1923", "Convertible", "古董车"),
        ("Ford", "V-8", "1940", "Sedan", "圆润翼子板车"),
        ("Buick", "Roadmaster", "1946-1947", "Coupe", "圆润翼子板车"),
        ("Cadillac", "DeVille", "1968-1970", "Sedan", "大型经典车"),
        ("Cadillac", "DeVille", "1976-1977", "Sedan", "常规三厢"),
        ("Ford", "Model T", "1923", "Pickup", "常规三厢"),
        ("Ford", "待查型号", "1923", "Sedan", "经典车外形待核"),
    ]
    for make, model, year, body, expected in cases:
        vehicle = {"DIMENSION-ID": "id", "MAKE": make, "MODEL": model, "YEAR": year, "结构": body}
        row = {"DIMENSION-ID": "id", "SHAPE": "STANDARD_SEDAN", "SHAPE_ALTERNATES": '["LOW_FASTBACK"]'}
        publish_shape_names([row], [vehicle], rules)
        assert row["SHAPE"] == expected
        if expected == "常规三厢":
            assert json.loads(row["SHAPE_ALTERNATES"]) == ["低矮溜背"]
        elif expected == "经典车外形待核":
            assert row["SHAPE_STATUS"] == "UNKNOWN"
        else:
            assert row["SHAPE_STATUS"] == "INFERRED" and row["SHAPE_SOURCE"].startswith('["https://')


def test_evidence_review_and_identity_guards():
    with (NODE / "data/cover_shape/reviewed_profiles.csv").open(encoding="utf8") as handle:
        reviews = list(csv.DictReader(handle))
    rows = [{"DIMENSION-ID": r["DIMENSION-ID"], "SHAPE": r["原分类"]} for r in reviews]
    apply_reviewed_shapes(rows, reviews)
    assert all(row["SHAPE"] not in {"其他", "经典车外形待核"} for row in rows)
    assert any(row["SHAPE"] == "敞篷船形车" and "166" in row["DIMENSION-ID"] for row in rows)
    assert any(row["SHAPE_STATUS"] == "CONFLICT" for row in rows)
    assert any(json.loads(row["SHAPE_ALTERNATES"]) for row in rows)
    with pytest.raises(ValueError, match="复核前"):
        apply_reviewed_shapes(rows, reviews[:1])
    with pytest.raises(ValueError, match="身份"):
        apply_reviewed_shapes([], reviews[:1])
    with pytest.raises(ValueError, match="重复"):
        apply_reviewed_shapes([{"DIMENSION-ID": reviews[0]["DIMENSION-ID"], "SHAPE": reviews[0]["原分类"]}], reviews[:1] * 2)


def test_postwar_roadmaster_fender_review_covers_only_reviewed_identities():
    with (NODE / "data/cover_shape/reviewed_profiles.csv").open(encoding="utf8") as handle:
        rows = [r for r in csv.DictReader(handle) if r["DIMENSION-ID"].startswith("Buick Roadmaster ")
                and r["SHAPE"] == "圆润翼子板车"]
    assert {r["DIMENSION-ID"] for r in rows} == {
        f"Buick Roadmaster {body} {years} US"
        for body in ("Sedan", "Coupe", "Convertible")
        for years in ("1950", "1951-1952", "1953")
        if (body, years) != ("Convertible", "1950")
    }
