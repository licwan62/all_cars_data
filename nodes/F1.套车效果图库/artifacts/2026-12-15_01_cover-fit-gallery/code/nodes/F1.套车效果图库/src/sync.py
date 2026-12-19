"""One-way ECS backup pull. A failed download never advances the local watermark."""
from pathlib import Path
from datetime import datetime,timezone
import argparse,subprocess,os,json,shlex,sys
from backup import digest,verify
NODE=Path(__file__).resolve().parents[1]
BASE=NODE.parents[1]
LOCK=NODE/"data/snapshot.json"


def sync(instance,archive):
    def command(*args):
        return subprocess.check_output(["workbench",*args,"-i",instance],encoding="utf8")
    def remote(code):
        return command("exec","--timeout","120","-c",code)
    def download(src,dest,expected=None):
        if dest.exists() and expected and digest(dest)==expected:
            return
        part=dest.with_suffix(".part-"+os.urandom(4).hex())
        command("download",src,str(part))
        if expected and digest(part)!=expected:
            raise ValueError("传输校验失败")
        part.replace(dest)
    stamp=datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    dest=archive/stamp
    dest.mkdir(parents=True)
    path="/var/backups/cover-fits/"+stamp
    script=(NODE/"src/backup.py").read_text("utf8")
    result=remote("umask 077; python3.11 - /var/lib/cover-fits "+path+" <<'F1PY'\n"+script+"\nF1PY")
    expected=json.loads(result.strip().splitlines()[-1])
    download(path+"/snapshot.json",dest/"snapshot.json",expected["snapshot"])
    snap=json.loads((dest/"snapshot.json").read_bytes())
    if LOCK.exists() and json.loads(LOCK.read_bytes())["watermark"]>snap["watermark"]:
        raise ValueError("拒绝水位倒退")
    download(path+"/gallery.sqlite3",dest/"gallery.sqlite3",snap["database_sha256"])
    pool=archive/"objects"
    pool.mkdir(exist_ok=True)
    (dest/"objects").mkdir()
    for key in snap["assets"]:
        download(path+"/objects/"+key,pool/key,key)
        os.link(pool/key,dest/"objects"/key)
    for line in remote("cd "+path+" && find uploads roles.json -type f -exec sha256sum {} + 2>/dev/null || true").splitlines():
        checksum,name=line.split()
        if name!="roles.json" and not (name.startswith("uploads/") and name[8:].isalnum()):
            raise ValueError("备份文件名异常")
        (dest/name).parent.mkdir(exist_ok=True)
        download(path+"/"+name,dest/name,checksum)
    verify(dest)
    LOCK.parent.mkdir(exist_ok=True)
    temp=LOCK.with_suffix(".new")
    temp.write_bytes((dest/"snapshot.json").read_bytes())
    temp.replace(LOCK)
    print(dest,expected)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("instance")
    parser.add_argument("--archive",type=Path,required=True,help="Persistent backup directory outside website and rebuildable work/")
    args=parser.parse_args()
    sync(args.instance,args.archive.resolve())
