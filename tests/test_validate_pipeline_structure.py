from __future__ import annotations

import validate_pipeline_structure as validator


def node(node_id, path, layer, upstream=()):
    return {"id": node_id, "path": path, "layer": layer, "upstream": list(upstream)}


def test_layers_must_match_longest_upstream_chain_and_prefix():
    nodes = [node("a", "00.a", 0), node("b", "01.b", 1, ["a"]), node("c", "02.c", 2, ["a", "b"])]
    assert validator.check_layers(nodes) == []

    wrong = [node("a", "00.a", 0), node("c", "01.c", 1, ["a"]), node("d", "01.d", 2, ["c"])]
    errors = validator.check_layers(wrong)
    assert any("d" in error and "02." in error for error in errors)


def test_cycle_is_reported():
    nodes = [node("a", "00.a", 0, ["b"]), node("b", "01.b", 1, ["a"])]
    assert "依赖存在环" in validator.check_layers(nodes)[0]


def test_m0_is_an_explicit_branch_after_structure_review():
    nodes = [node('crawler','00.crawler',0), node('dimension-library','01.library',1,['crawler']),
             node('structure-review','02.review',2,['dimension-library']),
             node('shape','03.shape',3,['structure-review'])]
    branch = node('model-year-coverage','M0.车型年覆盖',3,['dimension-library','structure-review'])
    branch.update(line='M', index=0)
    assert validator.check_layers(nodes + [branch]) == []
    branch['upstream'] = ['shape']
    branch['layer'] = 4
    assert any('M0必须' in e for e in validator.check_layers(nodes + [branch]))


def test_triggers_must_be_declared_and_auto_nodes_cannot_depend_on_demand_nodes():
    payload = {
        "line_triggers": {"U": "auto", "A": "auto", "C": "on_demand"},
        "nodes": [
            {"id": "u", "line": "U", "upstream": []},
            {"id": "c", "line": "C", "upstream": ["u"]},
            {"id": "a", "line": "A", "upstream": ["c"]},
            {"id": "e", "line": "E", "upstream": ["u"]},
        ],
    }
    errors = validator.check_triggers(payload)
    assert any("a" in error and "不得依赖按需节点 c" in error for error in errors)
    assert any("e" in error and "未在 line_triggers 声明" in error for error in errors)
    payload["nodes"][2]["upstream"] = ["u"]
    payload["nodes"][3]["trigger"] = "on_demand"
    assert validator.check_triggers(payload) == []


def test_repository_pipeline_is_valid():
    assert validator.main() == 0


def test_pipeline_manifest_is_owned_by_last_node():
    payload = __import__("json").loads(validator.MANIFEST.read_text(encoding="utf-8"))
    assert payload["governance"]["manifest_owner"] == "sku-clustering"
    assert payload["governance"]["manifest_owner_path"] == "nodes/Z1.链接运营"


def test_code_layout_rejects_loose_scripts_and_missing_entries(tmp_path, monkeypatch):
    monkeypatch.setattr(validator, "ROOT", tmp_path)
    project = tmp_path / "A1.demo"
    (project / "src").mkdir(parents=True)
    (project / "tests").mkdir()
    (project / "src" / "run.py").write_text("", encoding="utf-8")
    good = {"id": "demo", "path": "A1.demo", "code_dir": "src", "run": ["python src/run.py"], "tests": "tests"}
    assert validator.check_code_layout([good]) == []

    (project / "run.py").write_text("", encoding="utf-8")
    missing = {**good, "run": ["python src/missing.py"], "tests": "tests_py"}
    errors = validator.check_code_layout([missing])
    assert any("run.py" in error and "根目录" in error for error in errors)
    assert any("src/missing.py" in error for error in errors)
    assert any("tests_py" in error for error in errors)
    assert any("缺少 code_dir" in error for error in validator.check_code_layout([{"id": "x", "path": "A1.demo"}]))


def test_public_outputs_must_be_explicit_registered_and_publishable():
    nodes = [
        {"id": "a", "outputs": ["表.csv", "图.xlsx", "资料采用清单.csv"], "public_outputs": ["表.csv"]},
        {"id": "b", "outputs": ["表.csv"]},
        {"id": "c", "outputs": ["图.xlsx"], "public_outputs": ["图.xlsx", "未登记.csv"]},
    ]
    errors = validator.check_public_outputs(nodes)
    assert errors == [
        "b: pipeline.json 缺少 public_outputs（不对外发布写 []）",
        "c: public_outputs 的 图.xlsx 不是可发布类型（.csv/.json）",
        "c: public_outputs 的 未登记.csv 不在 outputs",
    ]


def test_node_root_json_is_rejected_but_nested_json_is_allowed(tmp_path, monkeypatch):
    monkeypatch.setattr(validator, "ROOT", tmp_path)
    entry = {"id": "sample", "path": "nodes/sample", "code_dir": None, "run": [], "tests": None}
    directory = tmp_path / entry["path"]
    (directory / "data").mkdir(parents=True)
    (directory / "data" / "规则.json").write_text("{}", encoding="utf-8")
    assert validator.check_code_layout([entry]) == []

    (directory / "loose.JSON").write_text("{}", encoding="utf-8")
    errors = validator.check_code_layout([entry])
    assert len(errors) == 1 and "loose.JSON" in errors[0]
