import io
import sys
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
import importlib.util

node=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(node/"src/service"))
from importer import cloth_base,hail_size,groups,svg,unzip
spec=importlib.util.spec_from_file_location("gallery_node",node/"src/run.py")
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class GalleryTests(unittest.TestCase):
    def test_hail_exports(self):
        self.assertEqual(hail_size("SIX_VIEWS.svg","3XL-520_HAIL-拼片_sewing.zip"),"3XL-520")
        self.assertEqual(hail_size("YM_HAIL-拼片_sewing"),"YM")
        self.assertEqual(hail_size("3XL_HAIL-拼片_sewing.001"),"3XL")
        self.assertEqual(hail_size("other.zip"),"")
        self.assertEqual(cloth_base("sewing.001"),cloth_base("sewing.002"))
        for name in ("sewing.01","sewing.001-test","sewing-001","sewing.001.002"):
            self.assertNotEqual(cloth_base(name),"sewing")

    def test_standard_name_and_units(self):
        row=dict(make="Nissan",model="Frontier",cab_oem="Crew",bed_label="5",
                 body_type="Pickup",length_mm=5220,width_mm=1849,height_mm=1781)
        self.assertEqual(module.standard([dict(snapshot=row,type="精确模拟")]),
                         ("Nissan Frontier","","Pickup","Crew","5","522","184.9","178.1","精确模拟"))
        self.assertEqual(module.standard([]),("",)*9)

    def test_display_cloth_tracks_version(self):
        snap=json.loads((node/"data/snapshot.json").read_bytes())
        f=snap["fit"][0]
        f["cloth"]="test.001"
        v=next(x for x in f["versions"] if x["id"]==f["current"])
        v["meta"]["cloth_object"]="test.002"
        for m in snap["model"]:
            m["links"]=[]
        for item in snap["fit"]:
            item["override"]=None
        rows=module.tables(snap,{},set())["套车效果索引.json"]["rows"]
        self.assertEqual(rows[0][3],"test.002")

    def test_empty_snapshot(self):
        result=module.tables(dict(fit=[],model=[],at="now",watermark=0,database_sha256="",assets={}),dict(US={},EU={},RU={}),set())
        self.assertEqual(len(result),9)
        self.assertIn("DIMENSION-ID",result["US/车型关联.json"]["columns"])

    def test_unsafe(self):
        for data in [b'<svg onload="a"/>',b'<!DOCTYPE svg><svg/>',b'<svg><g id="LEFT"><image href="http://example.com/a"/></g></svg>',b"<svg><script/></svg>"]:
            with self.assertRaises(ValueError):
                svg(data,{})
        for path in ("../LEFT.png","/LEFT.png","nested.zip","D:/x.svg"):
            buf=io.BytesIO()
            with zipfile.ZipFile(buf,"w") as a:
                a.writestr(path,b"bad")
            with self.assertRaises(ValueError):
                list(groups(unzip(buf)))

    def test_ignore_backup(self):
        self.assertEqual(list(groups([(".cc_batch/item.svg",b""),("backup/LEFT.png",b"")])),[])

    def test_source_ids(self):
        entries=json.loads((node.parents[1]/"pipeline.json").read_bytes())["nodes"]
        f=next(n for n in entries if n["id"]=="cover-fit-gallery")
        self.assertEqual({i["mode"] for i in f["identity_coverage"]},{"subset"})
        self.assertEqual(len(f["identity_coverage"]),3)


if __name__=="__main__":
    unittest.main()
