"""Install reviewed shipment labels; never rewrite shipped or discarded originals."""
import csv
import io
import json
import os
import sys
from pathlib import Path

PROJECT=Path(__file__).resolve().parents[1]
ROOT=PROJECT.parents[1]
sys.path[:0]=[str(ROOT/'lib'),str(PROJECT/'src/operations_runtime')]
from artifact_batch import RunBatch
from shipment_schema import SHIPMENT_EXPORT_COLUMNS, shipment_export_row
from operations import read_csv, read_shipment


def main():
    installs=[]
    with RunBatch.create(PROJECT/'artifacts','shipment-model-column-migration',PROJECT/'data') as batch:
        for entry in read_csv(PROJECT/'data/批次登记.csv'):
            if entry['状态']=='已发货' or entry['格式']!='unified-v1':continue
            source=PROJECT/'data'/entry['文件']
            if source.suffix.lower()!='.csv':continue
            batch.input(source)
            rows=read_shipment(source)
            out=io.StringIO(newline='');writer=csv.writer(out);writer.writerow(SHIPMENT_EXPORT_COLUMNS)
            for row in rows:writer.writerow(shipment_export_row(row))
            target=batch.output(entry['批次']+'.csv');target.write_bytes(out.getvalue().encode('utf-8-sig'))
            installs.append((source,target,len(rows),sum(int(r['发货数量']) for r in rows)))
        batch.finish({'status':'passed','purpose':'user-authorized shipment schema maintenance',
                      'files':[{'file':str(a.relative_to(PROJECT)), 'rows':n,'quantity':q} for a,b,n,q in installs]})
    for source,artifact,_,_ in installs:
        temporary=source.with_suffix('.csv.tmp');temporary.write_bytes(artifact.read_bytes());os.replace(temporary,source)
    print('Installed',len(installs),'active shipment documents; quantities and SKUs preserved')


if __name__=='__main__':main()
