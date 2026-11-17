import importlib.util
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('sales_common',ROOT/'nodes/02.销量评估/scripts/common.py')
common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)


def test_model_split_keeps_original_sales_atom_and_family():
    old={'MAKE':'Ford','MODEL':'F-150','版本':'Raptor R','YEAR':'2026','CAB':'SuperCrew','BED':'5.5','结构':'Pickup'}
    new={**old,'MODEL':'F-150 Raptor','版本':'R','SALES_BASIS_MODEL':'F-150','SALES_BASIS_VERSION':'Raptor R'}
    assert common.sales_atom_key(old)==common.sales_atom_key(new)
    assert common.model_year_key(old)==common.model_year_key(new)
    assert new['MODEL']=='F-150 Raptor'
