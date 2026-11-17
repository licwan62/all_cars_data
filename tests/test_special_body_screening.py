import importlib.util
import json
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('screen',ROOT/'scripts/screen_us_special_bodies.py')
screen=importlib.util.module_from_spec(spec)
spec.loader.exec_module(screen)
CONFIG=json.loads((ROOT/'nodes/01.整理尺寸库/data/us/special_body_screening.json').read_text(encoding='utf-8'))


class ScreeningTest(unittest.TestCase):
    def row(self, **changes):
        return {'YEAR':'2020-2024','代际':'gen1','结构':'SUV','CAB':'','BED':'',
                'L-MM':'4500','W-MM':'1800','H-MM':'1700','自动尺码':'YL','版本':'',**changes}

    def test_controlled_size_difference(self):
        found=screen.assess(self.row(),self.row(**{'版本':'Widebody','W-MM':'1900','自动尺码':'XL'}),CONFIG)
        self.assertEqual((found['证据等级'],found['优先级'],found['处置']),('E2','P1','版本候选'))

    def test_different_generation_is_not_variant(self):
        self.assertIsNone(screen.assess(self.row(),self.row(**{'代际':'gen2','L-MM':'4800'}),CONFIG))

    def test_non_overlapping_years(self):
        self.assertIsNone(screen.assess(self.row(),self.row(**{'YEAR':'2025','W-MM':'1900'}),CONFIG))

    def test_existing_bed_field(self):
        found=screen.assess(self.row(**{'结构':'Pickup','BED':'5'}),self.row(**{'结构':'Pickup','BED':'6','L-MM':'4900'}),CONFIG)
        self.assertEqual(found['处置'],'现有字段差异')

    def test_missing_generation_is_weaker(self):
        found=screen.assess(self.row(**{'代际':''}),self.row(**{'L-MM':'4700'}),CONFIG)
        self.assertEqual(found['证据等级'],'E1')

    def test_name_alone_not_dimension_evidence(self):
        self.assertIsNone(screen.assess(self.row(),self.row(**{'版本':'Raptor'}),CONFIG))

    def test_blank_version_anomaly_not_missed(self):
        found=screen.assess(self.row(),self.row(**{'W-MM':'1900'}),CONFIG)
        self.assertEqual(found['处置'],'同版本尺寸异常')

    def test_small_rounding_difference(self):
        self.assertIsNone(screen.assess(self.row(),self.row(**{'W-MM':'1801'}),CONFIG))
