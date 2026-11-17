import json
from build_vehicle_names import build


def test_names_use_current_shards_only_and_deduplicate(tmp_path):
    rules = tmp_path / "rules.json"
    rules.write_text(json.dumps({"makes": {"Toyota": ["丰田"]}, "models": []}), encoding="utf-8")
    (tmp_path / "shard.json").write_text(json.dumps({"records": [{"model": "Camry"}, {"model": "Camry"}]}), encoding="utf-8")
    (tmp_path / "size-match-data.json").write_text(json.dumps({"origin": {"a0_version": "test"}, "sources": [
        {"make_groups": [{"make": "Toyota", "records_path": "shard.json"}]}]}), encoding="utf-8")
    build(tmp_path, rules)
    result = json.loads((tmp_path / "vehicle-names.json").read_text(encoding="utf-8"))
    assert result["vehicles"] == [{"make": "Toyota", "model": "Camry"}]
    assert result["makes"]["Toyota"] == ["丰田"]
    assert result["origin"] == {"a0_version": "test"}
