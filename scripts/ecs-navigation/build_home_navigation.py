"""Refresh the shared directory in an ECS homepage snapshot, preserving its host code."""
import argparse
from hashlib import sha256
from pathlib import Path

def build(snapshot: Path, output: Path):
    site_ui = Path("nodes/A2.网站发布/src/site_overrides/assets/app/site-ui.js")
    old = (snapshot / "ecs-quick-nav.js").read_bytes()
    prefix = (snapshot / "car/assets/app/site-ui.js").read_bytes()
    home = (snapshot / "site-navigation.html").read_bytes()
    version = b"ecs-quick-nav.js?v=" + sha256(old).hexdigest()[:12].encode()
    if not prefix or not old.startswith(prefix) or home.count(version) != 1:
        raise ValueError("Homepage and car navigation versions differ. Check the snapshot.")
    script = site_ui.read_bytes() + old[len(prefix):]
    output.mkdir(parents=True, exist_ok=True)
    (output / "ecs-quick-nav.js").write_bytes(script)
    (output / "site-navigation.html").write_bytes(home.replace(
        version, b"ecs-quick-nav.js?v=" + sha256(script).hexdigest()[:12].encode()))

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.snapshot, args.output)
