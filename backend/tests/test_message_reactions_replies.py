"""PostgreSQL 17 integration tests: thả cảm xúc và trả lời tin nhắn."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.message import Message, MessageReaction
from app.models.user import User
from app.routes import message as message_route
from app.services.message_service import MessageService
from app.utils.security import create_access_token
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db

API = "/api/messages"
U1, U2, U3 = (f"{n * 8}-{n * 4}-4{n * 3}-8{n * 3}-{n * 12}" for n in "123")


def auth(user_id):
    return {"Authorization": f"Bearer {create_access_token({'sub': user_id})}"}


@pytest.fixture
def ctx(monkeypatch):
    reset_pg_test_db()
    sessions = get_pg_session_local()
    with sessions() as db:
        for uid, name in [(U1, "User One"), (U2, "User Two"), (U3, "User Three")]:
            db.add(User(id=uid, username=f"u{uid[0]}", email=f"u{uid[0]}@example.com", full_name=name,
                        password_hash="x", role="USER", status="active", is_verified=True))
        db.commit()

    def override_get_db():
        with sessions() as session:
            yield session

    events = []

    async def record(user_id, event):
        events.append((str(user_id), event))
        return True

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(message_route, "SessionLocal", sessions)
    monkeypatch.setattr(message_route.manager, "send_to_user", record)
    try:
        with TestClient(app) as client:
            yield client, sessions, events
    finally:
        app.dependency_overrides.clear()


def send(client, sender, **body):
    return client.post(f"{API}/send", headers=auth(sender), json=body)


def react(client, user, message_id, reaction):
    return client.put(f"{API}/messages/{message_id}/reaction", headers=auth(user), json={"reaction_type": reaction})


def thread(client, user, conversation_id):
    return {m["id"]: m for m in client.get(f"{API}/conversations/{conversation_id}", headers=auth(user)).json()}


def test_reaction_set_change_remove_and_broadcast(ctx):
    client, sessions, events = ctx
    msg = send(client, U1, receiver_id=U2, content="Xin chào").json()
    assert msg["reactions"] == [] and msg["reply_to"] is None
    events.clear()

    res = react(client, U2, msg["id"], "love")
    assert res.status_code == 200
    assert res.json()["reactions"] == [{"user_id": U2, "user_name": "User Two", "reaction_type": "love"}]
    assert {uid for uid, _ in events} == {U1, U2}
    assert all(e["type"] == "MESSAGE_REACTION" and e["message_id"] == msg["id"] for _, e in events)

    # Đổi cảm xúc không tạo thêm bản ghi; người khác thả độc lập
    react(client, U2, msg["id"], "haha")
    react(client, U1, msg["id"], "like")
    stored = thread(client, U1, msg["conversation_id"])[msg["id"]]["reactions"]
    assert [(r["user_id"], r["reaction_type"]) for r in stored] == [(U2, "haha"), (U1, "like")]

    # Bỏ cảm xúc chỉ ảnh hưởng của mình và gọi lại nhiều lần vẫn an toàn
    for _ in range(2):
        res = client.delete(f"{API}/messages/{msg['id']}/reaction", headers=auth(U2))
        assert res.status_code == 200
        assert [r["user_id"] for r in res.json()["reactions"]] == [U1]


def test_reaction_permission_and_state_guards(ctx):
    client, sessions, _ = ctx
    msg = send(client, U1, receiver_id=U2, content="Riêng tư").json()
    path = f"{API}/messages/{msg['id']}/reaction"

    assert client.put(path, json={"reaction_type": "like"}).status_code == 401
    assert react(client, U3, msg["id"], "like").status_code == 403
    assert client.delete(path, headers=auth(U3)).status_code == 403
    assert react(client, U2, 999999, "like").status_code == 404
    assert react(client, U2, msg["id"], "invalid").status_code == 400

    client.post(f"{API}/conversations/{msg['conversation_id']}/block", headers=auth(U1))
    assert react(client, U2, msg["id"], "like").status_code == 403
    client.post(f"{API}/conversations/{msg['conversation_id']}/unblock", headers=auth(U1))

    assert react(client, U2, msg["id"], "like").status_code == 200
    client.post(f"{API}/messages/{msg['id']}/recall", headers=auth(U1))
    with sessions() as db:
        assert db.query(MessageReaction).count() == 0
    assert react(client, U2, msg["id"], "like").status_code == 400


def test_concurrent_first_reaction_falls_back_to_update(ctx):
    client, sessions, _ = ctx
    msg = send(client, U1, receiver_id=U2, content="Đồng thời").json()
    with sessions() as db:
        real_commit, calls = db.commit, []

        def racing_commit():
            # Yêu cầu khác của cùng người dùng ghi trước ngay lúc ta commit
            if not calls:
                calls.append(1)
                with sessions() as other:
                    other.add(MessageReaction(message_id=msg["id"], user_id=U2, reaction_type="sad"))
                    other.commit()
            real_commit()

        db.commit = racing_commit
        result = MessageService.set_reaction(msg["id"], U2, "wow", db)
    assert [r.reaction_type for r in result.reactions] == ["wow"]


def test_reply_quotes_original_and_hides_it_after_recall(ctx):
    client, _, events = ctx
    original = send(client, U1, receiver_id=U2, content="Mai đi học không?").json()
    events.clear()
    res = send(client, U2, receiver_id=U1, content="Có nhé", reply_to_id=original["id"])
    assert res.status_code == 200
    reply = res.json()
    assert reply["reply_to"] == {
        "id": original["id"], "sender_id": U1, "sender_name": "User One",
        "content": "Mai đi học không?", "media_type": "text", "is_recalled": False,
    }
    pushed = next(e for uid, e in events if uid == U1 and e["type"] == "NEW_MESSAGE")
    assert pushed["message"]["reply_to"]["id"] == original["id"]
    assert thread(client, U1, original["conversation_id"])[reply["id"]]["reply_to"]["content"] == "Mai đi học không?"

    client.post(f"{API}/messages/{original['id']}/recall", headers=auth(U1))
    quoted = thread(client, U2, original["conversation_id"])[reply["id"]]["reply_to"]
    assert quoted["is_recalled"] is True
    assert "Mai đi học" not in quoted["content"]
    assert send(client, U2, receiver_id=U1, content="Hả?", reply_to_id=original["id"]).status_code == 400


def test_reply_cannot_reference_another_conversation(ctx):
    client, sessions, _ = ctx
    secret = send(client, U1, receiver_id=U2, content="Bí mật").json()
    res = send(client, U3, receiver_id=U1, content="Dò nội dung", reply_to_id=secret["id"])
    assert res.status_code == 404
    with sessions() as db:
        assert db.query(Message).count() == 1


def test_group_reply_and_reaction(ctx):
    client, sessions, _ = ctx
    group = client.post(f"{API}/groups", headers=auth(U1), json={"name": "Nhóm", "member_ids": [U2, U3]}).json()
    first = send(client, U1, conversation_id=group["id"], content="Họp 8h").json()
    reply = send(client, U2, conversation_id=group["id"], content="Ok", reply_to_id=first["id"]).json()
    assert reply["reply_to"]["sender_name"] == "User One"
    assert react(client, U3, first["id"], "like").status_code == 200

    with sessions() as db:
        system = Message(conversation_id=group["id"], sender_id=U1, content="Hệ thống", media_type="system")
        db.add(system)
        db.commit()
        system_id = system.id
    assert react(client, U2, system_id, "like").status_code == 400
    assert send(client, U2, conversation_id=group["id"], content="?", reply_to_id=system_id).status_code == 400

    client.delete(f"{API}/groups/{group['id']}/members/{U3}", headers=auth(U1))
    assert react(client, U3, first["id"], "love").status_code == 403


def test_database_rejects_invalid_or_duplicate_reactions(ctx):
    client, sessions, _ = ctx
    msg = send(client, U1, receiver_id=U2, content="Ràng buộc").json()
    for types in (["invalid"], ["like", "love"]):
        with sessions() as db:
            db.add_all([MessageReaction(message_id=msg["id"], user_id=U2, reaction_type=t) for t in types])
            with pytest.raises(IntegrityError):
                db.commit()
