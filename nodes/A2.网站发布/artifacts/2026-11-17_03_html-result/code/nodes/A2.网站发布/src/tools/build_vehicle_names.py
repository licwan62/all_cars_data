"""Build a name lookup from this candidate's verified records and maintained aliases."""
import json
from pathlib import Path


def build(generated: Path, rules: Path) -> None:
    aliases = json.loads(rules.read_text(encoding="utf-8"))
    manifest = json.loads((generated / "size-match-data.json").read_text(encoding="utf-8"))
    pairs = set()
    for source in manifest["sources"]:
        for group in source["make_groups"]:
            shard = json.loads((generated / group["records_path"]).read_text(encoding="utf-8"))
            for record in shard["records"]:
                pairs.add((group["make"], record["model"]))
    aliases["vehicles"] = [{"make": make, "model": model} for make, model in sorted(pairs)]
    aliases["origin"] = manifest["origin"]
    (generated / "vehicle-names.json").write_text(json.dumps(aliases, ensure_ascii=False), encoding="utf-8")
