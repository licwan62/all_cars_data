import csv
from decimal import Decimal
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data/销量依据"
MODEL = "F-250/F-350 Super Duty"


def records(filename):
    with (DATA / filename).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def test_early_member_split_keeps_model_totals_pending_allocation():
    held = {r["YEAR"] for r in records("model_year_sales_holdouts.csv")
            if r["MAKE"] == "Ford" and r["MODEL"] == MODEL}
    assert {"1999", "2000", "2001"} <= held
    cached = {r["YEAR"] for r in records("sales_model_year_cache.csv")
              if r["MAKE"] == "Ford" and r["MODEL"] == MODEL and r["MODEL_YEAR_US_SALES"]}
    assert {"1999", "2000", "2001"} <= cached


def test_2025_weights_cover_only_orderable_pickups():
    weights = {r["SALES_ATOM_KEY"]: Decimal(r["ALLOCATION_WEIGHT"])
               for r in records("allocation_weights.csv")
               if r["SALES_ATOM_KEY"].startswith(f"Ford|{MODEL}|")
               and r["SALES_ATOM_KEY"].endswith("|2025")}
    assert len(weights) == 4
    assert all("|SuperCab|6.8|" not in k for k in weights)
    assert abs(sum(weights.values()) - 1) < Decimal("0.000001")
