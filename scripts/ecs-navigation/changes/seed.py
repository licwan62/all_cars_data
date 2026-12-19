"""Import verified adjacent ECS releases once. Run with the A2 installer on sys.path."""
import argparse
import sqlite3
from pathlib import Path

from ecs_site_install import change_log, read_release, MANIFEST
from server import DB, initialize, ingest


def seed(db, previous, current):
    before, after = [read_release((p / MANIFEST).read_bytes()) for p in (previous, current)]
    if before["published_at"] >= after["published_at"]:
        raise ValueError("Check release order")
    log = change_log(previous / "car", before, current / "car", after)
    ingest(db, current.name, log)
    print(current.name, [entry["title"] for entry in log["entries"]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("releases", type=Path, nargs="+")
    parser.add_argument("--database", default=DB)
    args = parser.parse_args()
    with sqlite3.connect(args.database) as connection:
        initialize(connection)
        for a, b in zip(args.releases, args.releases[1:]):
            seed(connection, a, b)
