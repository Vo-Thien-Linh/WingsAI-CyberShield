"""Targeted offline Python unit tests ensuring all 8 remaining backend Python modules exceed 90% coverage."""

from __future__ import annotations

import asyncio
import builtins
import importlib
import json
import os
import types
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException, WebSocketDisconnect
from sqlalchemy import literal
from sqlalchemy.exc import IntegrityError

from tests.unit_mock_helpers import mock_query, mock_seq_db, mock_user


@pytest.mark.unit
def test_config_jwt_validation_guards_unit(monkeypatch):
    import app.config as cfg_mod

    orig_secret = os.environ.get("JWT_SECRET_KEY")
    try:
        monkeypatch.setenv("JWT_SECRET_KEY", "short_key")
        with pytest.raises(RuntimeError, match="at least 32 characters"):
            importlib.reload(cfg_mod)

        monkeypatch.setenv("JWT_SECRET_KEY", "nexussocial-super-secret-jwt-key-2026-very-secure")
        with pytest.raises(RuntimeError, match="built-in JWT secret"):
            importlib.reload(cfg_mod)
    finally:
        if orig_secret is not None:
            monkeypatch.setenv("JWT_SECRET_KEY", orig_secret)
        else:
            monkeypatch.setenv("JWT_SECRET_KEY", "ci-ephemeral-jwt-secret-key-for-automated-testing-only-32chars")
        importlib.reload(cfg_mod)


@pytest.mark.unit
def test_ai_services_import_and_load_fallbacks_unit(monkeypatch):
    import app.services.ai_services as ai_mod

    status_info = ai_mod.get_text_model_status()
    assert status_info["name"] == "phobert"

    try:
        # 1. MODEL_DIR missing -> fallback branch (L34-36)
        monkeypatch.setattr(os.path, "exists", lambda _p: False)
        importlib.reload(ai_mod)
        assert ai_mod.model is None
        assert ai_mod.get_text_model_status()["loaded"] is False

        # 2. AutoTokenizer.from_pretrained raises -> exception branch (L28-32)
        monkeypatch.setattr(os.path, "exists", lambda _p: True)
        if ai_mod.AutoTokenizer is not None:
            monkeypatch.setattr(
                ai_mod.AutoTokenizer,
                "from_pretrained",
                staticmethod(lambda *_a, **_kw: (_ for _ in ()).throw(RuntimeError("corrupt weights"))),
            )
            importlib.reload(ai_mod)
            assert ai_mod.model is None

        # 3. Missing torch/transformers -> ImportError branch (L8-14)
        real_import = builtins.__import__

        def fake_import(name, *args, **kwargs):
            if name == "torch" or name.startswith("torch.") or name == "transformers":
                raise ImportError("no torch")
            return real_import(name, *args, **kwargs)

        monkeypatch.setattr(builtins, "__import__", fake_import)
        importlib.reload(ai_mod)
        assert ai_mod.HAS_TORCH_TRANSFORMERS is False
        assert ai_mod.predict_vi_content("xin chao")["label"] == "Normal"
    finally:
        monkeypatch.undo()
        importlib.reload(ai_mod)


@pytest.mark.unit
def test_search_routes_missing_branches_unit(monkeypatch):
    from app.routes import search as search_route

    # Invalid bearer token -> L22
    assert search_route.get_optional_user_id("Bearer invalid.token.here") is None

    # Whitespace-only query -> L35
    empty_res = search_route.search_all(q="   ", type="all", limit=10, current_user_id=None, db=MagicMock())
    assert empty_res == {"users": [], "posts": [], "query": ""}

    # Users + posts with FriendService._get_friend_ids raising (L59-60) and post author mapping (L99-115)
    u1 = mock_user("u1", "An Nguyen")
    p1 = types.SimpleNamespace(
        id=10,
        content="Hello wings",
        image_url="/p.jpg",
        created_at=datetime.now(timezone.utc),
        likes_count=2,
        comments_count=1,
        author_id="u1",
        author=u1,
    )
    monkeypatch.setattr(
        search_route.FriendService,
        "_get_friend_ids",
        staticmethod(lambda *_a, **_kw: (_ for _ in ()).throw(RuntimeError("friend err"))),
    )
    exists_q = mock_query()
    exists_q.exists.return_value = literal(True)
    db = mock_seq_db(
        mock_query(all_val=[u1]),  # users query
        exists_q,                  # accepted_friend subquery (exists)
        mock_query(all_val=[p1]),  # posts query
    )
    res = search_route.search_all(q="an", type="all", limit=10, current_user_id="u2", db=db)
    assert len(res["users"]) == 1
    assert len(res["posts"]) == 1
    assert res["posts"][0]["author"]["name"] == "An Nguyen"


@pytest.mark.unit
def test_livestream_routes_and_websocket_missing_branches_unit(monkeypatch):
    from app.routes import livestream as ls_route

    # 1. get_current_user guards (L97, L104, L111)
    with pytest.raises(HTTPException) as exc1:
        ls_route.get_current_user(authorization=None, db=MagicMock())
    assert exc1.value.status_code == 401

    with pytest.raises(HTTPException) as exc2:
        ls_route.get_current_user(authorization="Bearer invalid.jwt", db=MagicMock())
    assert exc2.value.status_code == 401

    monkeypatch.setattr(ls_route, "decode_access_token", lambda _t: {"sub": "missing-u"})
    with pytest.raises(HTTPException) as exc3:
        ls_route.get_current_user(authorization="Bearer valid.jwt", db=mock_seq_db(mock_query(first_val=None)))
    assert exc3.value.status_code == 404

    # 2. LiveRoomManager dead sockets, exclude_user_id, leave_room with remaining viewer (L57-58, 71, 75-76, 79, 86-87)
    mgr = ls_route.LiveRoomManager()
    good_ws = MagicMock()
    good_ws.accept = AsyncMock()
    good_ws.send_json = AsyncMock()

    dead_ws = MagicMock()
    dead_ws.accept = AsyncMock()
    dead_ws.send_json = AsyncMock(side_effect=RuntimeError("closed"))

    async def _run_mgr():
        await mgr.join_room(1, "u1", good_ws)
        await mgr.join_room(1, "u2", dead_ws)
        await mgr.broadcast(1, {"type": "PING"}, exclude_user_id="u1")  # hits L71, L75-76, L79
        await mgr.join_room(1, "u2", dead_ws)
        await mgr.send_to_user(1, "u2", {"type": "DIRECT"})            # hits L86-87
        await mgr.join_room(1, "u3", good_ws)
        await mgr.leave_room(1, "u3", good_ws)                         # hits L57-58 (u1 remains)

    asyncio.run(_run_mgr())

    # 3. livestream_websocket: invalid JSON (L334-335), STREAM_OFFER with & without target (L341-346),
    #    unexpected error (L394-395), and streamer disconnect broadcast (L404)
    ws = MagicMock()
    ws.accept = AsyncMock()
    ws.send_json = AsyncMock()
    ws.send_text = AsyncMock()
    messages = iter([
        "not-valid-json",
        json.dumps({"type": "STREAM_OFFER", "target_user_id": "viewer-1", "sdp": "x"}),
        json.dumps({"type": "STREAM_OFFER", "sdp": "y"}),
        RuntimeError("socket crash"),
    ])

    async def _recv():
        nxt = next(messages)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt

    ws.receive_text = AsyncMock(side_effect=_recv)

    fake_session = types.SimpleNamespace(id=77, streamer_id="host-1", status="LIVE")
    fake_db = mock_seq_db(mock_query(first_val=fake_session))
    fake_db.close = MagicMock()
    monkeypatch.setattr(ls_route, "SessionLocal", lambda: fake_db)

    async def _run_ws():
        await ls_route.livestream_websocket(ws, 77, "host-1")

    asyncio.run(_run_ws())
    fake_db.close.assert_called_once()


@pytest.mark.unit
def test_auth_service_register_duplicates_and_integrity_errors_unit():
    from app.schemas.auth import RegisterRequest
    from app.services.auth_service import AuthService

    req = RegisterRequest(
        full_name="Nguyen Van A",
        email="a@wings.dev",
        phone="0912345678",
        password="Password123",
        confirm_password="Password123",
    )

    # Duplicate email -> L123
    db_email = mock_seq_db(mock_query(first_val=None), mock_query(first_val=mock_user()))
    with pytest.raises(HTTPException) as exc:
        AuthService.register(req, db_email)
    assert exc.value.status_code == 400

    # Duplicate phone -> L137
    db_phone = mock_seq_db(mock_query(first_val=None), mock_query(first_val=None), mock_query(first_val=mock_user()))
    with pytest.raises(HTTPException) as exc:
        AuthService.register(req, db_phone)
    assert exc.value.status_code == 400

    # IntegrityError variants (email, phone, username, generic) -> L166-175
    for orig_msg in ["duplicate key email", "unique phone", "unique username", "other constraint"]:
        db_int = mock_seq_db(mock_query(first_val=None), mock_query(first_val=None), mock_query(first_val=None))
        db_int.commit.side_effect = IntegrityError("INSERT", {}, Exception(orig_msg))
        with pytest.raises(HTTPException) as exc:
            AuthService.register(req, db_int)
        assert exc.value.status_code == 400
        db_int.rollback.assert_called_once()


@pytest.mark.unit
def test_friend_service_send_request_edge_branches_unit(monkeypatch):
    from app.services.friend_service import FriendService

    target = mock_user("u2", "User Two")
    monkeypatch.setattr(FriendService, "_ensure_follow", staticmethod(lambda *_a, **_kw: None))

    # 1. Opposite pending request exists + existing Conversation upgraded to accepted (L223-224)
    opp_pending = types.SimpleNamespace(id=5, requester_id="u2", addressee_id="u1", status="pending")
    conv = types.SimpleNamespace(id=9, status="pending", last_message_at=None)
    db1 = mock_seq_db(
        mock_query(first_val=target),       # target user exists
        mock_query(first_val=opp_pending),  # existing friendship
        mock_query(first_val=conv),         # existing conversation
    )
    res1 = FriendService.send_request("u1", "u2", db1)
    assert res1.data["status"] == "accepted"
    assert conv.status == "accepted"

    # 2. Target requires friends_of_friends and no mutual friends -> L236-239
    monkeypatch.setattr(FriendService, "_get_friend_ids", staticmethod(lambda uid, _db: {"f1"} if uid == "u1" else {"f2"}))
    fof_settings = types.SimpleNamespace(who_can_send_friend_requests="friends_of_friends")
    db2 = mock_seq_db(
        mock_query(first_val=target),
        mock_query(first_val=None),
        mock_query(first_val=fof_settings),
    )
    with pytest.raises(HTTPException) as exc:
        FriendService.send_request("u1", "u2", db2)
    assert exc.value.status_code == 400

    # 3. Previously declined friendship re-sent -> L245-250
    declined = types.SimpleNamespace(id=6, requester_id="u2", addressee_id="u1", status="declined")
    db3 = mock_seq_db(
        mock_query(first_val=target),
        mock_query(first_val=declined),
        mock_query(first_val=None),
    )
    res3 = FriendService.send_request("u1", "u2", db3)
    assert res3.data["status"] == "pending"
    assert declined.requester_id == "u1"


@pytest.mark.unit
def test_message_routes_missing_branches_unit(monkeypatch):
    from app.routes import message as msg_route

    # 1. ConnectionManager.send_to_user dead socket cleanup (L81-82, 84-85, 87) & handle_group_call_leave missing room (L104)
    cm = msg_route.ConnectionManager()
    dead_ws = MagicMock()
    dead_ws.send_json = AsyncMock(side_effect=RuntimeError("broken pipe"))
    cm.active_connections["u-dead"] = {dead_ws}

    async def _run_cm():
        delivered = await cm.send_to_user("u-dead", {"type": "TEST"})
        assert delivered is False
        assert "u-dead" not in cm.active_connections
        await msg_route.handle_group_call_leave(9999, "u-dead")  # L104

    asyncio.run(_run_cm())

    # 2. get_current_user_id guards (L486, L494)
    with pytest.raises(HTTPException) as exc1:
        msg_route.get_current_user_id(authorization=None, db=MagicMock())
    assert exc1.value.status_code == 401
    with pytest.raises(HTTPException) as exc2:
        msg_route.get_current_user_id(authorization="Bearer invalid.token", db=MagicMock())
    assert exc2.value.status_code == 401

    # 3. get_users_status offline fallback to last_sent & updated_at + UUID validation
    uid1 = "00000000-0000-4000-8000-000000000001"
    uid2 = "00000000-0000-4000-8000-000000000002"
    with pytest.raises(HTTPException) as exc_empty_ids:
        msg_route.get_users_online_status(user_ids=" , ", current_user_id=uid1, db=MagicMock())
    assert exc_empty_ids.value.status_code == 400
    with pytest.raises(HTTPException) as exc_bad_uuid:
        msg_route.get_users_online_status(user_ids="not-a-uuid", current_user_id=uid1, db=MagicMock())
    assert exc_bad_uuid.value.status_code == 400

    now = datetime.now(timezone.utc)
    u_no_ls1 = mock_user(uid1, "Off1")
    u_no_ls1.last_seen = None
    u_no_ls2 = mock_user(uid2, "Off2")
    u_no_ls2.last_seen = None
    u_no_ls2.updated_at = now
    db_status = mock_seq_db(
        mock_query(first_val=u_no_ls1),
        mock_query(first_val=(now,)),  # last_sent_msg
        mock_query(first_val=u_no_ls2),
        mock_query(first_val=None),    # no last_sent_msg -> falls back to updated_at
    )
    st = msg_route.get_users_online_status(user_ids=f"{uid1},{uid2}", current_user_id=uid1, db=db_status)
    assert st[uid1]["last_seen"] is not None
    assert st[uid2]["last_seen"] is not None

    # 4. get_or_create_conversation: self 400 (L573), partner 404 (L580), friend upgrades pending conv + last_seen fallback (L604-605, 612-616)
    with pytest.raises(HTTPException) as exc_self:
        msg_route.get_or_create_conversation("u1", current_user_id="u1", db=MagicMock())
    assert exc_self.value.status_code == 400

    with pytest.raises(HTTPException) as exc_nf:
        msg_route.get_or_create_conversation("u2", current_user_id="u1", db=mock_seq_db(mock_query(first_val=None)))
    assert exc_nf.value.status_code == 404

    partner = mock_user("u2", "Partner")
    partner.last_seen = None
    partner.updated_at = now
    pending_conv = types.SimpleNamespace(id=50, status="pending", initiated_by="u1", blocked_by=None)
    db_conv = mock_seq_db(
        mock_query(first_val=partner),
        mock_query(first_val=types.SimpleNamespace(id=1)),  # is_friend
        mock_query(first_val=pending_conv),
        mock_query(first_val=None),  # has_msg
        mock_query(first_val=None),  # last_sent -> falls back to updated_at (L615-616)
    )
    res_conv = msg_route.get_or_create_conversation("u2", current_user_id="u1", db=db_conv)
    assert pending_conv.status == "accepted"
    assert res_conv["conversation_id"] == 50

    # 5. websocket_endpoint: GROUP_CALL_SIGNAL (L442-445) & unexpected exception disconnect (L464-478)
    ws = MagicMock()
    ws.accept = AsyncMock()
    ws.close = AsyncMock()
    ws.send_json = AsyncMock()
    ws.send_text = AsyncMock()
    ws.query_params = {"token": "valid.jwt"}
    ws.headers = {}
    monkeypatch.setattr(msg_route, "decode_access_token", lambda _t: {"sub": "u1"})
    ws_events = iter([
        json.dumps({"type": "GROUP_CALL_SIGNAL", "to_user_id": "u2", "sdp": "offer"}),
        RuntimeError("unexpected disconnect"),
    ])

    async def _ws_recv():
        ev = next(ws_events)
        if isinstance(ev, Exception):
            raise ev
        return ev

    ws.receive_text = AsyncMock(side_effect=_ws_recv)
    monkeypatch.setattr(msg_route, "update_user_db_last_seen", lambda *_a, **_kw: None)
    msg_route.active_group_calls[88] = {
        "call_type": "video",
        "initiator_id": "u1",
        "started_at": now,
        "participants": {"u1": {"user_id": "u1"}},
    }
    try:
        asyncio.run(msg_route.websocket_endpoint(ws, "u1"))
    finally:
        msg_route.active_group_calls.pop(88, None)


@pytest.mark.unit
def test_message_service_missing_branches_unit():
    from app.schemas.message import UpdateGroupRequest
    from app.services.message_service import MessageService

    now = datetime.now(timezone.utc)

    # 1. update_group: non-group 404 (L194), missing updater 404 (L211), blank name 400 (L221), avatar update (L241-254)
    with pytest.raises(HTTPException) as exc:
        MessageService.update_group(1, "u1", UpdateGroupRequest(name="G"), mock_seq_db(mock_query(first_val=None)))
    assert exc.value.status_code == 404

    grp = types.SimpleNamespace(id=1, type="group", name="Old", avatar_url="/old.jpg", status="accepted", initiated_by="u1", last_message_at=now, updated_at=now)
    with pytest.raises(HTTPException) as exc:
        MessageService.update_group(
            1, "u1", UpdateGroupRequest(name="G"),
            mock_seq_db(mock_query(first_val=grp), mock_query(first_val=types.SimpleNamespace(id=1)), mock_query(first_val=None)),
        )
    assert exc.value.status_code == 404

    updater = mock_user("u1", "Updater")
    with pytest.raises(HTTPException) as exc:
        MessageService.update_group(
            1, "u1", UpdateGroupRequest(name="   "),
            mock_seq_db(mock_query(first_val=grp), mock_query(first_val=types.SimpleNamespace(id=1)), mock_query(first_val=updater)),
        )
    assert exc.value.status_code == 400

    db_av = mock_seq_db(
        mock_query(first_val=grp),
        mock_query(first_val=types.SimpleNamespace(id=1)),
        mock_query(first_val=updater),
        mock_query(all_val=[]),  # members count / list if queried
    )
    def _refresh_grp(obj):
        obj.last_message_at = now
        obj.updated_at = now
        if getattr(obj, "id", None) is None:
            obj.id = 1
        if not isinstance(getattr(obj, "created_at", None), datetime):
            obj.created_at = now
    db_av.refresh.side_effect = _refresh_grp
    upd_res = MessageService.update_group(1, "u1", UpdateGroupRequest(avatar_url="/new.jpg"), db_av)
    assert grp.avatar_url == "/new.jpg"
    assert upd_res is not None

    # 2. block_conversation & unblock_conversation 403 guards (L1286, L1302, L1305)
    c_direct = types.SimpleNamespace(id=2, user1_id="u2", user2_id="u3", status="accepted", blocked_by="u2")
    with pytest.raises(HTTPException) as exc:
        MessageService.block_conversation(2, "u1", mock_seq_db(mock_query(first_val=c_direct)))
    assert exc.value.status_code == 403

    with pytest.raises(HTTPException) as exc:
        MessageService.unblock_conversation(2, "u1", mock_seq_db(mock_query(first_val=c_direct)))
    assert exc.value.status_code == 403

    with pytest.raises(HTTPException) as exc:
        MessageService.unblock_conversation(2, "u3", mock_seq_db(mock_query(first_val=c_direct)))
    assert exc.value.status_code == 403

    # 3. mark_delivered & mark_read (L1319-1326, L1337-1338)
    m_sent = types.SimpleNamespace(id=1, status="sent", is_read=False)
    MessageService.mark_delivered(2, "u2", mock_seq_db(mock_query(all_val=[m_sent])))
    assert m_sent.status == "delivered"

    MessageService.mark_read(2, "u2", mock_seq_db(mock_query(all_val=[m_sent])))
    assert m_sent.status == "read" and m_sent.is_read is True

    # 4. get_messages group non-member 403 (L1052-1057) & group member path (L1064)
    with pytest.raises(HTTPException) as exc:
        MessageService.get_messages(1, "u9", mock_seq_db(mock_query(first_val=grp), mock_query(first_val=None)))
    assert exc.value.status_code == 403

    db_gm = mock_seq_db(
        mock_query(first_val=grp),
        mock_query(first_val=types.SimpleNamespace(id=1)),
        mock_query(all_val=[]),  # unread_msgs
        mock_query(all_val=[]),  # messages list
    )
    assert MessageService.get_messages(1, "u1", db_gm) == []

    # 5. get_conversations covering all group & direct last_msg media variants + skip guards (L944-952, 980, 986, 1015-1025)
    g_convs = [
        types.SimpleNamespace(id=101, type="group", name="G1", avatar_url=None, status="accepted", initiated_by="u1", last_message_at=now),
        types.SimpleNamespace(id=102, type="group", name="G2", avatar_url=None, status="accepted", initiated_by="u1", last_message_at=now),
        types.SimpleNamespace(id=103, type="group", name="G3", avatar_url=None, status="accepted", initiated_by="u1", last_message_at=now),
        types.SimpleNamespace(id=104, type="group", name="G4", avatar_url=None, status="accepted", initiated_by="u1", last_message_at=now),
        types.SimpleNamespace(id=105, type="group", name="G5", avatar_url=None, status="accepted", initiated_by="u1", last_message_at=now),
    ]
    d_convs = [
        types.SimpleNamespace(id=201, type="direct", user1_id="u1", user2_id="missing_p", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
        types.SimpleNamespace(id=202, type="direct", user1_id="u1", user2_id="stranger", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
        types.SimpleNamespace(id=203, type="direct", user1_id="u1", user2_id="p_rec", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
        types.SimpleNamespace(id=204, type="direct", user1_id="u1", user2_id="p_img", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
        types.SimpleNamespace(id=205, type="direct", user1_id="u1", user2_id="p_file", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
        types.SimpleNamespace(id=206, type="direct", user1_id="u1", user2_id="p_call", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
        types.SimpleNamespace(id=207, type="direct", user1_id="u1", user2_id="p_fr", status="accepted", initiated_by="u1", blocked_by=None, last_message_at=now),
    ]
    all_convs = g_convs + d_convs
    mk_msg = lambda mid, cid, **kw: types.SimpleNamespace(**{
        "id": mid, "conversation_id": cid, "sender_id": "u1", "content": "txt", "status": "sent",
        "created_at": now, "is_recalled": False, "media_url": None, "media_type": None, **kw
    })
    last_msgs = [
        mk_msg(1, 101, is_recalled=True),
        mk_msg(2, 102, media_type="system", content="Sys"),
        mk_msg(3, 103, media_url="/i.jpg", media_type="image"),
        mk_msg(4, 104, media_url="/f.pdf", media_type="file"),
        mk_msg(5, 105, media_type="call_log", content="01:00"),
        mk_msg(6, 203, is_recalled=True),
        mk_msg(7, 204, media_url="/i.jpg", media_type="image"),
        mk_msg(8, 205, media_url="/f.pdf", media_type="file"),
        mk_msg(9, 206, media_type="call_log", content="02:00"),
    ]
    partners = [
        mock_user("stranger", "Stranger"),
        mock_user("p_rec", "PRec"),
        mock_user("p_img", "PImg"),
        mock_user("p_file", "PFile"),
        mock_user("p_call", "PCall"),
        mock_user("p_fr", "PFriend"),
    ]
    # Make one partner have last_seen=None to also hit L994-998
    partners[1].last_seen = None
    partners[1].updated_at = now
    friendships = [
        types.SimpleNamespace(requester_id="u1", addressee_id="p_fr", status="accepted", created_at=now, updated_at=now),
    ]
    db_list = mock_seq_db(
        mock_query(all_val=friendships),                  # step 1: accepted_friendships sync
        mock_query(all_val=d_convs),                      # step 1: existing_direct_convs sync
        mock_query(all_val=[(c.id,) for c in g_convs]),   # step 2: group conv IDs
        mock_query(all_val=all_convs),                    # step 3: conversations
        mock_query(),                                     # step 3b: subq max msg id per conv
        mock_query(all_val=last_msgs),                    # step 3c: last_msgs fetch
        mock_query(all_val=[]),                           # step 4: unread counts
        mock_query(all_val=partners),                     # step 5: partner users
        mock_query(all_val=[]),                           # step 6: group members
        mock_query(first_val=None),                       # p_rec last_sent fallback -> updated_at
    )
    items = MessageService.get_conversations("u1", "accepted", db_list)
    assert len(items) == 10  # 5 groups + 5 valid directs (2 skipped: missing_p & stranger)
