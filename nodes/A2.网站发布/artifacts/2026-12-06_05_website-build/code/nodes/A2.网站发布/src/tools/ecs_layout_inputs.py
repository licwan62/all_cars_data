"""Keep the deployed site shell while refreshing its A0/A1 data and size charts."""
import csv
import gzip
import hashlib
import json
import re
import shutil
from pathlib import Path

from ecs_site_install import read_release, sha256_file
from build_size_match_data import write_json


def carry_site_shell(site, baseline):
    inventory = read_release((baseline / "release-manifest.json").read_bytes())["files"]
    for name, digest in inventory.items():
        path = baseline / "car" / name
        if sha256_file(path) != digest:
            raise ValueError(f"ECS baseline changed: {name}")
        relative = Path(name)
        if relative.parts[0] == "assets" or (len(relative.parts) == 1 and path.suffix == ".html"):
            dest = site / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            html = path.read_text("utf8") if path.suffix == ".html" and len(relative.parts) == 1 else None
            if html and dest.exists():
                # Keep the interactive shell and link it to the new chart pagination.
                marker = r"\bdirectories:\s*(?=\[)"
                fresh = dest.read_text("utf8")
                previous, current = re.search(marker, html), re.search(marker, fresh)
                if previous and current:
                    _, end = json.JSONDecoder().raw_decode(html[previous.end():])
                    listing, _ = json.JSONDecoder().raw_decode(fresh[current.end():])
                    html = html[:previous.end()] + json.dumps(listing, ensure_ascii=False) + html[previous.end()+end:]
                dest.write_text(html, encoding="utf8")
            else:
                shutil.copyfile(path, dest)


def build_downloads(site, baseline):
    folder = site / "data/generated"
    old_folder = baseline / "car/data/generated"
    manifest = json.loads((folder / "size-match-data.json").read_bytes())
    previous = json.loads((old_folder / "size-match-data.json").read_bytes())
    previous_sources = {s["name"]: s for s in previous["sources"]}
    for source in manifest["sources"]:
        old = previous_sources[source["name"]]
        shards = [json.loads((folder / group["records_path"]).read_bytes()) for group in source["make_groups"]]
        for key in ("columns", "compressed_columns"):
            source[key] = list(dict.fromkeys(old[key] + source[key]))
        for kind, original in old.get("kind_bundles", {}).items():
            subset = [shard for shard in shards if shard["kind"] == kind]
            raw = gzip.compress(json.dumps(subset, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
            name = re.sub(r"[0-9a-f]{16}(?=\.json\.gz$)", hashlib.sha256(raw).hexdigest()[:16], original)
            (folder / name).write_bytes(raw)
            source.setdefault("kind_bundles", {})[kind] = name
        for mode, filename in old.get("csv_exports", {}).items():
            with (old_folder / filename).open(encoding="utf-8-sig", newline="") as stream:
                fields = next(csv.reader(stream))
            values = [record["values"] for shard in shards for record in shard["records" if mode == "full" else "compressed"]]
            fields = list(dict.fromkeys([*fields, *(field for row in values for field in row)]))
            with (folder / filename).open("w", encoding="utf-8-sig", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=fields)
                writer.writeheader()
                writer.writerows(values)
            source.setdefault("csv_exports", {})[mode] = filename
    write_json(folder / "size-match-data.json", manifest)
