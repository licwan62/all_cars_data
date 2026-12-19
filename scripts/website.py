"""Final website entry point. Build locally by default; deployment is explicit."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAYOUT_ACTIONS = ("build-layout", "build-fitment", "build-pickup-sales", "build-hail-patterns", "build-exports", "build-pickups", "publish-layout")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", nargs="?", choices=("build", "publish", "release", "ecs-only", *LAYOUT_ACTIONS), default="build",
                        help="build=local; publish=validated candidate; release=build+ECS; ecs-only=alias for publish")
    parser.add_argument("directory", nargs="?", type=Path, help="ECS baseline for build-layout, or verified A2 batch for publish-layout")
    parser.add_argument("--gallery",action="store_true",help="build-layout only: retain live data and install F1")
    args = parser.parse_args()
    if args.gallery and args.action != "build-layout":
        parser.error("--gallery requires build-layout")
    nodes = json.loads((ROOT / "pipeline.json").read_text(encoding="utf-8"))["nodes"]
    node = next(n for n in nodes if n["id"] == "website-publish")
    project = ROOT / node["path"]
    if args.action in LAYOUT_ACTIONS:
        if args.directory is None:
            parser.error(f"{args.action} needs a directory")
        subprocess.run([sys.executable, str(project / "src/layout_release.py"), args.action, str(args.directory.resolve()), *(["--assets","fit-gallery.js"] if args.gallery else [])], check=True)
        return 0
    if args.directory is not None:
        parser.error("directory is only used by ECS baseline and layout publication commands")
    if args.action in {"build", "release"}:
        subprocess.run([sys.executable, str(ROOT / "scripts/run_nodes.py"), "--nodes", node["id"]], cwd=ROOT, check=True)
    if args.action != "build":
        subprocess.run([sys.executable, str(project / "src/run.py"), "ecs-only" if args.action == "ecs-only" else "publish"],
                       cwd=project, check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
