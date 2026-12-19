"""Local-only capture paths. Reviewed screenshots are immutable inputs."""

import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
EVIDENCE = REPO / "reports/website/ecs-ui-20261208"
FIXTURES = Path(os.getenv("ECS_FIXTURE_ROOT", REPO / "work/ecs-ui-20261208")).resolve()
CAPTURES = Path(os.getenv("ECS_EVIDENCE_ROOT", FIXTURES / "captures")).resolve()
if CAPTURES.is_relative_to(EVIDENCE) or EVIDENCE.is_relative_to(CAPTURES):
    raise ValueError(
        "Use a separate capture directory outside the reviewed evidence tree."
    )
