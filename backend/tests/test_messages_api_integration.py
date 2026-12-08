"""PostgreSQL 17 integration tests for Messages, Group Calls & Chat WebSocket (`app/routes/message.py`, `app/services/message_service.py`)."""

import json

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.friendship import Friendship
from app.models.message import Conversation
from app.models.user import User
from app.routes import message as message_route
from app.services.message_service import MessageService
from app.utils.security import create_access_token, hash_password
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db


@pytest.fixture(scope="function")
def client_and_seed(monkeypatch):
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    u1 = "11111111-1111-4111-8111-111111111111"
    u2 = "22222222-2222-4222-8222-222222222222"
    u3 = "33333333-3333-4333-8333-333333333333"

    db = TestingSessionLocal()
    for uid, uname, name in [(u1, "msg_u1", "User One"), (u2, "msg_u2", "User Two"), (u3, "msg_u3", "User Three")]:
        db.add(
            User(
                id=uid,
                username=uname,
                email=f"{uname}@example.com",
                phone=f"09{uid[:8]}",
                full_name=name,
                password_hash=hash_password("Password123"),
                role="USER",
                status="active",
                is_verified=True,
            )
        )
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(message_route, "SessionLocal", TestingSessionLocal)
    try:
        with TestClient(app) as client:
            yield client, TestingSessionLocal, (u1, u2, u3)
    finally:
        app.dependency_overrides.clear()
        message_route.active_group_calls.clear()


def test_direct_messages_conversations_recall_block_accept_decline(client_and_seed):
    client, _, (u1, u2, u3) = client_and_seed
    h1 = {"Authorization": f"Bearer {create_access_token({'sub': u1})}"}
    h2 = {"Authorization": f"Bearer {create_access_token({'sub': u2})}"}
    h3 = {"Authorization": f"Bearer {create_access_token({'sub': u3})}"}

    # Auth guard
    assert client.get("/api/messages/conversations").status_code == 401
    assert client.get("/api/messages/conversations", headers={"Authorization": "Bearer bad"}).status_code == 401

    # Online status
    online_res = client.get(f"/api/messages/users/online-status?user_ids={u1},{u2}", headers=h1)
    assert online_res.status_code == 200
    assert len(online_res.json()) == 2
    invalid_online = client.get("/api/messages/users/online-status?user_ids=group_7", headers=h1)
    assert invalid_online.status_code == 400

    # Draft check -> send message -> list -> mark read -> recall
    draft_res = client.post(f"/api/messages/conversations/with/{u2}", headers=h1)
    assert draft_res.status_code == 200
    assert draft_res.json()["is_draft"] is True

    send_res = client.post("/api/messages/send", headers=h1, json={"receiver_id": u2, "content": "Xin chào User Two!"})
    assert send_res.status_code == 200
    msg_id = send_res.json()["id"]
    conv_id = send_res.json()["conversation_id"]

    assert isinstance(client.get("/api/messages/conversations?tab=pending", headers=h2).json(), list)
    assert isinstance(client.get("/api/messages/conversations?tab=accepted", headers=h1).json(), list)
    assert len(client.get(f"/api/messages/conversations/{conv_id}", headers=h2).json()) >= 1
    assert client.put(f"/api/messages/conversations/{conv_id}/read", headers=h2).status_code == 200
    assert client.post(f"/api/messages/messages/{msg_id}/recall", headers=h1).status_code == 200

    # Accept pending conversation -> block -> blocked send rejected (403) -> unblock
    assert client.put(f"/api/messages/conversations/{conv_id}/accept", headers=h2).status_code == 200
    assert client.post(f"/api/messages/conversations/{conv_id}/block", headers=h1).status_code == 200
    assert client.post("/api/messages/send", headers=h2, json={"receiver_id": u1, "content": "Blocked"}).status_code == 403
    assert client.post(f"/api/messages/conversations/{conv_id}/unblock", headers=h1).status_code == 200

    # u1 -> u3 conversation -> u3 declines
    c13 = client.post("/api/messages/send", headers=h1, json={"receiver_id": u3, "content": "Hi u3"}).json()["conversation_id"]
    assert client.delete(f"/api/messages/conversations/{c13}", headers=h3).status_code == 200
    assert len(client.get("/api/messages/conversations", headers=h1).json()) >= 1


def test_friend_auto_conversations_media_previews_and_service_guards(client_and_seed):
    client, SessionLocal, (u1, u2, u3) = client_and_seed
    h1 = {"Authorization": f"Bearer {create_access_token({'sub': u1})}"}
    h2 = {"Authorization": f"Bearer {create_access_token({'sub': u2})}"}
    h3 = {"Authorization": f"Bearer {create_access_token({'sub': u3})}"}

    # Accepted friendships: u1-u2 (no conv -> auto-create), u1-u3 (pending conv -> auto-upgrade)
    db = SessionLocal()
    db.add_all([
        Friendship(requester_id=u1, addressee_id=u2, status="accepted"),
        Friendship(requester_id=u1, addressee_id=u3, status="accepted"),
        Conversation(user1_id=u1, user2_id=u3, status="pending", initiated_by=u1, type="direct"),
    ])
    db.commit()
    db.close()

    convs = client.get("/api/messages/conversations", headers=h1).json()
    assert len(convs) >= 2
    conv_u2 = next(c for c in convs if c.get("user") and c["user"]["id"] == u2)
    conv_id = conv_u2["id"]

    # Send media types (image, video, audio, file, call_log) and render conversation previews
    for mtype in ("image", "video", "audio", "file", "call_log"):
        res = client.post(
            "/api/messages/send",
            headers=h1,
            json={
                "receiver_id": u2,
                "content": "Call" if mtype == "call_log" else "",
                "media_url": None if mtype == "call_log" else f"https://cdn.example.com/a.{mtype}",
                "media_type": mtype,
            },
        )
        assert res.status_code == 200
        assert isinstance(client.get("/api/messages/conversations", headers=h1).json(), list)

    # Service-level get_messages 404/403, mark_delivered, mark_read
    db = SessionLocal()
    try:
        with pytest.raises(HTTPException) as exc404:
            MessageService.get_messages(999999, u1, db)
        assert exc404.value.status_code == 404
        with pytest.raises(HTTPException) as exc403:
            MessageService.get_messages(conv_id, u3, db)
        assert exc403.value.status_code == 403
        MessageService.mark_delivered(conv_id, u2, db)
        MessageService.mark_read(conv_id, u2, db)
    finally:
        db.close()

    # Error guards on block, unblock, accept, decline
    assert client.post("/api/messages/conversations/999999/block", headers=h1).status_code == 404
    assert client.post(f"/api/messages/conversations/{conv_id}/block", headers=h3).status_code == 403
    assert client.post(f"/api/messages/conversations/{conv_id}/block", headers=h1).status_code == 200
    assert client.post("/api/messages/conversations/999999/unblock", headers=h1).status_code == 404
    assert client.post(f"/api/messages/conversations/{conv_id}/unblock", headers=h3).status_code == 403
    assert client.post(f"/api/messages/conversations/{conv_id}/unblock", headers=h2).status_code == 403
    assert client.post(f"/api/messages/conversations/{conv_id}/unblock", headers=h1).status_code == 200
    assert client.put("/api/messages/conversations/999999/accept", headers=h1).status_code == 404
    assert client.delete("/api/messages/conversations/999999", headers=h1).status_code == 404


def test_group_chat_http_calls_and_chat_websocket(client_and_seed):
    client, _, (u1, u2, u3) = client_and_seed
    t1 = create_access_token({"sub": u1})
    t2 = create_access_token({"sub": u2})
    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    # Group creation & role/member error guards
    assert client.post("/api/messages/groups", headers=h1, json={"name": "Small", "member_ids": [u2]}).status_code == 400
    gid = client.post("/api/messages/groups", headers=h1, json={"name": "Nhóm Test", "member_ids": [u2, u3]}).json()["id"]
    assert client.put(f"/api/messages/groups/{gid}", headers=h1, json={"name": "Nhóm Đã Đổi Tên"}).status_code == 200
    assert client.put(f"/api/messages/groups/{gid}", headers=h2, json={"name": "Member Rename"}).status_code == 200
    assert client.put(f"/api/messages/groups/{gid}/members/{u3}/role", headers=h2, json={"role": "deputy"}).status_code == 403
    assert client.post(f"/api/messages/groups/{gid}/members", headers=h2, json={"member_ids": [u1]}).status_code in (400, 403)
    assert client.put(f"/api/messages/groups/{gid}/members/{u3}/role", headers=h1, json={"role": "invalid"}).status_code == 400
    assert client.delete(f"/api/messages/groups/{gid}/members/{u3}", headers=h1).status_code == 200
    assert client.post(f"/api/messages/groups/{gid}/members", headers=h1, json={"member_ids": [u3]}).status_code == 200
    assert client.put(f"/api/messages/groups/{gid}/members/{u2}/role", headers=h1, json={"role": "deputy"}).status_code == 200
    assert client.put(f"/api/messages/groups/{gid}/members/{u2}/role", headers=h1, json={"role": "member"}).status_code == 200

    # Group call HTTP lifecycle: status -> start -> duplicate start (joins existing) -> join -> leave
    assert client.get(f"/api/messages/groups/{gid}/call-status", headers=h1).json()["is_active"] is False
    assert client.post(f"/api/messages/groups/{gid}/start-call", headers=h1, json={"call_type": "video"}).status_code == 200
    assert client.post(f"/api/messages/groups/{gid}/start-call", headers=h2, json={"call_type": "video"}).status_code == 200
    assert client.get(f"/api/messages/groups/{gid}/call-status", headers=h2).json()["is_active"] is True
    assert client.post(f"/api/messages/groups/{gid}/join-call", headers=h2).status_code == 200
    assert client.post(f"/api/messages/groups/{gid}/leave-call", headers=h2).status_code == 200
    assert client.post(f"/api/messages/groups/{gid}/leave-call", headers=h1).status_code == 200

    # Unauthorized WebSocket closes cleanly
    with client.websocket_connect(f"/api/messages/ws/{u1}", subprotocols=["nexussocial", "bearer.badtoken"]):
        pass

    # Authenticated WebSocket 1-1 & group call signaling
    with client.websocket_connect(f"/api/messages/ws/{u1}", subprotocols=["nexussocial", f"bearer.{t1}"]) as ws1:
        ws1.send_text("ping")
        assert ws1.receive_text() == "pong"

        ws1.send_text(json.dumps({"type": "CALL_REQUEST", "receiver_id": u3, "call_type": "audio"}))
        offline_resp = ws1.receive_json()
        assert offline_resp["type"] == "CALL_RESPONSE"
        assert offline_resp["accepted"] is False

        with client.websocket_connect(f"/api/messages/ws/{u2}", subprotocols=["nexussocial", f"bearer.{t2}"]) as ws2:
            assert ws1.receive_json()["type"] == "USER_STATUS"

            ws1.send_text(json.dumps({"type": "CALL_REQUEST", "receiver_id": u2, "call_type": "video"}))
            assert ws2.receive_json()["type"] == "CALL_REQUEST"

            ws2.send_text(json.dumps({"type": "CALL_RESPONSE", "receiver_id": u1, "accepted": True}))
            assert ws1.receive_json()["type"] == "CALL_RESPONSE"

            ws1.send_text(json.dumps({"type": "WEBRTC_SIGNAL", "receiver_id": u2, "signal": {"sdp": "v=0"}}))
            assert ws2.receive_json()["type"] == "WEBRTC_SIGNAL"

            ws1.send_text(json.dumps({"type": "CALL_ENDED", "receiver_id": u2}))
            assert ws2.receive_json()["type"] == "CALL_ENDED"

            ws1.send_text(json.dumps({"type": "GROUP_CALL_START", "conversation_id": gid, "call_type": "video"}))
            assert ws2.receive_json()["type"] in ("GROUP_CALL_INVITE", "GROUP_CALL_STATUS")
            ws2.send_text(json.dumps({"type": "GROUP_CALL_START", "conversation_id": gid, "call_type": "video"}))
            ws2.send_text(json.dumps({"type": "GROUP_CALL_WEBRTC_SIGNAL", "conversation_id": gid, "target_user_id": u1, "signal": {"sdp": "g"}}))
            ws2.send_text(json.dumps({"type": "GROUP_CALL_JOIN", "conversation_id": gid}))
            ws2.send_text(json.dumps({"type": "GROUP_CALL_LEAVE", "conversation_id": gid}))
            ws1.send_text(json.dumps({"type": "GROUP_CALL_LEAVE", "conversation_id": gid}))

    assert client.delete(f"/api/messages/groups/{gid}/members/{u2}", headers=h1).status_code == 200
