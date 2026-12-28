"""Unit tests for LiveStreamService, LiveRoomManager, and /api/livestreams routes (`app/services/livestream_service.py`, `app/routes/livestream.py`)."""

import asyncio
import json
import types
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

pytestmark = pytest.mark.unit

from main import app
from app.database import get_db
from app.routes import livestream as livestream_route
from app.services.livestream_service import LiveStreamService
from app.utils.security import create_access_token
from tests.unit_mock_helpers import mock_query, mock_seq_db, mock_user


@pytest.mark.parametrize("label", ["Toxic", "Hate Speech", "Violence"])
def test_live_chat_returns_detected_label(monkeypatch, label):
    monkeypatch.setattr("app.services.livestream_service.predict_vi_content", lambda _: {
        "label": label, "confidence": 0.95, "action": "warn"
    })
    blocked, score, reason, detected = LiveStreamService.analyze_content_with_label("Nội dung thử nghiệm")
    assert blocked is True
    assert score == 0.95
    assert reason
    assert detected == label


def test_live_chat_normal_and_keyword_fallback(monkeypatch):
    monkeypatch.setattr("app.services.livestream_service.predict_vi_content", lambda _: {
        "label": "Normal", "confidence": 0.99, "action": "allow"
    })
    assert LiveStreamService.analyze_content_with_label("Xin chào")[0::3] == (False, None)
    assert LiveStreamService.analyze_content_with_label("đồ ngu")[3] == "Toxic"


def test_livestream_service_unit(monkeypatch):
    monkeypatch.setattr("app.services.livestream_service.predict_vi_content", lambda _: {"label": "Normal", "confidence": 0.99, "action": "allow"})
    now = datetime.utcnow()
    ls_sess = types.SimpleNamespace(id=5, streamer_id="u1", title="L", description="D", category="C", status="LIVE", viewer_count=1, violation_count=0, created_at=now, ended_at=None)
    db_ls = MagicMock()
    db_ls.query.return_value = mock_query(first_val=ls_sess, all_val=[ls_sess])

    assert LiveStreamService.create_session(db_ls, "u1", "T", "D", "C")
    assert LiveStreamService.get_active_sessions(db_ls) == [ls_sess]
    assert LiveStreamService.get_session_by_id(db_ls, 5) == ls_sess
    assert isinstance(LiveStreamService.moderate_frame(db_ls, 5, "x", "normal"), tuple)
    assert isinstance(LiveStreamService.moderate_frame(db_ls, 5, "x", "violence"), tuple)
    assert LiveStreamService.end_session(db_ls, 5, "u1").status == "ENDED"
    assert LiveStreamService.emergency_terminate(db_ls, 5, "reason").status == "TERMINATED_FOR_VIOLATION"

    # Comments & sanctions & frame warnings/terminations
    live_sess = types.SimpleNamespace(id=5, streamer_id="u1", title="L", description="D", category="C", status="LIVE", viewer_count=1, violation_count=0, termination_reason=None, created_at=now, ended_at=None)
    cmt_ok = LiveStreamService.post_comment(mock_seq_db(mock_query(first_val=live_sess)), 5, "u2", "Xin chào!")
    assert cmt_ok.is_blocked is False
    cmt_bad = LiveStreamService.post_comment(mock_seq_db(mock_query(first_val=live_sess)), 5, "u2", "Đồ ngu khốn")
    assert cmt_bad.is_blocked is True
    assert LiveStreamService.get_comments(mock_seq_db(mock_query(all_val=[cmt_ok])), 5) == [cmt_ok]

    monkeypatch.setattr("app.services.livestream_service.predict_vi_content", lambda content: {"label": "Toxic", "confidence": 0.99})
    db_cmt = mock_seq_db(mock_query(first_val=live_sess), mock_query(count_val=3))
    db_cmt.refresh.side_effect = lambda obj: setattr(obj, "id", 10)
    assert LiveStreamService.post_comment(db_cmt, 5, "u2", "xấu xa").is_blocked is True

    live_sess2 = types.SimpleNamespace(id=6, streamer_id="u1", status="LIVE", violation_count=0, termination_reason=None, ended_at=None)
    ok_w, _, act_w = LiveStreamService.moderate_frame(mock_seq_db(mock_query(first_val=live_sess2), mock_query(count_val=1)), 6, "danger_pattern", "normal")
    assert ok_w is False and act_w == "WARNED"
    ok_t, _, act_t = LiveStreamService.moderate_frame(mock_seq_db(mock_query(first_val=live_sess), mock_query(count_val=1)), 5, None, "violence_critical")
    assert ok_t is False and act_t == "EMERGENCY_TERMINATED"

    # Error branches
    ended_sess = types.SimpleNamespace(id=5, streamer_id="u1", status="ENDED", violation_count=0)
    for fn in [
        lambda: LiveStreamService.get_session_by_id(mock_seq_db(mock_query(first_val=None)), 99),
        lambda: LiveStreamService.end_session(mock_seq_db(mock_query(first_val=live_sess)), 5, "u2"),
        lambda: LiveStreamService.end_session(mock_seq_db(mock_query(first_val=None)), 99, "u1"),
        lambda: LiveStreamService.post_comment(mock_seq_db(mock_query(first_val=None)), 99, "u1", "hi"),
        lambda: LiveStreamService.post_comment(mock_seq_db(mock_query(first_val=ended_sess)), 5, "u1", "hi"),
        lambda: LiveStreamService.emergency_terminate(mock_seq_db(mock_query(first_val=None)), 99, "r"),
    ]:
        with pytest.raises(HTTPException):
            fn()
    assert LiveStreamService.moderate_frame(mock_seq_db(mock_query(first_val=ended_sess)), 5, "x", "nsfw")[0] is False


def test_livestream_routes_room_manager_and_websocket_unit(monkeypatch):
    monkeypatch.setattr("app.services.livestream_service.predict_vi_content", lambda _: {"label": "Normal", "confidence": 0.99, "action": "allow"})
    async def _check_lm():
        lm = livestream_route.LiveRoomManager()
        ws = MagicMock()
        ws.accept = AsyncMock()
        ws.send_json = AsyncMock()
        await lm.join_room(1, "u1", ws)
        await lm.send_to_user(1, "u1", {"type": "HI"})
        await lm.leave_room(1, "u1", ws)

    asyncio.run(_check_lm())

    now = datetime.utcnow()
    fake_db = MagicMock()
    fake_db.query.return_value = mock_query(first_val=mock_user("u1", "U1"), all_val=[])
    fake_sess = types.SimpleNamespace(id=5, streamer_id="u1", title="L", description="D", category="C", status="LIVE", viewer_count=1, violation_count=0, created_at=now, ended_at=None)
    fake_cmt = types.SimpleNamespace(id=9, session_id=5, user_id="u1", content="ok", is_blocked=False, toxic_score=0.0, violation_reason=None, created_at=now)
    app.dependency_overrides[get_db] = lambda: fake_db
    hdr = {"Authorization": f"Bearer {create_access_token({'sub': 'u1'})}"}

    try:
        monkeypatch.setattr(LiveStreamService, "create_session", lambda *a, **kw: fake_sess)
        monkeypatch.setattr(LiveStreamService, "get_active_sessions", lambda *a, **kw: [fake_sess])
        monkeypatch.setattr(LiveStreamService, "get_session_by_id", lambda *a, **kw: fake_sess)
        monkeypatch.setattr(LiveStreamService, "end_session", lambda *a, **kw: fake_sess)
        monkeypatch.setattr(LiveStreamService, "post_comment", lambda *a, **kw: fake_cmt)
        monkeypatch.setattr(LiveStreamService, "get_comments", lambda *a, **kw: [fake_cmt])
        monkeypatch.setattr(LiveStreamService, "moderate_frame", lambda *a, **kw: (True, "An toàn", "NONE"))
        monkeypatch.setattr(LiveStreamService, "emergency_terminate", lambda *a, **kw: fake_sess)
        monkeypatch.setattr(livestream_route, "SessionLocal", lambda: fake_db)

        with TestClient(app) as client:
            assert client.post("/api/livestreams", headers=hdr, json={"title": "Live Test Title", "description": "Desc", "category": "Chat"}).status_code == 200
            assert client.get("/api/livestreams").status_code == 200
            assert client.get("/api/livestreams/5").status_code == 200
            assert client.post("/api/livestreams/5/end", headers=hdr).status_code == 200
            assert client.post("/api/livestreams/5/comments", headers=hdr, json={"content": "ok"}).status_code == 200
            assert client.get("/api/livestreams/5/comments").status_code == 200
            assert client.post("/api/livestreams/5/moderate-frame", json={"frame_base64": "x", "sample_tag": "normal"}).status_code == 200
            assert client.post("/api/livestreams/5/terminate", headers=hdr).status_code == 200

            with client.websocket_connect("/api/livestreams/ws/5/u1") as lws:
                _ = lws.receive_json()
                lws.send_text("ping")
                assert lws.receive_text() == "pong"
                lws.send_text(json.dumps({"type": "LIVE_CHAT", "content": "Đồ ngu khốn"}))
                alert = lws.receive_json()
                assert alert["type"] == "CHAT_MODERATION_ALERT"
                assert alert["label"] == "Toxic"
                lws.send_text(json.dumps({"type": "LIVE_CHAT", "content": "Tuyệt vời"}))
                assert lws.receive_json()["type"] == "NEW_LIVE_COMMENT"
                lws.send_text(json.dumps({"type": "LIVE_REACTION", "reaction": "❤️"}))
                assert lws.receive_json()["type"] == "FLOATING_REACTION"
                lws.send_text(json.dumps({"type": "FRAME_CHECK", "frame_base64": "x", "sample_tag": "normal"}))
                lws.send_text(json.dumps({"type": "STREAM_ENDED", "streamer_name": "U1"}))
                assert lws.receive_json()["type"] == "STREAM_ENDED"
    finally:
        app.dependency_overrides.clear()
