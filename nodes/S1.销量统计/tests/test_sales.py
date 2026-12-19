import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path
from openpyxl import Workbook

node = Path(__file__).resolve().parents[1]
module = importlib.util.spec_from_file_location("pickup_sales_run", node/"src/run.py")
runner = importlib.util.module_from_spec(module)
module.loader.exec_module(runner)


class TestSales(unittest.TestCase):
    def test_overlap_and_combined_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp)
            directory = data/"销量"
            directory.mkdir()
            (data/"皮卡SKU对应.csv").write_text("店铺,MSKU,车型,CAB,BED,适配年份\nA,S,Ford Ranger,Regular/SuperCab,6.0,1993-2011\n",encoding="utf8")
            book = Workbook()
            book.active.append(["时间","国家","店铺","ASIN","MSKU","销量","标题"])
            book.active.append(["2026-11-12","美国","A","ASIN","S",3,"Ford Ranger"])
            first = directory/"01.xlsx"
            other = directory/"02.xlsx"
            book.save(first)
            shutil.copyfile(first,other)
            catalog = {"columns":[],"rows":[]}
            result = runner.build(catalog,data)
            self.assertEqual([r["units"] for r in result["sales"]],[3])
            self.assertEqual(result["sales"][0]["cab"],"Regular/SuperCab")
            book.active["F2"]=4
            book.save(other)
            with self.assertRaisesRegex(ValueError,"重叠"):
                runner.build(catalog,data)


    def test_catalog_and_sales_categories(self):
        cases = [
            ("Pickup", "古董车", "4L-0", "皮卡"),
            ("Sedan", "常规三厢", "4XL-0", "经典车"),
            ("Sedan", "大型经典车", "3XL", "其他"),
            ("Coupe", "古董车", "无可用尺码", "其他"),
            ("SUV", "方正 SUV", "3XL", "普通车"),
        ]
        for body, shape, size, expected in cases:
            with self.subTest(body=body, shape=shape, size=size):
                self.assertEqual(runner.vehicle_category({"结构":body, "SHAPE":shape, "自动尺码":size}), expected)
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp)
            (data/"销量").mkdir()
            (data/"车型SKU对应.csv").write_text("店铺,MSKU,车型,车类,适配年份\nUS,C1,Ford LTD,经典车,1978\n",encoding="utf8")
            book = Workbook()
            book.active.append(["时间","国家","店铺","ASIN","MSKU","销量","标题"])
            book.active.append(["2026-11-12","美国","US","ASIN","C1",2,"Ford LTD"])
            book.save(data/"销量/销量.xlsx")
            result = runner.build({"columns":[],"rows":[]},data)
            self.assertEqual(result["sales"][0]["category"], "经典车")
            self.assertEqual(result["listings"][0]["category"], "经典车")
            self.assertEqual(sum(r["units"] for r in result["sales"]), 2)
