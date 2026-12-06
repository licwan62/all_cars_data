import base64
import csv
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

import pytest
import artifact_batch as ab
import json_interface as ji
from artifact_refs import referenced_batches
from json_interface import SCHEMA, convert, materialize, manifest_hashes, load_table
from migrate_json_interfaces import migrate, migrated_contract
from node_html import build_reports, check_reports
from run_json_node import run_node

REPO = Path(__file__).resolve().parents[1]


def test_rule_metadata_order_alone_does_not_create_a_release():
    from publish_release import release_reasons
    previous = {"deliverables": [], "upstream": [], "rules": [
        {"file": "data/b.json", "sha256": "b", "bytes": 7},
        {"file": "data/a.json", "sha256": "a", "bytes": 9},
    ]}
    current = [{"file": "data/a.json", "sha256": "a"}, {"file": "data/b.json", "sha256": "b"}]
    assert release_reasons(previous, [], [], current, {}) == []


def test_csv_and_tsv_with_same_stem_get_distinct_json_interfaces():
    result = migrated_contract({"directory_contract": {"artifacts": "immutable"}, "nodes": [
        {"id": "sample", "path": "nodes/00.sample", "outputs": ["table.csv", "table.tsv"], "run": [], "public_outputs": []}
    ]})
    assert result["nodes"][0]["outputs"] == ["table.json", "table.tsv.json"]


def fixture(root, monkeypatch):
    monkeypatch.setattr(ab, "REPO_ROOT", root)
    for folder in ("lib", "scripts"):
        shutil.copytree(REPO / folder, root / folder, ignore=shutil.ignore_patterns("__pycache__"))
    nodes = [
        {"id": "up", "path": "nodes/00.up", "outputs": ["表.csv"], "upstream": [], "inputs": [],
         "run": [], "public_outputs": ["表.csv"], "kind": "node", "lifecycle": "active", "line": "U", "code_dir": "src"},
        {"id": "down", "path": "nodes/01.down", "outputs": ["结果.csv"], "upstream": ["up"],
         "inputs": [{"node": "up", "file": "表.csv", "required": True}],
         "run": ["python src/run.py"], "public_outputs": [], "kind": "node", "lifecycle": "active", "line": "U", "code_dir": "src"},
        {"id": "planned", "path": "nodes/02.plan", "outputs": [], "upstream": [], "inputs": [],
         "run": [], "public_outputs": [], "kind": "node", "lifecycle": "planned", "line": "U", "code_dir": "src"},
    ]
    for node in nodes:
        project = root / node["path"]
        for folder in ("output", "data", "src"):
            (project / folder).mkdir(parents=True)
        if node["outputs"]:
            with ab.RunBatch.create(project / "artifacts", "original") as batch:
                batch.output(node["outputs"][0]).write_text('ID,名字\n001,"</script><img src=x onerror=alert(1)>"\n002,"a,b"\n', encoding="utf-8")
                record = batch.finish(publish_to=project / "output")
            manifest = {"node": node["id"], "path": node["path"], "version": record["version"],
                        "artifact": record["batch"], "deliverables": record["outputs"], "rules": [], "upstream": []}
            (project / "output" / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    config = {"nodes": nodes, "line_triggers": {"U": "auto"}, "directory_contract": {"artifacts": "immutable"}}
    (root / "pipeline.json").write_text(json.dumps(config), encoding="utf-8")
    return nodes


def test_json_roundtrip_preserves_lexical_values(tmp_path):
    source = tmp_path / "input.csv"
    source.write_text('ID,value,note\n001,1.00,"a,b"\n002,,"line1\nline2"\n', encoding="utf-8-sig", newline="\n")
    target = tmp_path / "input.json"
    target.write_bytes(convert(source))
    table = load_table(target)
    assert table["rows"] == [["001", "1.00", "a,b"], ["002", "", "line1\nline2"]]
    restored = tmp_path / "restored.csv"
    materialize(target, restored)
    again = json.loads(convert(restored))
    assert again["rows"] == table["rows"]
    assert again["columns"] == table["columns"]


@pytest.mark.parametrize("suffix,source_text,columns,rows,restored", [
    (".csv", "", [], [], "\n"),
    (".csv", "\ufeffA,A\r", ["A", "A"], [], "A,A\n"),
    (".CSV", '\ufeffID,值,值\r\n001,1.00,"a,b"\r\n\r\n002,,"引号""\r\n换行"\r',
     ["ID", "值", "值"], [["001", "1.00", "a,b"], [], ["002", "", '引号"\r\n换行']],
     'ID,值,值\n001,1.00,"a,b"\n\n002,,"引号""\r\n换行"\n'),
    (".tsv", 'A\tB\r\n01\t"a\tb"\r\n', ["A", "B"], [["01", "a\tb"]], 'A\tB\n01\t"a\tb"\n'),
])
def test_file_and_bytes_interfaces_match_legacy_encoding(tmp_path, suffix, source_text, columns, rows, restored):
    source = tmp_path / ("input" + suffix)
    raw = source_text.encode("utf-8")
    source.write_bytes(raw)
    payload = {"schema": SCHEMA, "columns": columns, "rows": rows, "source_format": suffix.lower()[1:],
               "source_sha256": hashlib.sha256(raw).hexdigest()}
    expected = (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    target = tmp_path / "nested/table.json"
    ji.convert_to_file(source, target)
    assert target.read_bytes() == convert(source) == expected

    restored_bytes = restored.encode("utf-8-sig")
    delimiter = "\t" if suffix == ".tsv" else ","
    assert ji.csv_bytes(payload, delimiter) == restored_bytes
    dest = tmp_path / ("restored" + suffix)
    assert materialize(target, dest) is None
    assert dest.read_bytes() == restored_bytes
    assert ji.materialize_with_sha256(target, dest) == hashlib.sha256(restored_bytes).hexdigest()
    assert dest.read_bytes() == restored_bytes


def test_rows_and_source_digest_across_chunks(tmp_path):
    rows = [[str(i), "值" * (9000 if i == 0 else 2)] for i in range(1100)]
    source = tmp_path / "data.csv"
    with source.open("w", encoding="utf-8-sig", newline="") as handle:
        csv.writer(handle).writerows([["编号", "内容"], *rows])
    target = tmp_path / "data.json"
    ji.convert_to_file(source, target)
    payload = load_table(target)
    assert payload["rows"] == rows
    assert payload["source_sha256"] == hashlib.sha256(source.read_bytes()).hexdigest()
    dest = tmp_path / "restored.csv"
    expected = ji.csv_bytes(payload)
    assert ji.materialize_with_sha256(target, dest) == hashlib.sha256(expected).hexdigest()
    assert dest.read_bytes() == expected


def test_native_json_and_text_compatibility(tmp_path):
    source = tmp_path / "native.json"
    target = tmp_path / "copy.json"
    native = '{ "值": "01" }\r\n'.encode("utf-16")
    source.write_bytes(native)
    ji.convert_to_file(source, target)
    assert target.read_bytes() == convert(source) == native
    assert ji.materialize_with_sha256(source, target) == hashlib.sha256(native).hexdigest()
    assert target.read_bytes() == native

    text = tmp_path / "notes.txt"
    text.write_bytes("中文\r\n".encode("utf-8-sig"))
    ji.convert_to_file(text, source)
    assert source.read_bytes() == convert(text)
    expected = "中文\r\n".encode("utf-8")
    assert ji.materialize_with_sha256(source, text) == hashlib.sha256(expected).hexdigest()
    assert text.read_bytes() == expected


def test_workbook_file_conversion_preserves_sheet_order_and_formula_text(tmp_path):
    import openpyxl
    book = openpyxl.Workbook()
    book.active.append(["列", "列"])
    book.active.append(["001", "=1+1"])
    book.create_sheet("空")
    source = tmp_path / "book.xlsx"
    book.save(source)
    book.close()
    dest = tmp_path / "book.json"
    ji.convert_to_file(source, dest)
    assert dest.read_bytes() == convert(source)
    value = json.loads(dest.read_bytes())
    assert value["source_sha256"] == hashlib.sha256(source.read_bytes()).hexdigest()
    assert value["sheets"] == [{"name": "Sheet", "columns": ["列", "列"], "rows": [["001", "=1+1"]]},
                               {"name": "空", "columns": [], "rows": []}]


@pytest.mark.parametrize("value,suffix,error", [
    ("{", ".json", json.JSONDecodeError),
    ('{"schema":"unknown"}', ".csv", ValueError),
    (json.dumps({"schema": SCHEMA, "columns": []}), ".csv", KeyError),
    (json.dumps({"schema": SCHEMA, "columns": ["x"], "rows": [["0001"]] * 3000 + [3]}), ".csv", csv.Error),
], ids=["malformed-native", "unsupported-schema", "missing-rows", "bad-late-row"])
def test_materialization_failure_preserves_destination(tmp_path, value, suffix, error):
    source = tmp_path / "in.json"
    source.write_text(value, encoding="utf-8")
    dest = tmp_path / ("out" + suffix)
    dest.write_bytes(b"previous")
    with pytest.raises(error):
        ji.materialize_with_sha256(source, dest)
    assert dest.read_bytes() == b"previous"
    assert set(tmp_path.iterdir()) == {source, dest}


def test_partial_write_failure_is_atomic(tmp_path, monkeypatch):
    source = tmp_path / "in.csv"
    source.write_bytes(b"a\n1\n")
    dest = tmp_path / "out.json"
    dest.write_bytes(b"previous")

    def fail_after_header(path, stream):
        stream.write(b"partial")
        raise OSError("disk full")

    monkeypatch.setattr(ji, "_write_table_json", fail_after_header)
    with pytest.raises(OSError, match="disk full"):
        ji.convert_to_file(source, dest)
    assert dest.read_bytes() == b"previous"
    assert set(tmp_path.iterdir()) == {source, dest}


@pytest.mark.parametrize("raw", [b"\xef", b"\xef\xbb", b"col\n" + b"row\n" * 5000 + b"\xff"])
def test_invalid_utf8_aborts_table_conversion(tmp_path, raw):
    source = tmp_path / "bad.csv"
    source.write_bytes(raw)
    dest = tmp_path / "out.json"
    with pytest.raises(UnicodeDecodeError):
        convert(source)
    with pytest.raises(UnicodeDecodeError):
        ji.convert_to_file(source, dest)
    assert list(tmp_path.iterdir()) == [source]


def test_migration_preserves_evidence_and_html_is_self_contained(tmp_path, monkeypatch):
    nodes = fixture(tmp_path, monkeypatch)
    old_manifest = json.loads((tmp_path / nodes[0]["path"] / "output/manifest.json").read_text())
    original = tmp_path / old_manifest["deliverables"][0]["artifact_file"]
    original_bytes = original.read_bytes()
    migrate(tmp_path)
    payload = json.loads((tmp_path / "pipeline.json").read_text())
    assert payload["nodes"][1]["inputs"][0]["file"] == "表.json"
    assert all(name.endswith('.json') for n in payload["nodes"] for name in n["outputs"])
    output = tmp_path / nodes[0]["path"] / "output"
    assert not (output / "表.csv").exists()
    assert original.read_bytes() == original_bytes
    manifest = json.loads((output / "manifest.json").read_text())
    assert manifest["upstream"] == old_manifest["upstream"]
    assert manifest_hashes(manifest)["表.csv"] == old_manifest["deliverables"][0]["sha256"]
    results = build_reports(tmp_path)
    assert len(results) == 3
    assert check_reports(tmp_path, payload["nodes"]) == []
    html = (output / "结果.html").read_text(encoding="utf-8")
    raw = html.split('<script id="report-data" type="application/json">')[1].split('</script>')[0]
    data = json.loads(raw)
    rows = json.loads(gzip.decompress(base64.b64decode(data["datasets"][0]["packed"])))
    assert rows[0][0] == '001'
    assert rows[0][1].startswith('</script>')
    assert '<img src=x' not in html
    protected = referenced_batches(tmp_path, payload["nodes"])
    assert results["up"]["artifact"] in protected
    assert all(value is None for value in build_reports(tmp_path).values())
    (output / "结果.html").write_text("broken", encoding="utf-8")
    assert check_reports(tmp_path, payload["nodes"])


def test_runner_uses_json_input_and_only_installs_json(tmp_path, monkeypatch):
    nodes = fixture(tmp_path, monkeypatch)
    script = tmp_path / nodes[1]["path"] / "src/run.py"
    script.write_text('''from pathlib import Path
import csv, hashlib, json
p=Path(__file__).resolve().parents[1]
source=p.parent/"00.up/output/表.csv"
rows=list(csv.reader(source.open(encoding="utf-8-sig")))
entries=json.loads((source.parent/"manifest.json").read_bytes())["deliverables"]
assert entries == [{"file":"表.csv","sha256":hashlib.sha256(source.read_bytes()).hexdigest()}]
assert not (p.parent/"00.up/data").exists()
(p/"output").mkdir(exist_ok=True)
with (p/"output/结果.csv").open("w",encoding="utf-8",newline="") as f:
    csv.writer(f).writerows(rows)
''', encoding="utf-8")
    migrate(tmp_path)
    contract = tmp_path / "pipeline.json"
    config = json.loads(contract.read_bytes())
    config["nodes"][0]["interface_files"]["别名.tsv"] = "表.json"
    config["nodes"][1]["inputs"].append({"node": "up", "file": "optional.json", "required": False})
    contract.write_text(json.dumps(config), encoding="utf-8")
    record = run_node(tmp_path, "down")
    output = tmp_path / nodes[1]["path"] / "output"
    assert (output / "结果.json").is_file() and not (output / "结果.csv").exists()
    assert record["inputs"][0]["file"] == "表.json"
    assert load_table(output / "结果.json")["rows"][0][0] == '001'
    before = (output / "结果.json").read_bytes()
    script.write_text("raise RuntimeError('engine failed')", encoding="utf-8")
    with pytest.raises(subprocess.CalledProcessError):
        run_node(tmp_path, "down")
    assert (output / "结果.json").read_bytes() == before


@pytest.mark.parametrize("side,error", [("input", json.JSONDecodeError), ("output", UnicodeDecodeError)])
def test_runner_records_conversion_location_without_publishing(tmp_path, monkeypatch, side, error):
    nodes = fixture(tmp_path, monkeypatch)
    project = tmp_path / nodes[1]["path"]
    script = project / "src/run.py"
    script.write_text('from pathlib import Path\np = Path("output")\np.mkdir(exist_ok=True)\n'
                      '(p / "结果.csv").write_bytes(bytes([255]))', encoding="utf-8")
    migrate(tmp_path)
    filename = "结果.csv"
    if side == "input":
        filename = "表.json"
        (tmp_path / nodes[0]["path"] / "output" / filename).write_bytes(b"{")
    current = project / "output/结果.json"
    previous = current.read_bytes()
    with pytest.raises(error):
        run_node(tmp_path, "down")
    failed, = (project / "artifacts").glob("*_json-node/run.json")
    status = json.loads(failed.read_bytes())["status"]
    assert status["status"] == "failed"
    assert all(part in status["error"] for part in ("down", filename, error.__name__))
    assert current.read_bytes() == previous
