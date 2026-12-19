"""One-way ECS backup pull. A failed download never advances the local watermark."""
from pathlib import Path
from datetime import datetime,timezone
import argparse,subprocess,os,json,tarfile,shutil,hashlib
from backup import digest,verify
NODE=Path(__file__).resolve().parents[1]
BASE=NODE.parents[1]
LOCK=NODE/"data/snapshot.json"


def sync(instance,archive):
    def command(*args):
        return subprocess.check_output(["workbench",*args,"-i",instance],encoding="utf8")
    def remote(code):
        # Workbench output can be interrupted on a multiplexed session. The result
        # is retrieved separately, with a per-command name and completion marker.
        name="sync-"+os.urandom(7).hex()
        result="/var/backups/cover-fits/"+name
        wrapper="umask 077; install -d -m 700 /var/backups/cover-fits; (set -e\n"+code+"\n) >"+result+".part && mv "+result+".part "+result
        try:
            command("exec","--timeout","20","-c",wrapper)
        except subprocess.CalledProcessError as exc:
            if exc.returncode!=124:
                raise
        download(result,dest/name)
        return (dest/name).read_text("utf8")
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
    missing=[key for key in snap["assets"] if not (pool/key).exists() or digest(pool/key)!=key]
    while missing:
        keys=[]
        size=0
        while missing and size<150*1024*1024 and len(keys)<180:
            key=missing.pop()
            if len(key)!=64 or any(c not in "0123456789abcdef" for c in key):
                raise ValueError("无效对象名")
            keys.append(key)
            size+=snap["assets"][key]["bytes"]
        name=hashlib.sha256("".join(keys).encode()).hexdigest()[:16]+".tar"
        checksum=remote("cd "+path+"/objects && tar cf ../"+name+" "+" ".join(keys)+" && sha256sum ../"+name).split()[0]
        download(path+"/"+name,dest/name,checksum)
        with tarfile.open(dest/name) as tar:
            for entry in tar:
                if not entry.isfile() or entry.name not in keys:
                    raise ValueError("无效归档成员")
                tmp=pool/(entry.name+".part")
                with tar.extractfile(entry) as source,tmp.open("wb") as out:
                    shutil.copyfileobj(source,out)
                if digest(tmp)!=entry.name:
                    raise ValueError("内容哈希不符")
                tmp.replace(pool/entry.name)
        (dest/name).unlink()
    for key in snap["assets"]:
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
