"""PostgreSQL 17 integration tests covering remaining low-coverage functions across routes and services."""

import builtins
import importlib.util
import json
import sys
import uuid
from contextlib import nullcontext
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
import sqlalchemy
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

pytestmark = pytest.mark.integration

import main as main_mod
from app import database as app_db_mod
from app.database import get_db
from app.image_moderation import inference as inf
from app.models.friendship import Friendship
from app.models.livestream import LiveSanction, LiveSession
from app.models.message import Conversation, ConversationMember, Message
from app.models.user import User
from app.routes import livestream as livestream_route
from app.routes import message as message_route
from app.routes import moderate as moderate_route
from app.routes import search as search_route
from app.schemas.auth import RegisterRequest
from app.schemas.message import AddGroupMembersRequest, CreateGroupRequest
from app.schemas.settings import ChangePasswordRequest, UpdateProfileRequest
from app.services import livestream_service as livestream_svc_mod
from app.services.auth_service import AuthService, seed_default_users
from app.services.friend_service import FriendService
from app.services.livestream_service import LiveStreamService
from app.services.message_service import MessageService
from app.services.settings_service import SettingsService
from app.utils.security import create_access_token, hash_password
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db


def _make_user(uid: str, uname: str, name: str, **extra) -> User:
    user_status = extra.pop("status", "active")
    return User(
        id=uid,
        username=uname,
        email=f"{uname}@example.com",
        phone=f"09{uid.replace('-', '')[:8]}",
        full_name=name,
        password_hash=hash_password("Password123"),
        role="USER",
        status=user_status,
        is_verified=True,
        **extra,
    )


def test_moderate_status_large_preview_startup_and_runtime_fallback(monkeypatch, tmp_path):
    # 1. moderate_models_status, get_ai_models_status, get_text_model_status, >10MB upload
    mod_app = FastAPI()
    mod_app.include_router(moderate_route.router)
    with TestClient(mod_app) as client:
        res = client.get("/moderate/status")
        assert res.status_code == 200
        body = res.json()
        assert body["service"] == "ai-inference-service"
        assert "text_moderation" in body["models"]
        assert "image_moderation" in body["models"]

        big_res = client.post(
            "/moderate/image/preview",
            files={"file": ("huge.jpg", b"a" * (10 * 1024 * 1024 + 10), "image/jpeg")},
        )
        assert big_res.status_code == 413

    # 2. main.on_startup exception handler
    monkeypatch.setattr(
        main_mod.Base.metadata,
        "create_all",
        lambda **_kw: (_ for _ in ()).throw(RuntimeError("simulated schema init warning")),
    )
    main_mod.on_startup()

    # 3. app/image_moderation/inference.py _runtime fallback weights path (lines 71-73)
    inf._runtime.cache_clear()
    try:
        class _FakeLinear:
            def __init__(self, in_f, out_f):
                self.in_features = in_f
                self.out_features = out_f

        class _FakeModel:
            def __init__(self):
                self.classifier = [None, _FakeLinear(1280, 1000)]

            def load_state_dict(self, _state):
                pass

            def eval(self):
                pass

        fake_torch = SimpleNamespace(
            nn=SimpleNamespace(Linear=_FakeLinear),
            load=lambda path, map_location="cpu", weights_only=True: {"state_dict": {}},
            no_grad=lambda: nullcontext(),
        )
        fake_models = SimpleNamespace(efficientnet_b1=lambda weights=None: _FakeModel())
        fake_transforms = SimpleNamespace(
            Compose=lambda steps: steps,
            Resize=lambda x: x,
            CenterCrop=lambda x: x,
            ToTensor=lambda: None,
            Normalize=lambda mean, std: (mean, std),
        )
        monkeypatch.setattr(inf, "torch", fake_torch)
        monkeypatch.setattr(inf, "models", fake_models)
        monkeypatch.setattr(inf, "transforms", fake_transforms)
        monkeypatch.setattr(inf, "MODEL_DIR", tmp_path)
        monkeypatch.setattr(
            inf,
            "_load_config",
            lambda: {
                "labels": ["safe", "nsfw", "violence"],
                "weights_file": "__init__.py",
                "preprocess": {"resize_shorter_side": 256, "center_crop": 240},
                "mean": [0.485, 0.456, 0.406],
                "std": [0.229, 0.224, 0.225],
            },
        )
        model, _preprocess, labels = inf._runtime()
        assert model is not None
        assert labels == ["safe", "nsfw", "violence"]
    finally:
        inf._runtime.cache_clear()


def test_auth_settings_search_and_livestream_edge_functions(monkeypatch):
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    u1 = "aaaaaaaa-1111-4111-8111-111111111111"
    u2 = "bbbbbbbb-2222-4222-8222-222222222222"
    u3 = "cccccccc-3333-4333-8333-333333333333"
    missing_uid = "99999999-9999-4999-8999-999999999999"

    db = TestingSessionLocal()
    db.add(_make_user(u1, "edge_u1", "Edge User One", status="cooldown", cooldown_until=None))
    db.add(
        _make_user(
            u2,
            "edge_u2",
            "Edge User Two",
            status="cooldown",
            cooldown_until=datetime(2020, 1, 1, 0, 0, 0),
        )
    )
    db.add(_make_user(u3, "edge_u3", "Edge User Three"))
    db.commit()
    db.close()

    def override_get_db():
        s = TestingSessionLocal()
        try:
            yield s
        finally:
            s.close()

    main_mod.app.dependency_overrides[get_db] = override_get_db
    try:
        # 1. seed_default_users rollback branch
        class _BrokenDb:
            def __init__(self):
                self.rolled_back = False

            def query(self, *_args, **_kwargs):
                raise RuntimeError("db unavailable")

            def rollback(self):
                self.rolled_back = True

        broken_db = _BrokenDb()
        seed_default_users(broken_db)
        assert broken_db.rolled_back is True

        # 2. AuthService.register IntegrityError branches (email, phone, full_name, generic)
        for err_msg, expected_detail in [
            ("duplicate key value violates unique constraint users_email_key", "Email"),
            ("duplicate key value violates unique constraint users_phone_key", "Số điện thoại"),
            ("duplicate key value violates unique constraint users_full_name_key", "Tên"),
            ("duplicate key value violates unique constraint users_other_key", "Thông tin tài khoản"),
        ]:
            class _IntegrityDb:
                def query(self, *_a, **_kw):
                    return self

                def filter(self, *_a, **_kw):
                    return self

                def first(self):
                    return None

                def add(self, _obj):
                    pass

                def commit(self):
                    raise IntegrityError("INSERT", {}, Exception(err_msg))

                def rollback(self):
                    pass

                def refresh(self, _obj):
                    pass

            req = RegisterRequest(
                full_name="Test Integrity",
                email="integrity@example.com",
                phone="0912345678",
                password="Password123",
                confirm_password="Password123",
            )
            with pytest.raises(HTTPException) as exc_info:
                AuthService.register(req, _IntegrityDb())
            assert exc_info.value.status_code == 400
            assert expected_detail in exc_info.value.detail

        # 3. SettingsService 404 branches
        s = TestingSessionLocal()
        try:
            with pytest.raises(HTTPException) as e1:
                SettingsService.get_full_settings(missing_uid, s)
            assert e1.value.status_code == 404
            with pytest.raises(HTTPException) as e2:
                SettingsService.update_profile(missing_uid, UpdateProfileRequest(full_name="Valid Name"), s)
            assert e2.value.status_code == 404
            with pytest.raises(HTTPException) as e3:
                SettingsService.change_password(
                    missing_uid,
                    ChangePasswordRequest(
                        old_password="Password123",
                        new_password="NewPassword1",
                        confirm_password="NewPassword1",
                    ),
                    s,
                )
            assert e3.value.status_code == 404

            # 4. LiveStreamService.analyze_content & create_session & post_comment muted
            monkeypatch.setattr(
                livestream_svc_mod,
                "predict_vi_content",
                lambda _txt: {"label": "Toxic", "confidence": 0.95, "action": "hide", "reason": "toxic"},
            )
            blocked, score, _reason = LiveStreamService.analyze_content("Bình luận thường bị AI gắn nhãn")
            assert blocked is True and score == 0.95

            with pytest.raises(HTTPException) as exc_title:
                LiveStreamService.create_session(s, u3, "Tiêu đề vi phạm bị chặn")
            assert exc_title.value.status_code == 400

            monkeypatch.setattr(
                livestream_svc_mod,
                "predict_vi_content",
                lambda _txt: (_ for _ in ()).throw(RuntimeError("AI temporarily down")),
            )
            blocked2, _score2, _reason2 = LiveStreamService.analyze_content("Xin chào mọi người")
            assert blocked2 is False

            session = LiveStreamService.create_session(s, u3, "Phòng livestream sạch")
            s.add(
                LiveSanction(
                    session_id=session.id,
                    user_id=u1,
                    action="MUTED_5M",
                    reason="Spam",
                    created_at=datetime.utcnow(),
                )
            )
            s.commit()
            with pytest.raises(HTTPException) as exc_muted:
                LiveStreamService.post_comment(s, session.id, u1, "Bình luận khi đang bị mute")
            assert exc_muted.value.status_code == 403
            live_session_id = session.id
        finally:
            s.close()

        with TestClient(main_mod.app) as client:
            # 5. auth.get_current_user cooldown auto-clear (None & naive expired)
            tok1 = create_access_token({"sub": u1})
            tok2 = create_access_token({"sub": u2})
            r1 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok1}"})
            assert r1.status_code == 200
            r2 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok2}"})
            assert r2.status_code == 200

            # 6. settings.get_current_user_id invalid auth prefix & x-user-id fallback
            assert client.get("/api/settings", headers={"Authorization": "Basic abc"}).status_code == 401
            assert client.get("/api/settings", headers={"x-user-id": u3}).status_code == 200

            # 7. search.search_all exception fallback branches (FriendService + posts query)
            monkeypatch.setattr(
                search_route.FriendService,
                "_get_friend_ids",
                lambda *_a, **_kw: (_ for _ in ()).throw(RuntimeError("friend query fail")),
            )

            def broken_posts_db():
                sess = TestingSessionLocal()
                orig_execute = sess.execute

                def _fail_posts(stmt, *a, **kw):
                    if "posts" in str(stmt).lower():
                        raise RuntimeError("posts table error")
                    return orig_execute(stmt, *a, **kw)

                monkeypatch.setattr(sess, "execute", _fail_posts)
                try:
                    yield sess
                finally:
                    sess.close()

            main_mod.app.dependency_overrides[get_db] = broken_posts_db
            r_search = client.get("/api/search?q=Edge", headers={"Authorization": f"Bearer {tok1}"})
            assert r_search.status_code == 200
            main_mod.app.dependency_overrides[get_db] = override_get_db

            # 8. livestream.get_current_user (401 invalid token + 404 unknown user)
            assert (
                client.post(
                    "/api/livestreams",
                    json={"title": "Test"},
                    headers={"Authorization": "Bearer invalid.jwt.token"},
                ).status_code
                == 401
            )
            missing_tok = create_access_token({"sub": missing_uid})
            assert (
                client.post(
                    "/api/livestreams",
                    json={"title": "Test"},
                    headers={"Authorization": f"Bearer {missing_tok}"},
                ).status_code
                == 404
            )

            # 9. livestream_websocket invalid JSON & broadcast without target_user_id
            with client.websocket_connect(f"/api/livestreams/ws/{live_session_id}/{u3}") as ws:
                join_msg = ws.receive_text()
                assert "ROOM_STATUS" in join_msg
                ws.send_text("not-valid-json")
                ws.send_text(json.dumps({"type": "STREAMER_STATUS", "status": "live"}))
                ws.send_text("ping")
                assert ws.receive_text() == "pong"
    finally:
        main_mod.app.dependency_overrides.clear()
        livestream_route.live_manager.rooms.clear()


def test_friends_and_messages_edge_functions(monkeypatch):
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    u1 = "11111111-aaaa-4111-8111-111111111111"
    u2 = "22222222-bbbb-4222-8222-222222222222"
    u3 = "33333333-cccc-4333-8333-333333333333"
    u4 = "44444444-dddd-4444-8444-444444444444"
    missing_uid = "99999999-9999-4999-8999-999999999999"

    now_utc = datetime.now(timezone.utc)
    db = TestingSessionLocal()
    db.add(_make_user(u1, "fm_u1", "FM One", last_seen=now_utc))
    db.add(_make_user(u2, "fm_u2", "FM Two", last_seen=now_utc))
    db.add(_make_user(u3, "fm_u3", "FM Three", last_seen=None))
    db.add(_make_user(u4, "fm_u4", "FM Four", last_seen=None))
    db.commit()

    # --- FriendService edge branches ---
    FriendService._ensure_follow(u1, u1, db)  # self-follow early return

    # Declined -> re-send request (lines 245-250)
    db.add(Friendship(requester_id=u1, addressee_id=u2, status="declined"))
    db.commit()
    res_resend = FriendService.send_request(u1, u2, db)
    assert res_resend.success is True

    # Reciprocal send_request auto-accepts + updates existing pending Conversation (lines 223-224)
    conv_12 = Conversation(type="direct", user1_id=u1, user2_id=u2, status="pending", initiated_by=u1)
    db.add(conv_12)
    db.commit()
    res_auto = FriendService.send_request(u2, u1, db)
    assert res_auto.success is True

    # Already accepted -> 400 (line 198)
    with pytest.raises(HTTPException) as exc_acc:
        FriendService.send_request(u1, u2, db)
    assert exc_acc.value.status_code == 400

    # accept_request updates existing pending Conversation (lines 300-301)
    conv_13 = Conversation(type="direct", user1_id=u1, user2_id=u3, status="pending", initiated_by=u1)
    fr_13 = Friendship(requester_id=u1, addressee_id=u3, status="pending")
    db.add_all([conv_13, fr_13])
    db.commit()
    db.refresh(fr_13)
    res_accept = FriendService.accept_request(fr_13.id, u3, db)
    assert res_accept.success is True

    # Non-friend empty pending conversation between u1 and u4 (for get_conversations skip branch line 986)
    conv_14 = Conversation(type="direct", user1_id=u1, user2_id=u4, status="pending", initiated_by=u1)
    db.add(conv_14)
    db.commit()

    # --- MessageService edge branches ---
    with pytest.raises(HTTPException) as exc_self_conv:
        MessageService.get_or_create_conversation(u1, u1, db)
    assert exc_self_conv.value.status_code == 400

    # Existing pending conv upgraded to accepted when friends (lines 49-51)
    conv_12.status = "pending"
    db.commit()
    upgraded_conv = MessageService.get_or_create_conversation(u1, u2, db)
    assert upgraded_conv.status == "accepted"

    assert MessageService.get_conversation_recipient_ids(999999, u1, db) == []

    # send_message validation errors
    for kwargs, code in [
        (dict(sender_id=u1, receiver_id=u2, content="   ", db=db), 400),
        (dict(sender_id=u1, conversation_id=999999, content="hi", db=db), 404),
        (dict(sender_id=u1, receiver_id=None, content="hi", db=db), 400),
        (dict(sender_id=u1, receiver_id=u1, content="hi", db=db), 400),
        (dict(sender_id=u1, receiver_id=missing_uid, content="hi", db=db), 404),
    ]:
        with pytest.raises(HTTPException) as e:
            MessageService.send_message(**kwargs)
        assert e.value.status_code == code

    # Create a group chat (u1 leader, u2 member, u3 member)
    grp = MessageService.create_group(
        u1, CreateGroupRequest(name="Edge Group", member_ids=[u2, u3]), db
    )
    gid = grp.id

    # add_group_members error branches
    with pytest.raises(HTTPException) as e:
        MessageService.add_group_members(999999, u1, AddGroupMembersRequest(member_ids=[u4]), db)
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        MessageService.add_group_members(gid, u4, AddGroupMembersRequest(member_ids=[u4]), db)
    assert e.value.status_code == 403
    with pytest.raises(HTTPException) as e:
        MessageService.add_group_members(gid, u1, AddGroupMembersRequest(member_ids=[u1]), db)
    assert e.value.status_code == 400
    with pytest.raises(HTTPException) as e:
        MessageService.add_group_members(gid, u1, AddGroupMembersRequest(member_ids=[missing_uid]), db)
    assert e.value.status_code == 404

    # update_member_role error branches
    with pytest.raises(HTTPException) as e:
        MessageService.update_member_role(999999, u1, u2, "deputy", db)
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        MessageService.update_member_role(gid, u1, u1, "deputy", db)
    assert e.value.status_code == 400
    with pytest.raises(HTTPException) as e:
        MessageService.update_member_role(gid, u1, u4, "deputy", db)
    assert e.value.status_code == 404

    # Promote u2 to deputy
    MessageService.update_member_role(gid, u1, u2, "deputy", db)

    # remove_group_member error branches
    with pytest.raises(HTTPException) as e:
        MessageService.remove_group_member(999999, u1, u2, db)
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        MessageService.remove_group_member(gid, u1, u1, db)
    assert e.value.status_code == 400
    with pytest.raises(HTTPException) as e:
        MessageService.remove_group_member(gid, u4, u2, db)
    assert e.value.status_code == 403
    with pytest.raises(HTTPException) as e:
        MessageService.remove_group_member(gid, u1, u4, db)
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        MessageService.remove_group_member(gid, u3, u2, db)
    assert e.value.status_code == 403
    # Promote u3 to deputy too so deputy u2 trying to remove deputy u3 hits line 655 (403)
    MessageService.update_member_role(gid, u1, u3, "deputy", db)
    with pytest.raises(HTTPException) as e:
        MessageService.remove_group_member(gid, u2, u3, db)
    assert e.value.status_code == 403

    # get_conversations preview branches (image, file, call_log, regular text, recalled)
    for m_kwargs in [
        dict(content="Ảnh đẹp", media_url="https://res.cloudinary.com/demo/a.jpg", media_type="image", is_recalled=False),
        dict(content="doc.pdf", media_url="https://res.cloudinary.com/demo/a.pdf", media_type="file", is_recalled=False),
        dict(content="01:12", media_url=None, media_type="call_log", is_recalled=False),
        dict(content="Tin nhắn thường trong nhóm", media_url=None, media_type="text", is_recalled=False),
        dict(content="Tin đã thu hồi", media_url=None, media_type="text", is_recalled=True),
    ]:
        db.add(Message(conversation_id=gid, sender_id=u2, receiver_id=None, status="sent", **m_kwargs))
        db.commit()
        convs = MessageService.get_conversations(u1, None, db)
        assert any(c.id == gid for c in convs)

    # Also have u3 send a message so u3 has last_sent_msg with last_seen=None
    MessageService.send_message(sender_id=u3, receiver_id=u1, content="Hi from u3", db=db)

    # Reset conv_12 to pending so route POST /conversations/with/{u2} upgrades it (lines 615-618)
    conv_12.status = "pending"
    db.commit()
    db.close()

    # --- message_route helper & API & WebSocket branches ---
    assert message_route.format_call_duration_str(3665) == "01:01:05"
    assert message_route.get_websocket_bearer_token(SimpleNamespace(headers={}, query_params={})) is None

    orig_session_local = message_route.SessionLocal
    monkeypatch.setattr(
        app_db_mod,
        "SessionLocal",
        lambda: (_ for _ in ()).throw(RuntimeError("db down")),
    )
    message_route.update_user_db_last_seen(u1, now_utc)
    monkeypatch.setattr(app_db_mod, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(message_route, "SessionLocal", TestingSessionLocal)

    def override_get_db():
        s = TestingSessionLocal()
        try:
            yield s
        finally:
            s.close()

    main_mod.app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(main_mod.app) as client:
            tok1 = create_access_token({"sub": u1})
            headers1 = {"Authorization": f"Bearer {tok1}"}

            # get_users_online_status: empty -> 400; u2 (last_seen); u3 (last_sent_msg)
            assert client.get("/api/messages/users/online-status?user_ids=,,,", headers=headers1).status_code == 400
            r_status = client.get(f"/api/messages/users/online-status?user_ids={u2},{u3}", headers=headers1)
            assert r_status.status_code == 200
            assert r_status.json()[u2]["last_seen"] is not None
            assert r_status.json()[u3]["last_seen"] is not None

            # get_or_create_conversation route: self -> 400, unknown -> 404, u2 (upgrade + last_seen), u3 (last_sent)
            assert client.post(f"/api/messages/conversations/with/{u1}", headers=headers1).status_code == 400
            assert client.post(f"/api/messages/conversations/with/{missing_uid}", headers=headers1).status_code == 404
            r_c2 = client.post(f"/api/messages/conversations/with/{u2}", headers=headers1)
            assert r_c2.status_code == 200 and r_c2.json()["status"] == "accepted"
            r_c3 = client.post(f"/api/messages/conversations/with/{u3}", headers=headers1)
            assert r_c3.status_code == 200 and r_c3.json()["user"]["last_seen"] is not None

            # websocket_endpoint: invalid JSON, GROUP_CALL_SIGNAL, disconnect while in active_group_calls
            message_route.active_group_calls[int(gid)] = {
                "call_type": "audio",
                "participants": {
                    u1: {"user_id": u1, "name": "FM One"},
                    u2: {"user_id": u2, "name": "FM Two"},
                },
                "started_at": now_utc,
                "initiator_id": u1,
                "max_participants": 2,
            }
            with client.websocket_connect(
                f"/api/messages/ws/{u1}",
                subprotocols=["nexussocial", f"bearer.{tok1}"],
            ) as ws:
                ws.send_text("bad-json-payload")
                ws.send_text(json.dumps({"type": "GROUP_CALL_SIGNAL", "to_user_id": u2, "signal": "offer"}))
                ws.send_text("ping")
                assert ws.receive_text() == "pong"
    finally:
        main_mod.app.dependency_overrides.clear()
        message_route.active_group_calls.clear()
        monkeypatch.setattr(message_route, "SessionLocal", orig_session_local)
        monkeypatch.setattr(app_db_mod, "SessionLocal", orig_session_local)


def test_module_level_fallback_branches_for_100_percent_functions(monkeypatch):
    backend_root = Path(__file__).resolve().parents[1]

    # 1. app/utils/email_service.py (lines 12-13: stdout.reconfigure raising)
    class _BrokenStream:
        def reconfigure(self, **_kw):
            raise RuntimeError("reconfigure unsupported")

    monkeypatch.setattr(sys, "stdout", _BrokenStream())
    spec_email = importlib.util.spec_from_file_location(
        "app.utils._cov_email_service",
        backend_root / "app" / "utils" / "email_service.py",
    )
    mod_email = importlib.util.module_from_spec(spec_email)
    spec_email.loader.exec_module(mod_email)
    monkeypatch.undo()

    # 2. app/image_moderation/inference.py (lines 14-19: ImportError fallback)
    real_import = builtins.__import__

    def _fail_torch_import(name, *args, **kwargs):
        if name == "torch":
            raise ImportError("simulated missing torch")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", _fail_torch_import)
    spec_inf = importlib.util.spec_from_file_location(
        "app.image_moderation._cov_inference",
        backend_root / "app" / "image_moderation" / "inference.py",
    )
    mod_inf = importlib.util.module_from_spec(spec_inf)
    spec_inf.loader.exec_module(mod_inf)
    assert mod_inf.torch is None and mod_inf.Image is None
    monkeypatch.undo()

    # 3. app/database.py (lines 54-63: SQLite direct branch & PG failure -> SQLite fallback)
    from app import config as app_config_mod

    real_create_engine = sqlalchemy.create_engine

    # 3a. Direct SQLite URL branch (lines 54-57)
    monkeypatch.setattr(app_config_mod.settings, "DATABASE_URL", "sqlite:///:memory:")
    spec_db1 = importlib.util.spec_from_file_location(
        "app._cov_database_sqlite",
        backend_root / "app" / "database.py",
    )
    mod_db1 = importlib.util.module_from_spec(spec_db1)
    spec_db1.loader.exec_module(mod_db1)
    assert mod_db1.is_postgres is False
    mod_db1.engine.dispose()

    # 3b. PostgreSQL connection failure -> SQLite fallback (lines 58-63), redirected to :memory:
    def _failing_pg_create_engine(url, *args, **kwargs):
        if "postgresql" in str(url):
            raise RuntimeError("simulated PG unavailable")
        return real_create_engine("sqlite:///:memory:", *args, **kwargs)

    monkeypatch.setattr(app_config_mod.settings, "DATABASE_URL", "postgresql://bad:bad@127.0.0.1:1/bad_test")
    monkeypatch.setattr(sqlalchemy, "create_engine", _failing_pg_create_engine)
    spec_db2 = importlib.util.spec_from_file_location(
        "app._cov_database_fallback",
        backend_root / "app" / "database.py",
    )
    mod_db2 = importlib.util.module_from_spec(spec_db2)
    spec_db2.loader.exec_module(mod_db2)
    assert mod_db2.is_postgres is False
    mod_db2.engine.dispose()
