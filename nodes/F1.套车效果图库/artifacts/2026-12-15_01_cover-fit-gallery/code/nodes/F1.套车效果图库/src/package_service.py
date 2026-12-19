"""Validate formal F0 catalogue and pack service only, never upload the local test database."""
from pathlib import Path
import sys,json,tarfile,hashlib
ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/"lib"))
from node_paths import node_output
nodes=json.loads((ROOT/"pipeline.json").read_bytes())["nodes"]
out=node_output(ROOT,next(n for n in nodes if n["id"]=="custom-analysis"))
file=out/"版型登记.json"
manifest=json.loads((out/"manifest.json").read_bytes())
assert any(r["file"]==file.name and r["sha256"]==hashlib.sha256(file.read_bytes()).hexdigest() for r in manifest["deliverables"])
items=json.loads(file.read_bytes())["items"]
brief=[dict(id=r["id"],edition=r["edition"],label=r["source_label"],category=r["category"]) for r in items]
dest=ROOT/"work/f1"
(dest/"patterns.json").write_text(json.dumps(brief,ensure_ascii=False),encoding="utf8")
with tarfile.open(dest/"service.tar.gz","w:gz") as tar:
    tar.add(dest/"patterns.json","patterns.json")
    for f in Path(__file__).with_name("service").iterdir():
        if f.is_file() and f.suffix in (".py",".txt",".service",".conf",".sh"):
            tar.add(f,f.name)
    tar.add(dest/"wheels","wheels")
print(len(items),manifest["version"])
