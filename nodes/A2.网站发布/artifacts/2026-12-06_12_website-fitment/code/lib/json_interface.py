"""JSON transport for node handoffs; computation adapters stay inside scratch space.

Tables use ordered columns + string rows, preserving blank cells, leading zeroes,
duplicate headers and decimal spelling without type inference.
"""
from __future__ import annotations
import csv
import hashlib
import io
import json
import os
import stat
from codecs import BOM_UTF8
from contextlib import contextmanager
from itertools import islice
from pathlib import Path
from uuid import uuid4

SCHEMA = "vehicle-pipeline/table-v1"
TEXT_SCHEMA = "vehicle-pipeline/text-v1"
WORKBOOK_SCHEMA = "vehicle-pipeline/workbook-v1"


def json_name(name):
    return str(Path(name).with_suffix(".json")).replace("\\", "/")


def _compact_json(payload):
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def dumps(payload):
    return _compact_json(payload) + "\n"


class _HashingInput(io.FileIO):
    """Hash source bytes before the text decoder handles BOMs or line endings."""

    def __init__(self, path):
        super().__init__(path, "r")
        self.digest = hashlib.sha256()

    def readinto(self, buffer):
        size = super().readinto(buffer)
        self.digest.update(memoryview(buffer)[:size])
        return size


def _write_table_json(path, output):
    suffix = path.suffix.lower()
    with _HashingInput(path) as raw, io.BufferedReader(raw) as buffered:
        # The utf-8-sig incremental decoder silently accepts a truncated BOM at EOF.
        if buffered.peek(len(BOM_UTF8)).startswith(BOM_UTF8):
            buffered.read(len(BOM_UTF8))
        with io.TextIOWrapper(buffered, encoding="utf-8", newline="") as text:
            reader = csv.reader(text, delimiter="\t" if suffix == ".tsv" else ",")
            header = {"schema": SCHEMA, "columns": next(reader, [])}
            output.write((_compact_json(header)[:-1] + ',"rows":[').encode("utf-8"))
            separator = b""
            while rows := list(islice(reader, 512)):
                # Join bounded JSON arrays inside the single table-v1 rows array.
                output.write(separator)
                output.write(_compact_json(rows)[1:-1].encode("utf-8"))
                separator = b","
        origin = {"source_format": suffix[1:], "source_sha256": raw.digest.hexdigest()}
        output.write(('],' + _compact_json(origin)[1:] + '\n').encode("utf-8"))


@contextmanager
def _atomic_output(destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(f".{uuid4().hex}.tmp")
    stream = temporary.open("xb")  # Create with the same umask as a normal output.
    try:
        with stream:
            yield stream
        if os.name == "posix" and destination.exists():
            temporary.chmod(stat.S_IMODE(destination.stat().st_mode))
        os.replace(temporary, destination)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise


def convert_to_file(source, destination):
    """Write a JSON handoff to a file, buffering CSV/TSV inputs in row batches."""
    source = Path(source)
    with _atomic_output(Path(destination)) as output:
        if source.suffix.lower() in {".csv", ".tsv"}:
            _write_table_json(source, output)
        else:
            output.write(convert(source))


def convert(path):
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix in {".csv", ".tsv"}:
        with io.BytesIO() as output:
            _write_table_json(path, output)
            return output.getvalue()
    raw = path.read_bytes()
    if suffix == ".json":
        json.loads(raw)  # Validate, but preserve existing JSON bytes and schema.
        return raw
    origin = {"source_format": suffix[1:], "source_sha256": hashlib.sha256(raw).hexdigest()}
    if suffix == ".xlsx":
        import openpyxl
        book = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=False)
        sheets = []
        try:
            for sheet in book:
                rows = [["" if c is None else str(c) for c in row] for row in sheet.iter_rows(values_only=True)]
                sheets.append({"name": sheet.title, "columns": rows[0] if rows else [], "rows": rows[1:]})
        finally:
            book.close()
        payload = {"schema": WORKBOOK_SCHEMA, "sheets": sheets, **origin,
                   "limitation": "历史工作簿的单元格值/公式文本；不承诺保留 Excel 排版或重算公式。原工作簿保存在原 artifact。"}
    else:
        payload = {"schema": TEXT_SCHEMA, "text": raw.decode("utf-8-sig"), **origin}
    return dumps(payload).encode("utf-8")


def load_table(path):
    payload = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if not isinstance(payload, dict) or payload.get("schema") != SCHEMA:
        raise ValueError(f"不是统一 JSON 表格：{path}")
    columns, rows = payload["columns"], payload["rows"]
    if not isinstance(columns, list) or not isinstance(rows, list) or any(not isinstance(r, list) for r in rows):
        raise ValueError(f"JSON 表格结构无效：{path}")
    return payload


def _write_csv(payload, stream, delimiter):
    writer = csv.writer(stream, delimiter=delimiter, lineterminator="\n")
    writer.writerow(payload["columns"])
    writer.writerows(payload["rows"])


def csv_bytes(payload, delimiter=","):
    with io.StringIO(newline="") as stream:
        _write_csv(payload, stream, delimiter)
        return stream.getvalue().encode("utf-8-sig")


class _HashingOutput(io.BufferedIOBase):
    """Feed the scratch manifest digest the exact encoded bytes sent to disk."""

    def __init__(self, stream, digest):
        self.stream = stream
        self.digest = digest

    def writable(self):
        return True

    def write(self, data):
        size = self.stream.write(data)
        self.digest.update(memoryview(data)[:size])
        return size


def materialize(source, destination):
    """Translate a JSON handoff into a private computation input, never a node output."""
    _materialize(source, destination, digest=None)


def materialize_with_sha256(source, destination):
    """Materialize a scratch input and return the SHA-256 for its manifest."""
    digest = hashlib.sha256()
    _materialize(source, destination, digest)
    return digest.hexdigest()


def _materialize(source, destination, digest):
    source, destination = Path(source), Path(destination)
    with _atomic_output(destination) as temporary:
        output = _HashingOutput(temporary, digest) if digest is not None else temporary
        if source.suffix == destination.suffix:
            raw = source.read_bytes()
            json.loads(raw)
            output.write(raw)
            return
        with source.open("rb") as handle:
            payload = json.load(handle)
        if isinstance(payload, dict) and payload.get("schema") == SCHEMA:
            with io.TextIOWrapper(output, encoding="utf-8-sig", newline="") as text:
                _write_csv(payload, text, "\t" if destination.suffix == ".tsv" else ",")
        elif isinstance(payload, dict) and payload.get("schema") == TEXT_SCHEMA:
            output.write(payload["text"].encode("utf-8"))
        else:
            raise ValueError(f"不能物化计算输入：{source} → {destination}")


def legacy_name(node, name):
    return next((old for old, new in node.get("interface_files", {}).items() if new == name), name)


def manifest_hashes(manifest):
    """Compare old upstream evidence without claiming it used the new JSON version."""
    result = {}
    for item in (manifest or {}).get("deliverables", []):
        result[item["file"]] = item["sha256"]
        if item.get("legacy_file") and item.get("legacy_sha256"):
            result[item["legacy_file"]] = item["legacy_sha256"]
    return result


def legacy_metadata(path, node, name):
    old = legacy_name(node, name)
    if old == name:
        return {}
    payload = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    return {"legacy_file": old, "legacy_sha256": payload["source_sha256"]}


def table_row_count(path):
    if Path(path).suffix == ".json":
        value = json.loads(Path(path).read_text(encoding="utf-8-sig"))
        if isinstance(value, dict) and value.get("schema") == SCHEMA:
            return len(value["rows"])
    return None
