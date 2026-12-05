"""PostgreSQL 17 integration tests for Livestream API & WebSocket (`app/routes/livestream.py`, `app/services/livestream_service.py`)."""

import json

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.user import User
from app.routes import livestream as livestream_route
from app.utils.security import create_access_token, hash_password
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db


@pytest.fixture(scope="function")
def client_and_users(monkeypatch):
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    streamer_id = "11111111-aaaa-1111-1111-111111111111"
    viewer_id = "22222222-bbbb-2222-2222-222222222222"

    db = TestingSessionLocal()
    db.add_all([
        User(
            id=streamer_id,
            username="streamer_one",
            email="streamer@example.com",
            phone="0944444444",
            full_name="Streamer One",
            password_hash=hash_password("Password123"),
            role="USER",
            status="active",
            is_verified=True,
        ),
        User(
            id=viewer_id,
            username="viewer_one",
            email="viewer@example.com",
            phone="0955555555",
            full_name="Viewer One",
            password_hash=hash_password("Password123"),
            role="USER",
            status="active",
            is_verified=True,
        ),
    ])
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(livestream_route, "SessionLocal", TestingSessionLocal)
    streamer_token = create_access_token({"sub": streamer_id})
    viewer_token = create_access_token({"sub": viewer_id})
    try:
        with TestClient(app) as client:
            yield client, streamer_id, viewer_id, streamer_token, viewer_token
    finally:
        app.dependency_overrides.clear()


def test_livestream_create_list_detail_and_end_lifecycle(client_and_users):
    client, streamer_id, _, streamer_token, viewer_token = client_and_users
    streamer_headers = {"Authorization": f"Bearer {streamer_token}"}
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}

    # Unauthenticated creation rejected & missing session returns 404
    assert client.post("/api/livestreams", json={"title": "Live Test", "description": "Mô tả", "category": "Trò chuyện"}).status_code == 401
    assert client.get("/api/livestreams/999999").status_code == 404

    # Streamer creates live session
    create_res = client.post(
        "/api/livestreams",
        headers=streamer_headers,
        json={"title": "Hỏi đáp an toàn mạng", "description": "Phiên livestream kiểm thử tích hợp", "category": "Giáo dục"},
    )
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    session_id = created["id"]
    assert created["streamer_id"] == streamer_id
    assert created["status"].upper() == "LIVE"

    # Active livestreams list & detail endpoint
    assert session_id in [s["id"] for s in client.get("/api/livestreams").json()]
    detail_res = client.get(f"/api/livestreams/{session_id}")
    assert detail_res.status_code == 200 and detail_res.json()["title"] == "Hỏi đáp an toàn mạng"

    # Viewer cannot end someone else's livestream; streamer ends cleanly
    assert client.post(f"/api/livestreams/{session_id}/end", headers=viewer_headers).status_code in (400, 403)
    end_res = client.post(f"/api/livestreams/{session_id}/end", headers=streamer_headers)
    assert end_res.status_code == 200 and end_res.json()["status"].upper() == "ENDED"
    assert session_id not in [s["id"] for s in client.get("/api/livestreams").json()]

    # Commenting on an ended livestream returns 400
    assert client.post(f"/api/livestreams/{session_id}/comments", headers=viewer_headers, json={"content": "After end"}).status_code == 400


def test_livestream_moderation_sanctions_frame_escalation_and_websocket(client_and_users):
    client, streamer_id, viewer_id, streamer_token, viewer_token = client_and_users
    h_streamer = {"Authorization": f"Bearer {streamer_token}"}
    h_viewer = {"Authorization": f"Bearer {viewer_token}"}

    # Creating a 2nd live session automatically ends the previous active session
    s1 = client.post("/api/livestreams", headers=h_streamer, json={"title": "First Live", "description": "D1", "category": "Chat"}).json()
    s2 = client.post("/api/livestreams", headers=h_streamer, json={"title": "Live WS Test", "description": "Desc", "category": "Chat"}).json()
    sid = s2["id"]
    assert sid != s1["id"]

    # Safe comment & 3 toxic comments trigger MUTED_5M sanction
    assert client.post(f"/api/livestreams/{sid}/comments", headers=h_viewer, json={"content": "Chào buổi sáng!"}).status_code == 200
    for idx in range(3):
        blocked = client.post(f"/api/livestreams/{sid}/comments", headers=h_viewer, json={"content": f"Đồ ngu khốn nạn {idx}"})
        assert blocked.status_code == 200 and blocked.json()["is_blocked"] is True
    assert len(client.get(f"/api/livestreams/{sid}/comments").json()) >= 1

    # Frame moderation: normal -> safe, danger_pattern -> WARNED
    assert client.post(f"/api/livestreams/{sid}/moderate-frame", json={"frame_base64": "abc", "sample_tag": "normal"}).json()["is_safe"] is True
    warn_res = client.post(f"/api/livestreams/{sid}/moderate-frame", json={"frame_base64": "danger_pattern_frame", "sample_tag": "normal"})
    assert warn_res.status_code == 200 and warn_res.json()["action_taken"] == "WARNED"

    # Livestream WebSocket room: join, ping/pong, LIVE_CHAT (blocked & safe), LIVE_REACTION, STREAM_OFFER, STREAM_ENDED
    with client.websocket_connect(f"/api/livestreams/ws/{sid}/{streamer_id}") as ws_host:
        _ = ws_host.receive_json()  # ROOM_STATUS
        ws_host.send_text("ping")
        assert ws_host.receive_text() == "pong"

        with client.websocket_connect(f"/api/livestreams/ws/{sid}/{viewer_id}") as ws_viewer:
            _ = ws_viewer.receive_json()  # ROOM_STATUS
            _ = ws_host.receive_json()  # ROOM_STATUS for viewer

            ws_viewer.send_text(json.dumps({"type": "LIVE_CHAT", "content": "Đồ khốn nạn"}))
            assert ws_viewer.receive_json()["type"] == "CHAT_MODERATION_ALERT"

            ws_viewer.send_text(json.dumps({"type": "LIVE_CHAT", "content": "Nội dung rất hay", "user_name": "Viewer"}))
            assert ws_viewer.receive_json()["type"] == "NEW_LIVE_COMMENT"

            ws_viewer.send_text(json.dumps({"type": "LIVE_REACTION", "reaction": "🔥"}))
            assert ws_viewer.receive_json()["type"] == "FLOATING_REACTION"

            ws_host.send_text(json.dumps({"type": "STREAM_OFFER", "target_user_id": viewer_id, "sdp": "x"}))
            assert ws_viewer.receive_json()["type"] == "STREAM_OFFER"

            ws_host.send_text(json.dumps({"type": "STREAM_ENDED", "streamer_name": "Host"}))
            assert ws_viewer.receive_json()["type"] == "STREAM_ENDED"

    # Critical frame auto-terminates session; subsequent frame returns action_taken=NONE
    term_frame = client.post(f"/api/livestreams/{sid}/moderate-frame", json={"frame_base64": "x", "sample_tag": "violence_critical"})
    assert term_frame.status_code == 200 and term_frame.json()["action_taken"] == "EMERGENCY_TERMINATED"
    after_end = client.post(f"/api/livestreams/{sid}/moderate-frame", json={"frame_base64": "x", "sample_tag": "normal"})
    assert after_end.status_code == 200 and after_end.json()["action_taken"] == "NONE"

    # Fresh session: nsfw & violence sample tags + explicit emergency terminate endpoint
    s3 = client.post("/api/livestreams", headers=h_streamer, json={"title": "Terminate Target", "description": "D", "category": "Chat"}).json()
    assert client.post(f"/api/livestreams/{s3['id']}/moderate-frame", json={"frame_base64": "abc", "sample_tag": "nsfw"}).json()["is_safe"] is False
    assert client.post(f"/api/livestreams/{s3['id']}/moderate-frame", json={"frame_base64": "abc", "sample_tag": "violence"}).json()["is_safe"] is False
    s4 = client.post("/api/livestreams", headers=h_streamer, json={"title": "Terminate Direct", "description": "D", "category": "Chat"}).json()
    term_res = client.post(f"/api/livestreams/{s4['id']}/terminate?reason=Test+stop", headers=h_streamer)
    assert term_res.status_code == 200 and term_res.json()["status"] == "TERMINATED_FOR_VIOLATION"
