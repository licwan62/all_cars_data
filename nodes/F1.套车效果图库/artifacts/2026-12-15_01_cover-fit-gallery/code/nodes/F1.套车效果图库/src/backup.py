"""Run on ECS, or against a stopped isolated clone. Snapshot SQL first, then immutable objects."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import time
from collections import Counter
from contextlib import closing


def digest(file):
    with file.open("rb") as handle:
        return hashlib.file_digest(handle,"sha256").hexdigest()


def backup(source,destination):
    source=Path(source)
    destination=Path(destination)
    destination.mkdir(parents=True,exist_ok=False,mode=0o700)
    objects=destination/"objects"
    objects.mkdir()
    with closing(sqlite3.connect((source/"gallery.sqlite3").resolve().as_uri()+"?mode=ro",uri=True)) as db, closing(sqlite3.connect(destination/"gallery.sqlite3")) as clone:
        db.backup(clone)
        assert clone.execute("pragma integrity_check").fetchone()[0]=="ok"
        seq=clone.execute("select coalesce(max(seq),0) from audit").fetchone()[0]
        docs={kind:[json.loads(v) for v, in clone.execute("select body from docs where kind=? order by id",(kind,))] for kind in ("fit","model","job")}
        refs=Counter(h for f in docs["fit"] for v in f["versions"] for k in ("assets","thumbs") for h in v[k].values())
        assets={}
        for key,ext,size,pixels in clone.execute("select * from assets order by hash"):
            file=source/"objects"/key
            if len(key)!=64 or file.stat().st_size!=size or digest(file)!=key:
                raise ValueError("资产哈希不一致")
            try:
                os.link(file,objects/key)
            except OSError:
                shutil.copyfile(file,objects/key)
            assets[key]=dict(bytes=size,ext=ext,pixels=json.loads(pixels),refs=refs[key])
        if refs.keys()-assets.keys():
            raise ValueError("缺少资产映射")
        (destination/"uploads").mkdir()
        for j in docs.pop("job"):
            if j["state"] in ("已取消","完成") or not j["offset"]:
                continue
            with (source/"uploads"/j["id"]).open("rb") as fin,(destination/"uploads"/j["id"]).open("wb") as out:
                remain=j["offset"]
                while remain:
                    block=fin.read(min(1048576,remain))
                    if not block:
                        raise ValueError("上传断点不完整")
                    out.write(block)
                    remain-=len(block)
    if (source/"roles.json").exists():
        shutil.copyfile(source/"roles.json",destination/"roles.json")
    manifest=dict(schema="cover-fit-snapshot/v1",watermark=seq,at=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),
                  assets=assets,database_sha256=digest(destination/"gallery.sqlite3"),**docs)
    (destination/"snapshot.json").write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":")),encoding="utf8")
    print(json.dumps(dict(watermark=seq,fits=len(docs["fit"]),assets=len(assets),snapshot=digest(destination/"snapshot.json"))))


def verify(path):
    path=Path(path)
    snapshot=json.loads((path/"snapshot.json").read_bytes())
    assert digest(path/"gallery.sqlite3")==snapshot["database_sha256"]
    with closing(sqlite3.connect((path/"gallery.sqlite3").resolve().as_uri()+"?mode=ro&immutable=1",uri=True)) as db:
        assert db.execute("pragma integrity_check").fetchone()[0]=="ok"
        for kind in ("fit","model"):
            rows=[json.loads(row[0]) for row in db.execute("select body from docs where kind=? order by id",(kind,))]
            assert rows==snapshot[kind]
    for key in snapshot["assets"]:
        assert digest(path/"objects"/key)==key
    return snapshot


if __name__=="__main__":
    backup(*sys.argv[1:3])
    verify(sys.argv[2])
