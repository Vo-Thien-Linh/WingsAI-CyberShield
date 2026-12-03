"""Unit tests for Moderation routes, AI text service, and Search route (`app/routes/moderate.py`, `app/services/ai_services.py`, `app/routes/search.py`)."""

import contextlib
import io
import types
from datetime import datetime
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

pytestmark = pytest.mark.unit

from main import app
from app.database import get_db
from app.routes import moderate as moderate_route
from app.services import ai_services
from app.utils.security import create_access_token
from tests.unit_mock_helpers import mock_query, mock_user


def test_ai_services_predict_fallback_and_mock_model_unit():
    saved = (ai_services.torch, ai_services.F, ai_services.tokenizer, ai_services.model)
    try:
        ai_services.model = None
        assert ai_services.predict_vi_content("")["label"] == "Normal"
        assert ai_services.predict_vi_content("Xin chào")["label"] == "Normal"
        assert ai_services.predict_vi_content("Đồ ngu")["label"] == "Toxic"
        assert ai_services.predict_vi_content("Kỳ thị")["label"] == "Hate Speech"
        assert ai_services.predict_vi_content("Tao giết")["label"] == "Violence"

        for idx, expected in [(0, "Normal"), (1, "Toxic"), (2, "Hate Speech"), (3, "Violence")]:
            ai_services.torch = types.SimpleNamespace(
                no_grad=lambda: contextlib.nullcontext(),
                max=lambda probs, dim=0, _i=idx: (types.SimpleNamespace(item=lambda: 0.92), types.SimpleNamespace(item=lambda _i=_i: _i)),
            )
            ai_services.F = types.SimpleNamespace(softmax=lambda logits, dim=-1: [[0.1, 0.2, 0.3, 0.4]])
            ai_services.tokenizer = lambda text, **kw: {"input_ids": [[1]]}
            ai_services.model = lambda **kw: types.SimpleNamespace(logits=[[0.1, 0.2, 0.3, 0.4]])
            assert ai_services.predict_vi_content("sample")["label"] == expected
    finally:
        ai_services.torch, ai_services.F, ai_services.tokenizer, ai_services.model = saved

    for txt in ["tao giết chết mày", "đồ ngu khốn nạn", "hôm nay trời đẹp quá"]:
        assert "label" in ai_services.predict_vi_content(txt)


def test_moderate_and_search_routes_unit(monkeypatch):
    # Moderate router endpoints
    m_app = FastAPI()
    m_app.include_router(moderate_route.router)
    monkeypatch.setattr(moderate_route, "infer_image", lambda u: {"scores": {"safe": 0.95, "nsfw": 0.03, "violence": 0.02}})
    monkeypatch.setattr(moderate_route, "infer_image_bytes", lambda b: {"scores": {"safe": 0.95, "nsfw": 0.03, "violence": 0.02}})

    with TestClient(m_app) as mc:
        assert mc.post("/moderate", json={"text": "Xin chào"}).status_code == 200
        assert mc.post("/moderate/image", json={"image_url": "https://a.test/1.jpg"}).status_code == 200
        assert mc.post("/moderate/image/preview", files={"file": ("a.png", io.BytesIO(b"123"), "image/png")}).status_code == 200

        monkeypatch.setattr(moderate_route, "predict_vi_content", lambda txt: {"label": "Toxic", "confidence": 0.9, "action": "hide", "reason": "toxic"})
        assert mc.post("/moderate", json={"text": "xấu"}).json()["label"] == "Toxic"
        monkeypatch.setattr(moderate_route, "predict_vi_content", lambda txt: {"label": "Hate Speech", "confidence": 0.9, "action": "hide", "reason": "hate"})
        assert mc.post("/moderate", json={"text": "ghét"}).json()["label"] == "Hate Speech"
        monkeypatch.setattr(moderate_route, "predict_vi_content", lambda txt: {"label": "Violence", "confidence": 0.9, "action": "block", "reason": "violence"})
        assert mc.post("/moderate", json={"text": "đánh"}).json()["label"] == "Violence"

        assert mc.post("/moderate/image/preview", files={"file": ("a.txt", b"hello", "text/plain")}).status_code == 415
        monkeypatch.setattr(moderate_route, "infer_image", lambda url: (_ for _ in ()).throw(moderate_route.ImageModerationFailure("fail")))
        assert mc.post("/moderate/image", json={"image_url": "https://x/y.jpg"}).status_code == 200
        monkeypatch.setattr(moderate_route, "infer_image_bytes", lambda data: (_ for _ in ()).throw(moderate_route.ImageModerationFailure("fail")))
        assert mc.post("/moderate/image/preview", files={"file": ("a.png", b"pngbytes", "image/png")}).status_code == 200

    # Search route with empty & non-empty mocked user/post results
    now = datetime.utcnow()
    fake_db = MagicMock()
    u1 = mock_user("u1", "U1")
    post_row = types.SimpleNamespace(id=1, content="hello alice", image_url=None, author_id="u1", created_at=now)
    app.dependency_overrides[get_db] = lambda: fake_db
    hdr = {"Authorization": f"Bearer {create_access_token({'sub': 'u1'})}"}

    try:
        with TestClient(app) as client:
            fake_db.query.return_value = mock_query(first_val=u1, all_val=[])
            assert client.get("/api/search?q=test", headers=hdr).status_code == 200
            fake_db.query.side_effect = [mock_query(all_val=[u1]), mock_query(all_val=[(post_row, "u1", "U1", None)])]
            assert client.get("/api/search?q=alice").status_code == 200
    finally:
        app.dependency_overrides.clear()
