import unittest,json
from pathlib import Path


class F1Patterns(unittest.TestCase):
    def test_source_rules(self):
        data=Path(__file__).resolve().parents[1]/"data"
        mini=json.loads((data/"mini_cooper_custom_analysis.json").read_bytes())
        self.assertEqual(mini["models"],["Cooper","Cooper 2dr","Cooper 4dr"])
        self.assertEqual(mini["sku_family_code"],"3200")
        self.assertEqual(mini["year_range"],[2002,2026])
        patterns=json.loads((data/"通用版型档案.json").read_bytes())["patterns"]
        self.assertEqual(len(patterns),len(set(r["id"] for r in patterns)))
        hail={r["id"] for r in patterns if r["id"].startswith("HAIL-")}
        self.assertEqual(len(hail),17)
        self.assertTrue({"HAIL-PKS","HAIL-3XXL-520","HAIL-3XXL-550","HAIL-YM"} <= hail)
        for r in patterns:
            self.assertRegex(r["pdf_sha256"],"^[0-9a-f]{64}$")
