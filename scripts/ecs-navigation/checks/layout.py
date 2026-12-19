"""Check captured viewport and same-row control geometry without modifying evidence."""

import argparse
import itertools
import json
from pathlib import Path


def findings(record):
    problems = []
    if "failure" in record:
        return [record["failure"]]
    for key in ("errors", "http", "navHits", "titleHits", "overlaps"):
        if record.get(key):
            problems.append(f"{key} {record[key]}")
    if record["scroll"] > record["width"] + 1:
        problems.append(
            f"document width {record['scroll']} > viewport {record['width']}"
        )
    for name, controls in record.get("lines", {}).items():
        for (left, a), (right, b) in itertools.combinations(controls, 2):
            if abs(a[1] - b[1]) >= min(a[3], b[3]) / 2:
                continue  # Another wrapped line or another control tier.
            if max(abs(a[1] - b[1]), abs(a[3] - b[3])) > 1:
                problems.append(f"{name} row {left!r} / {right!r}: {a} / {b}")
    return problems


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("capture", type=Path)
    args = cli.parse_args()
    files = sorted(args.capture.glob("[0-9]*x*/*.json"))
    if not files:
        raise SystemExit("No captured viewports")
    failed = 0
    for f in files:
        issues = findings(json.loads(f.read_text("utf8")))
        if issues:
            failed += 1
            print(f.relative_to(args.capture), *issues, sep="\n  ")
    print(f"{len(files) - failed}/{len(files)} passed")
    raise SystemExit(bool(failed))


if __name__ == "__main__":
    main()
