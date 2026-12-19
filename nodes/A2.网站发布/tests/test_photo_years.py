"""Validate photo years against their frozen evidence and covered intervals."""
import csv
from pathlib import Path
import sys

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / 'src'))
from tools.photo_years import compile_years, year_list

SOURCE=PROJECT/'data/图片年款/图片年款.csv'


def test_photo_year_coverage():
    index, count=compile_years(SOURCE)
    rows=list(csv.DictReader(SOURCE.open(encoding='utf-8-sig')))
    assert count==len(rows)>0
    assert set(index['photos'])=={r['SHA256'] for r in rows}
    for row in rows:
        year,basis=index['photos'][row['SHA256']]
        assert 1800<=year<2100
        if year not in year_list(row['适用年段']):
            assert basis=='待核' and '同图年段不交' in row['待核']
        if row['原年段'] in {'1500','2500','3500'}:
            assert row['类别']=='皮卡'
            assert row['皮卡工作表标题'] and year in year_list(row['适用年段'])


def test_sample_and_gaps():
    index,_=compile_years(SOURCE)
    assert index['photos']['b1ee98949b5f2f39c1360ed62fc49b96d3b7800c70ede0dbcc57e865e5d0b49d']==[2012,'外观代表']
    assert index['photos']['a7abfb1c53ec301ba54328c336fce922c2b5f0c85c02d73880d6474826739fc1']==[2024,'样图核对']
    assert year_list(index['pickups']['P101:DOUBLE:侧视图'][0])=={2003,2004,2005,2006,2014,2015}
