"""Exercise mapping changes in a fresh instance without production credentials or assets."""
import base64
import io
import json
import os
from pathlib import Path
import sys
import types
from unittest.mock import patch
import importlib.util
import pytest


@pytest.fixture
def service(tmp_path,monkeypatch):
    folder=Path(__file__).resolve().parents[1]/"src/service"
    monkeypatch.syspath_prepend(str(folder))
    monkeypatch.setenv("FIT_DATA",str(tmp_path))
    archive=tmp_path/"patterns.json"
    archive.write_text("[]")
    monkeypatch.setenv("FIT_PATTERNS",str(archive))
    mock=types.ModuleType("vehicles")
    mock.Catalog=object
    monkeypatch.setitem(sys.modules,"vehicles",mock)
    monkeypatch.delitem(sys.modules,"specs",raising=False)
    spec=importlib.util.spec_from_file_location("mapping_service",folder/"server.py")
    s=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(s)
    s.urlopen=lambda *a,**kw:io.BytesIO(b'{"name":"qa","role":"admin"}')
    s.pdf_preview=lambda raw:b"preview"
    cat=sys.modules["specs"].Specs.__new__(sys.modules["specs"].Specs)
    cat.version="demo"
    cat.origin="fixture"
    cat.aliases={"d-2021":"stable-2021"}
    cat.moves={"stable-2021":"d-2021"}
    cat.catalog=types.SimpleNamespace(detail=lambda k,entry,y:dict(vehicle_id=f"d-{y}"),
                                      get=lambda vid:dict(year=int(vid[-4:])))
    row=dict.fromkeys(sys.modules["specs"].FIELDS,"")
    row.update(market="US",make="Demo",model="One")
    cat.index={"d":row}
    cat.rows=[(row,("US",2020,2022),"d","demoone")]
    s.specs=lambda:cat
    yield s
    s.executor.shutdown()
    sys.modules.pop("specs",None)


def test_mapping_editions_and_permissions(service):
    s=service
    c=s.app.test_client()
    path=s.BASE+"/drawings"
    def change(code=200,**kw):
        reply=c.post(path,json=dict(code="HAIL-QA",**kw),headers={"X-Fit-Request":"1","Idempotency-Key":s.uid()})
        assert reply.status_code==code,reply.data
        return reply.json
    def catalog(mode,offset=0):
        return c.get(s.BASE+"/mapping-configs",query_string=dict(mapping=mode,offset=offset)).json
    data=dict(action="save",label="QA",project="hail",length="505",height="125",rev=-1,pdf=base64.b64encode(b"one").decode())
    with patch.object(s,"urlopen",lambda *a,**kw:io.BytesIO(b'{"name":"read","role":"user"}')):
        change(403,**data)
    first=change(**data)
    change(409,**data)
    link=change(action="link",rev=1,edition=first["edition"],source_version="demo",vehicle_id="stable-2021",reason="test")
    assert catalog("none")["total"]==2
    assert catalog("noFit")["total"]==3
    assert catalog("linked")["items"][0]["drawings"]==["HAIL-QA"]
    assert catalog("none",1)["items"][0]["year"]==2022
    change(409,action="delete",rev=2,edition=first["edition"])
    new=change(**dict(data,rev=link["rev"],edition=first["edition"],pdf=base64.b64encode(b"two").decode()))
    assert new["edition"]!=first["edition"] and not new["direct"]
    assert c.get(s.BASE+"/drawing-files/"+first["edition"]+"/pdf").data==b"one"
    change(action="delete",rev=3,edition=new["edition"])
    assert not s.patterns()
    change(action="restore",rev=4,edition=new["edition"])
    assert s.patterns()[0]["edition"]==new["edition"]
