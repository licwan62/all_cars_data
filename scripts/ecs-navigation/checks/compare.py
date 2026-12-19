"""Strict, read-only comparison against the reviewed screenshots."""

import argparse
import hashlib
from pathlib import Path
import json
from PIL import Image, ImageChops
from settings import EVIDENCE


def compare(new, views):
    reference = EVIDENCE / "after"
    frozen = json.loads((EVIDENCE / "visual-baseline.json").read_text("utf8"))["images"]
    records = [entry for entry in frozen if not views or Path(entry).parts[0] in views]
    if not records:
        raise ValueError("No baseline screenshots match these viewports")
    failure = []
    for name in records:
        expected = reference / name
        with expected.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != frozen[name]:
                raise ValueError(f"Baseline changed: {name}")
        actual = new / name
        if not actual.is_file():
            failure.append((name, "missing"))
            continue
        with Image.open(expected) as before, Image.open(actual) as after:
            if (
                before.size != after.size
                or ImageChops.difference(
                    before.convert("RGB"), after.convert("RGB")
                ).getbbox()
            ):
                failure.append((name, "pixels changed"))
    for name, reason in failure:
        print(reason, name)
    print(f"{len(records) - len(failure)}/{len(records)} match")
    return bool(failure)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("new", type=Path)
    cli.add_argument("--views", nargs="*")
    args = cli.parse_args()
    raise SystemExit(compare(args.new, args.views))
