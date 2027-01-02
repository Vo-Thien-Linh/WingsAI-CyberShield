"""PostgreSQL 17 integration tests: cài đặt thông báo tin nhắn/cuộc gọi và dừng chuông ở các tab khác."""

import json

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.user import User
from app.routes import message as message_route
from app.utils.security import create_access_token
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db

U1, U2, U3 = (f"{n * 8}-{n * 4}-4{n * 3}-8{n * 3}-{n * 12}" for n in "123")


@pytest.fixture
def client(monkeypatch):
    reset_pg_test_db()
    sessions = get_pg_session_local()
    with sessions() as db:
        for uid in (U1, U2, U3):
            db.add(User(id=uid, username=f"u{uid[0]}", email=f"u{uid[0]}@example.com", full_name=f"User {uid[0]}",
                        password_hash="x", role="USER", status="active", is_verified=True))
        db.commit()

    def override_get_db():
        with sessions() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(message_route, "SessionLocal", sessions)
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def auth(user_id):
    return {"Authorization": f"Bearer {create_access_token({'sub': user_id})}"}


def connect(client, user_id):
    token = create_access_token({"sub": user_id})
    return client.websocket_connect(f"/api/messages/ws/{user_id}", subprotocols=["nexussocial", f"bearer.{token}"])


def next_event(ws):
    while True:
        event = ws.receive_json()
        if event["type"] not in ("USER_STATUS", "GROUP_CALL_STATUS"):
            return event


def assert_nothing_pending(ws):
    ws.send_text("ping")
    while (text := ws.receive_text()) != "pong":
        assert json.loads(text)["type"] in ("USER_STATUS", "GROUP_CALL_STATUS"), text


def test_message_and_call_toggles_default_on_and_are_saved_separately(client):
    settings = client.get("/api/settings", headers=auth(U1)).json()
    assert (settings["notify_messages"], settings["notify_calls"]) == (True, True)

    assert client.put("/api/settings/notifications", headers=auth(U1), json={"notify_calls": False}).status_code == 200
    settings = client.get("/api/settings", headers=auth(U1)).json()
    assert (settings["notify_messages"], settings["notify_calls"], settings["sound_enabled"]) == (True, False, True)


@pytest.mark.parametrize("accepted", [True, False])
def test_answering_in_one_tab_stops_the_ringing_in_the_others(client, accepted):
    with connect(client, U1) as caller, connect(client, U2) as tab_a, connect(client, U2) as tab_b:
        caller.send_text(json.dumps({"type": "CALL_REQUEST", "receiver_id": U2, "call_type": "audio"}))
        assert next_event(tab_a)["type"] == "CALL_REQUEST"
        assert next_event(tab_b)["type"] == "CALL_REQUEST"

        tab_a.send_text(json.dumps({"type": "CALL_RESPONSE", "receiver_id": U1, "accepted": accepted}))
        assert next_event(caller)["accepted"] is accepted
        assert next_event(tab_b) == {"type": "CALL_HANDLED_ELSEWHERE", "caller_id": U1}
        assert_nothing_pending(tab_a)


def test_joining_a_group_call_in_one_tab_stops_the_invite_in_the_others(client):
    group = client.post("/api/messages/groups", headers=auth(U1), json={"name": "Nhóm", "member_ids": [U2, U3]}).json()["id"]
    with connect(client, U1) as caller, connect(client, U2) as tab_a, connect(client, U2) as tab_b:
        caller.send_text(json.dumps({"type": "GROUP_CALL_START", "conversation_id": group, "call_type": "video"}))
        assert next_event(tab_a)["type"] == "GROUP_CALL_INVITE"
        assert next_event(tab_b)["type"] == "GROUP_CALL_INVITE"

        tab_a.send_text(json.dumps({"type": "GROUP_CALL_JOIN", "conversation_id": group}))
        assert next_event(tab_b) == {"type": "CALL_HANDLED_ELSEWHERE", "conversation_id": group}
        assert next_event(tab_a)["type"] == "GROUP_CALL_ROOM_STATE"
