import importlib.util
import json
from pathlib import Path
import unittest

PROJECT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('model_identity_trial', PROJECT / 'code/model_identity_trial.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
RULES = json.loads((PROJECT / 'data/us/model_identity_trial.json').read_text(encoding='utf-8'))


class TrialTest(unittest.TestCase):
    def check_row(self, model, version, expected_model, expected_version):
        row = {'DIMENSION-ID': 'example US', 'MODEL': model, '版本': version, 'L-MM': '5908', '尺寸组销量': '123'}
        new = module.transform(row, RULES)
        self.assertEqual((new['MODEL'], new['版本']), (expected_model, expected_version))
        self.assertEqual(new['L-MM'], row['L-MM'])
        self.assertEqual(new['尺寸组销量'], row['尺寸组销量'])
        self.assertEqual(module.transform(new, RULES), new)

    def test_two_door(self):
        self.check_row('Wrangler', '2dr JL Xtreme', 'Wrangler 2dr', 'JL Xtreme')

    def test_default_four_door(self):
        self.check_row('Wrangler', '4dr JLU', 'Wrangler', 'JLU')

    def test_raptor_r(self):
        self.check_row('F-150', 'Raptor R', 'F-150 Raptor', 'R')

    def test_both_tokens(self):
        self.check_row('Bronco', '4dr Raptor', 'Bronco Raptor', '')

    def test_no_inferred_door(self):
        self.check_row('Mustang', '', 'Mustang', '')

    def test_existing_suffix(self):
        self.check_row('Wrangler 2dr', '2dr JL', 'Wrangler 2dr', 'JL')

    def test_other_region(self):
        row = {'DIMENSION-ID': 'example EU', 'MODEL': 'Wrangler', '版本': '2dr'}
        self.assertEqual(module.transform(row, RULES), row)
