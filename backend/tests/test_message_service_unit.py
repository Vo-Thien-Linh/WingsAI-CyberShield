"""Unit tests for MessageService, ConnectionManager, and /api/messages routes (`app/services/message_service.py`, `app/routes/message.py`)."""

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
from app.routes import message as message_route
from app.schemas.message import AddGroupMembersRequest, CreateGroupRequest, UpdateGroupRequest
from app.services.message_service import MessageService
from app.utils.security import create_access_token
from tests.unit_mock_helpers import mock_query, mock_seq_db, mock_user


def test_message_service_direct_group_and_error_branches_unit():
    now = datetime.utcnow()
    u1, u2, u3 = mock_user("u1", "Alice"), mock_user("u2", "Bob"), mock_user("u3", "Charlie")
    conv = types.SimpleNamespace(id=10, type="direct", name=None, avatar_url=None, user1_id="u1", user2_id="u2", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now)
    grp_conv = types.SimpleNamespace(id=20, type="group", name="G", avatar_url=None, user1_id="u1", user2_id="u1", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now)
    msg = types.SimpleNamespace(id=1, conversation_id=10, sender_id="u1", receiver_id="u2", content="hi", media_url=None, media_type="text", status="sent", is_read=False, is_recalled=False, created_at=now)
    m1 = types.SimpleNamespace(conversation_id=10, user_id="u1", role="admin")
    m2 = types.SimpleNamespace(conversation_id=10, user_id="u2", role="member")
    m3 = types.SimpleNamespace(conversation_id=10, user_id="u3", role="member")
    m_member = types.SimpleNamespace(conversation_id=20, user_id="u2", role="member")

    # Direct conversation listing, messages, read, recall, block/unblock, accept/decline
    db_c = mock_seq_db(mock_query(all_val=[]), mock_query(all_val=[conv]), mock_query(first_val=u2), mock_query(first_val=None), mock_query(first_val=msg), mock_query(count_val=1))
    assert isinstance(MessageService.get_conversations("u1", "accepted", db_c), list)
    assert isinstance(MessageService.get_messages(10, "u1", mock_seq_db(mock_query(first_val=conv), mock_query(all_val=[msg]), mock_query(first_val=u1))), list)
    MessageService.mark_read(10, "u2", mock_seq_db(mock_query(first_val=conv), mock_query(all_val=[])))
    assert MessageService.recall_message(1, "u1", mock_seq_db(mock_query(first_val=msg), mock_query(first_val=u1))).is_recalled is True

    MessageService.block_conversation(10, "u1", mock_seq_db(mock_query(first_val=conv)))
    conv.status = "blocked"
    conv.blocked_by = "u1"
    MessageService.unblock_conversation(10, "u1", mock_seq_db(mock_query(first_val=conv)))
    conv.status = "pending"
    conv.initiated_by = "u2"
    MessageService.accept_conversation(10, "u1", mock_seq_db(mock_query(first_val=conv)))
    MessageService.decline_conversation(10, "u1", mock_seq_db(mock_query(first_val=conv)))

    # send_message (direct text, direct media, group) & get_or_create_conversation
    with pytest.raises(HTTPException):
        MessageService.send_message("u1", "u2", "", mock_seq_db())
    conv.status = "accepted"
    assert MessageService.send_message("u1", "u2", "Hello", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=conv), mock_query(first_val=u1))).content == "Hello"
    assert MessageService.send_message("u1", None, "Hi group", mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m1), mock_query(first_val=u1)), conversation_id=20).content == "Hi group"
    assert MessageService.send_message("u1", "u2", "", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=conv), mock_query(first_val=u1)), media_url="https://img/a.png", media_type="image").media_type == "image"
    assert MessageService.get_conversation_recipient_ids(20, "u1", mock_seq_db(mock_query(first_val=grp_conv), mock_query(all_val=[("u1",), ("u2",)]))) == ["u2"]

    pending_conv = types.SimpleNamespace(id=11, type="direct", user1_id="u1", user2_id="u2", status="pending", initiated_by="u2", blocked_by=None, last_message_at=now)
    assert MessageService.get_or_create_conversation("u1", "u2", mock_seq_db(mock_query(first_val=pending_conv), mock_query(first_val=types.SimpleNamespace(id=1)))).status == "accepted"
    assert MessageService.get_or_create_conversation("u1", "u3", mock_seq_db(mock_query(first_val=None), mock_query(first_val=None))).status == "pending"

    # Group CRUD (create, add members, update, update role, remove)
    def _refresh_conv(obj):
        if not isinstance(getattr(obj, "id", None), int):
            obj.id = 20
        if not isinstance(getattr(obj, "created_at", None), datetime):
            obj.created_at = now
        if hasattr(obj, "last_message_at") and not isinstance(getattr(obj, "last_message_at", None), datetime):
            obj.last_message_at = now

    db_cg = MagicMock()
    db_cg.query.side_effect = [mock_query(all_val=[u2, u3]), mock_query(first_val=u1), mock_query(all_val=[m1, m2, m3]), mock_query(all_val=[u1, u2, u3]), mock_query(first_val=msg), mock_query(count_val=0)]
    db_cg.refresh.side_effect = _refresh_conv
    assert MessageService.create_group("u1", CreateGroupRequest(name="Unit Group", member_ids=["u2", "u3"]), db_cg).name == "Unit Group"

    db_ag = mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m1), mock_query(first_val=u1), mock_query(all_val=[("u1",), ("u2",)]), mock_query(all_val=[u3]), mock_query(all_val=[(m1, u1), (m2, u2), (m3, u3)]))
    db_ag.commit.side_effect = lambda: setattr(grp_conv, "last_message_at", now)
    db_ag.refresh.side_effect = _refresh_conv
    assert "conversation" in MessageService.add_group_members(20, "u1", AddGroupMembersRequest(member_ids=["u3"]), db_ag)

    db_ug = mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m1), mock_query(first_val=u1), mock_query(all_val=[(m1, u1), (m2, u2), (m3, u3)]))
    db_ug.commit.side_effect = lambda: setattr(grp_conv, "last_message_at", now)
    db_ug.refresh.side_effect = _refresh_conv
    assert MessageService.update_group(20, "u1", UpdateGroupRequest(name="New G"), db_ug)["conversation"].name == "New G"

    db_umr = mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m1), mock_query(first_val=m2), mock_query(first_val=u1), mock_query(first_val=u2), mock_query(all_val=[(m1, u1), (m2, u2), (m3, u3)]))
    db_umr.commit.side_effect = lambda: setattr(grp_conv, "last_message_at", now)
    db_umr.refresh.side_effect = _refresh_conv
    assert "conversation" in MessageService.update_member_role(20, "u1", "u2", "deputy", db_umr)

    db_rm = mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m1), mock_query(first_val=m3), mock_query(first_val=u1), mock_query(first_val=u3), mock_query(all_val=[(m1, u1), (m2, u2)]))
    db_rm.commit.side_effect = lambda: setattr(grp_conv, "last_message_at", now)
    db_rm.refresh.side_effect = _refresh_conv
    assert MessageService.remove_group_member(20, "u1", "u3", db_rm)["removed_user_id"] == "u3"

    # get_conversations: group, direct with online callbacks, pending tab, auto-create friendship conv
    grp_msg = types.SimpleNamespace(id=2, conversation_id=20, sender_id="u1", receiver_id=None, content="hi grp", media_url=None, media_type="text", status="sent", is_read=False, is_recalled=False, created_at=now)
    db_gc = mock_seq_db(mock_query(all_val=[]), mock_query(all_val=[]), mock_query(all_val=[(20,)]), mock_query(all_val=[grp_conv]), mock_query(), mock_query(all_val=[grp_msg]), mock_query(all_val=[(20, 0)]), mock_query(all_val=[(types.SimpleNamespace(conversation_id=20, user_id="u1", role="admin"), u1), (m_member, u2)]))
    assert len(MessageService.get_conversations("u1", "accepted", db_gc)) == 1

    d_conv = types.SimpleNamespace(id=10, type="direct", name=None, avatar_url=None, user1_id="u1", user2_id="u2", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now)
    d_msg = types.SimpleNamespace(id=3, conversation_id=10, sender_id="u1", receiver_id="u2", content="hey", media_url=None, media_type="text", status="sent", is_read=False, is_recalled=False, created_at=now)
    db_dc = mock_seq_db(mock_query(all_val=[]), mock_query(all_val=[d_conv]), mock_query(all_val=[]), mock_query(all_val=[d_conv]), mock_query(), mock_query(all_val=[d_msg]), mock_query(all_val=[(10, 1)]), mock_query(all_val=[u2]), mock_query(all_val=[types.SimpleNamespace(requester_id="u1", addressee_id="u2", status="accepted")]))
    assert len(MessageService.get_conversations("u1", "accepted", db_dc, is_online_func=lambda _: True, get_last_seen_func=lambda _: None)) == 1

    p_conv = types.SimpleNamespace(id=12, type="direct", name=None, avatar_url=None, user1_id="u1", user2_id="u3", status="pending", initiated_by="u3", blocked_by=None, last_message_at=now)
    p_msg = types.SimpleNamespace(id=4, conversation_id=12, sender_id="u3", receiver_id="u1", content="hi", media_url=None, media_type="text", status="sent", is_read=False, is_recalled=False, created_at=now)
    db_pc = mock_seq_db(mock_query(all_val=[]), mock_query(all_val=[p_conv]), mock_query(all_val=[]), mock_query(all_val=[p_conv]), mock_query(), mock_query(all_val=[p_msg]), mock_query(all_val=[]), mock_query(all_val=[u3]), mock_query(all_val=[]))
    assert len(MessageService.get_conversations("u1", "pending", db_pc)) == 1

    db_auto = mock_seq_db(mock_query(all_val=[types.SimpleNamespace(requester_id="u1", addressee_id="u4", updated_at=now, created_at=now)]), mock_query(all_val=[]), mock_query(all_val=[]), mock_query(all_val=[]))
    assert MessageService.get_conversations("u1", "accepted", db_auto) == []

    # Error branches
    blocked_conv = types.SimpleNamespace(id=10, type="direct", name=None, avatar_url=None, user1_id="u1", user2_id="u2", status="blocked", initiated_by="u1", blocked_by="u1", last_message_at=now)
    for fn in [
        lambda: MessageService.create_group("u1", CreateGroupRequest(name=" ", member_ids=["u2", "u3"]), mock_seq_db()),
        lambda: MessageService.create_group("u1", CreateGroupRequest(name="G", member_ids=["u2"]), mock_seq_db()),
        lambda: MessageService.send_message("u1", "u1", "hi", mock_seq_db()),
        lambda: MessageService.send_message("u1", "missing", "hi", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.send_message("u1", "u2", "hi", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=blocked_conv))),
        lambda: MessageService.send_message("u1", None, "hi", mock_seq_db(mock_query(first_val=None)), conversation_id=99),
        lambda: MessageService.send_message("u1", None, "hi", mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=None)), conversation_id=20),
        lambda: MessageService.get_messages(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.get_messages(10, "u3", mock_seq_db(mock_query(first_val=blocked_conv))),
        lambda: MessageService.recall_message(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.recall_message(1, "u2", mock_seq_db(mock_query(first_val=msg))),
        lambda: MessageService.block_conversation(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.unblock_conversation(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.accept_conversation(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.decline_conversation(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: MessageService.update_group(20, "u3", UpdateGroupRequest(name="X"), mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=None))),
        lambda: MessageService.add_group_members(20, "u2", AddGroupMembersRequest(member_ids=["u3"]), mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m_member))),
        lambda: MessageService.update_member_role(20, "u2", "u3", "deputy", mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m_member))),
        lambda: MessageService.remove_group_member(20, "u2", "u3", mock_seq_db(mock_query(first_val=grp_conv), mock_query(first_val=m_member))),
    ]:
        with pytest.raises(HTTPException):
            fn()


def test_message_routes_connection_manager_and_websocket_unit(monkeypatch):
    # ConnectionManager async behavior
    async def _check_cm():
        cm = message_route.ConnectionManager()
        ws = MagicMock()
        ws.accept = AsyncMock()
        ws.send_json = AsyncMock()
        await cm.connect("u1", ws)
        assert cm.is_user_online("u1") is True
        assert await cm.send_to_user("u1", {"type": "PING"}) is True
        await cm.broadcast({"type": "ALL"})
        cm.disconnect("u1", ws)
        assert cm.is_user_online("u1") is False

    asyncio.run(_check_cm())

    fake_db = MagicMock()
    now = datetime.utcnow()
    u1 = types.SimpleNamespace(id="u1", username="u1", full_name="U1", avatar_url=None, bio=None, updated_at=now, last_seen=now, user1_id="u1", user2_id="u2", status="accepted", blocked_by=None, initiated_by="u1")
    fake_db.query.return_value = mock_query(first_val=u1, all_val=[])

    app.dependency_overrides[get_db] = lambda: fake_db
    tok = create_access_token({"sub": "u1"})
    hdr = {"Authorization": f"Bearer {tok}"}
    fake_msg = {"id": 1, "conversation_id": 10, "sender_id": "u1", "receiver_id": "u2", "content": "hi", "media_url": None, "media_type": "text", "status": "sent", "is_read": False, "is_recalled": False, "created_at": now}
    fake_grp_dict = {"id": 10, "type": "group", "name": "G", "status": "accepted", "member_count": 3, "members": []}
    fake_grp = types.SimpleNamespace(**fake_grp_dict, dict=lambda: fake_grp_dict)

    try:
        monkeypatch.setattr(MessageService, "get_conversations", lambda *a, **kw: [])
        monkeypatch.setattr(MessageService, "get_messages", lambda *a, **kw: [fake_msg])
        monkeypatch.setattr(MessageService, "send_message", lambda *a, **kw: types.SimpleNamespace(**fake_msg))
        monkeypatch.setattr(MessageService, "recall_message", lambda *a, **kw: types.SimpleNamespace(**{**fake_msg, "is_recalled": True, "status": "recalled"}))
        monkeypatch.setattr(MessageService, "get_conversation_recipient_ids", lambda *a, **kw: ["u2"])
        monkeypatch.setattr(MessageService, "block_conversation", lambda *a, **kw: True)
        monkeypatch.setattr(MessageService, "unblock_conversation", lambda *a, **kw: True)
        monkeypatch.setattr(MessageService, "mark_read", lambda *a, **kw: True)
        monkeypatch.setattr(MessageService, "accept_conversation", lambda *a, **kw: True)
        monkeypatch.setattr(MessageService, "decline_conversation", lambda *a, **kw: True)
        monkeypatch.setattr(MessageService, "create_group", lambda *a, **kw: fake_grp)
        monkeypatch.setattr(MessageService, "update_group", lambda *a, **kw: {"conversation": fake_grp, "system_messages": []})
        monkeypatch.setattr(MessageService, "add_group_members", lambda *a, **kw: {"conversation": fake_grp, "added_ids": ["u4"], "system_messages": []})
        monkeypatch.setattr(MessageService, "update_member_role", lambda *a, **kw: {"conversation": fake_grp, "target_user_id": "u2", "role": "deputy", "system_messages": []})
        monkeypatch.setattr(MessageService, "remove_group_member", lambda *a, **kw: {"conversation": fake_grp, "removed_user_id": "u3", "system_messages": []})
        monkeypatch.setattr(message_route, "SessionLocal", lambda: fake_db)

        with TestClient(app) as client:
            assert client.get("/api/messages/conversations", headers=hdr).status_code == 200
            assert client.get("/api/messages/users/online-status?user_ids=11111111-1111-4111-8111-111111111111", headers=hdr).status_code == 200
            assert client.post("/api/messages/conversations/with/u2", headers=hdr).status_code == 200
            assert client.get("/api/messages/conversations/10", headers=hdr).status_code == 200
            assert client.post("/api/messages/send", headers=hdr, json={"receiver_id": "u2", "content": "hi"}).status_code == 200
            assert client.post("/api/messages/messages/1/recall", headers=hdr).status_code == 200
            assert client.post("/api/messages/conversations/10/block", headers=hdr).status_code == 200
            assert client.post("/api/messages/conversations/10/unblock", headers=hdr).status_code == 200
            assert client.put("/api/messages/conversations/10/read", headers=hdr).status_code == 200
            assert client.put("/api/messages/conversations/10/accept", headers=hdr).status_code == 200
            assert client.delete("/api/messages/conversations/10", headers=hdr).status_code == 200
            assert client.post("/api/messages/groups", headers=hdr, json={"name": "G", "member_ids": ["u2", "u3"]}).status_code == 200
            assert client.put("/api/messages/groups/10", headers=hdr, json={"name": "G2"}).status_code == 200
            assert client.post("/api/messages/groups/10/members", headers=hdr, json={"member_ids": ["u4"]}).status_code == 200
            assert client.put("/api/messages/groups/10/members/u2/role", headers=hdr, json={"role": "deputy"}).status_code == 200
            assert client.delete("/api/messages/groups/10/members/u3", headers=hdr).status_code == 200
            assert client.get("/api/messages/groups/10/call-status", headers=hdr).status_code == 200
            assert client.post("/api/messages/groups/10/start-call", headers=hdr, json={"call_type": "video"}).status_code == 200
            assert client.post("/api/messages/groups/10/start-call", headers=hdr, json={"call_type": "video"}).status_code == 200
            assert client.post("/api/messages/groups/10/join-call", headers=hdr).status_code == 200
            assert client.post("/api/messages/groups/10/leave-call", headers=hdr).status_code == 200

            with client.websocket_connect("/api/messages/ws/u1", subprotocols=["nexussocial", f"bearer.{tok}"]) as ws:
                ws.send_text("ping")
                assert ws.receive_text() == "pong"
                ws.send_text(json.dumps({"type": "CALL_REQUEST", "receiver_id": "u2", "call_type": "audio"}))
                assert ws.receive_json()["type"] == "CALL_RESPONSE"
                ws.send_text(json.dumps({"type": "GROUP_CALL_START", "conversation_id": 10, "call_type": "video"}))
                ws.send_text(json.dumps({"type": "GROUP_CALL_START", "conversation_id": 10, "call_type": "video"}))
                ws.send_text(json.dumps({"type": "GROUP_CALL_JOIN", "conversation_id": 10}))
                ws.send_text(json.dumps({"type": "GROUP_CALL_WEBRTC_SIGNAL", "conversation_id": 10, "target_user_id": "u2", "signal": {"sdp": "x"}}))
                ws.send_text(json.dumps({"type": "GROUP_CALL_LEAVE", "conversation_id": 10}))
                ws.send_text(json.dumps({"type": "CALL_END", "receiver_id": "u2"}))
                ws.send_text(json.dumps({"type": "WEBRTC_SIGNAL", "receiver_id": "u2", "signal": {}}))

            with pytest.raises(Exception):
                with client.websocket_connect("/api/messages/ws/u1") as bad_ws:
                    bad_ws.receive_text()
    finally:
        app.dependency_overrides.clear()
        message_route.active_group_calls.clear()
