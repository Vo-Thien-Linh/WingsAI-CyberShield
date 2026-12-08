import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.friendship import Friendship
from app.models.post import Post
from app.models.user import User
from app.utils.security import create_access_token, hash_password
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db


@pytest.fixture(scope="function")
def client_and_seed():
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    alice_id = "aaaaaaaa-1111-1111-1111-111111111111"
    alice_email = "alice.settings@example.com"
    bob_id = "bbbbbbbb-2222-2222-2222-222222222222"

    db = TestingSessionLocal()
    alice = User(
        id=alice_id,
        username="alice_settings",
        email=alice_email,
        phone="0911111111",
        full_name="Alice Settings",
        password_hash=hash_password("Password123"),
        role="USER",
        status="active",
        is_verified=True,
    )
    bob = User(
        id=bob_id,
        username="bob_search",
        email="bob.search@example.com",
        phone="0922222222",
        full_name="Bob Searchable",
        password_hash=hash_password("Password123"),
        role="USER",
        status="active",
        is_verified=True,
    )
    banned_user = User(
        id="cccccccc-3333-3333-3333-333333333333",
        username="banned_search",
        email="banned.search@example.com",
        phone="0933333333",
        full_name="Bob Banned",
        password_hash=hash_password("Password123"),
        role="USER",
        status="banned",
        is_verified=True,
    )
    friendship = Friendship(requester_id=alice_id, addressee_id=bob_id, status="accepted")
    public_post = Post(id=101, author_id=bob_id, content="Chào mừng đến với dự án WINGS public post", ai_status="approved", privacy="public")
    friends_post = Post(id=102, author_id=bob_id, content="Bài viết WINGS chỉ dành cho bạn bè", ai_status="approved", privacy="friends")
    hidden_post = Post(id=103, author_id=bob_id, content="Bài viết WINGS bị ẩn bởi AI", ai_status="hidden", privacy="public")

    db.add_all([alice, bob, banned_user])
    db.flush()
    db.add_all([friendship, public_post, friends_post, hidden_post])
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    alice_token = create_access_token({"sub": alice_id})
    try:
        with TestClient(app) as client:
            yield client, alice_id, alice_email, bob_id, alice_token
    finally:
        app.dependency_overrides.clear()


def test_settings_full_update_and_change_password_flow(client_and_seed):
    client, alice_id, alice_email, bob_id, token = client_and_seed
    headers = {"Authorization": f"Bearer {token}"}

    # Auth guard checks
    assert client.get("/api/settings").status_code == 401
    assert client.get("/api/settings", headers={"Authorization": "Bearer bad"}).status_code == 401

    # Fetch initial settings
    assert client.get("/api/settings", headers=headers).status_code == 200

    # Duplicate phone rejected, full profile fields updated cleanly
    assert client.put("/api/settings/profile", headers=headers, json={"phone": "0922222222"}).status_code == 400
    prof_res = client.put(
        "/api/settings/profile",
        headers=headers,
        json={
            "full_name": "Alice Updated",
            "phone": "+84911111111",
            "bio": "Yêu thích kiểm thử tích hợp",
            "location": "HCM",
            "hometown": "HN",
            "education": "BK",
            "high_school": "THPT",
            "relationship_status": "Single",
            "avatar_url": "https://example.com/a.png",
            "cover_url": "https://example.com/c.png",
        },
    )
    assert prof_res.status_code == 200, prof_res.text
    assert prof_res.json()["data"]["full_name"] == "Alice Updated"
    assert prof_res.json()["data"]["bio"] == "Yêu thích kiểm thử tích hợp"

    # Safety, privacy, notifications, appearance, 2FA toggle on & off
    assert client.put("/api/settings/safety", headers=headers, json={"ai_sensitivity": "invalid"}).status_code == 400
    safety_res = client.put(
        "/api/settings/safety",
        headers=headers,
        json={
            "ai_shield_enabled": True,
            "ai_sensitivity": "high",
            "auto_hide_toxic_comments": True,
            "filter_keywords": "spam,toxic",
            "take_a_break_mode": True,
        },
    )
    assert safety_res.status_code == 200, safety_res.text
    assert safety_res.json()["data"]["ai_sensitivity"] == "high"

    privacy_res = client.put(
        "/api/settings/privacy",
        headers=headers,
        json={
            "post_default_privacy": "friends",
            "who_can_send_friend_requests": "friends_of_friends",
            "who_can_message": "friends",
            "show_email": False,
            "show_phone": False,
        },
    )
    assert privacy_res.status_code == 200, privacy_res.text
    assert privacy_res.json()["data"]["who_can_send_friend_requests"] == "friends_of_friends"

    assert client.put(
        "/api/settings/privacy",
        headers=headers,
        json={"post_default_privacy": "public", "who_can_send_friend_requests": "everyone", "who_can_message": "everyone", "show_email": True, "show_phone": True},
    ).status_code == 200

    assert client.put(
        "/api/settings/notifications",
        headers=headers,
        json={"notify_likes": True, "notify_comments": True, "notify_friend_requests": True, "notify_messages": True, "notify_ai_warnings": True, "email_notifications": False},
    ).status_code == 200
    assert client.put("/api/settings/appearance", headers=headers, json={"theme": "dark", "language": "vi"}).status_code == 200

    assert client.post("/api/settings/2fa/toggle", headers=headers).json()["data"]["two_factor_enabled"] is True
    assert client.post("/api/settings/2fa/toggle", headers=headers).json()["data"]["two_factor_enabled"] is False

    # Block self 400, block/list/unblock bob
    assert client.post(f"/api/settings/block/{alice_id}", headers=headers).status_code == 400
    assert client.post(f"/api/settings/block/{bob_id}", headers=headers).status_code == 200
    assert len(client.get("/api/settings/blocked-users", headers=headers).json()) == 1
    assert client.delete(f"/api/settings/block/{bob_id}", headers=headers).status_code == 200
    assert len(client.get("/api/settings/blocked-users", headers=headers).json()) == 0

    # Password validation guards (wrong old, short, mismatch, same, missing char classes)
    assert client.put("/api/settings/password", headers=headers, json={"old_password": "WrongOld1", "new_password": "NewPassword456", "confirm_password": "NewPassword456"}).status_code == 400
    assert client.put("/api/settings/password", headers=headers, json={"old_password": "Password123", "new_password": "short", "confirm_password": "short"}).status_code == 400
    assert client.put("/api/settings/password", headers=headers, json={"old_password": "Password123", "new_password": "NewPassword456", "confirm_password": "Mismatch456"}).status_code == 400
    assert client.put("/api/settings/password", headers=headers, json={"old_password": "Password123", "new_password": "Password123", "confirm_password": "Password123"}).status_code == 400
    for bad_pw in ("alllower1", "ALLUPPER1", "NoDigitsHere"):
        assert client.put("/api/settings/password", headers=headers, json={"old_password": "Password123", "new_password": bad_pw, "confirm_password": bad_pw}).status_code == 400

    # Valid password change & login with new password
    pwd_res = client.put(
        "/api/settings/password",
        headers=headers,
        json={"old_password": "Password123", "new_password": "NewPassword456", "confirm_password": "NewPassword456"},
    )
    assert pwd_res.status_code == 200, pwd_res.text
    assert client.post("/api/auth/login", json={"identifier": alice_email, "password": "NewPassword456"}).status_code == 200


def test_partial_settings_updates_persist_without_resetting_other_fields(client_and_seed):
    client, alice_id, _, bob_id, token = client_and_seed
    headers = {"Authorization": f"Bearer {token}"}
    calls = [
        ("profile", {"bio": "", "location": "HCM"}),
        ("safety", {"ai_sensitivity": "low", "block_strangers_messages": True}),
        ("privacy", {"show_email": True}),
        ("notifications", {"sound_enabled": False}),
        ("appearance", {"language": "en"}),
    ]

    before = client.get("/api/settings", headers=headers).json()
    expected = {}
    for section, changes in calls:
        result = client.put(f"/api/settings/{section}", headers=headers, json=changes)
        assert result.status_code == 200, result.text
        expected.update(changes)
    after = client.get("/api/settings", headers=headers).json()
    assert after == {**before, **expected}

    missing_user = "00000000-0000-4000-8000-000000000000"
    assert missing_user not in (alice_id, bob_id)
    assert client.post(f"/api/settings/block/{missing_user}", headers=headers).status_code == 404
    assert client.delete(f"/api/settings/block/{bob_id}", headers=headers).status_code == 404


def test_search_users_and_posts_privacy_integration(client_and_seed):
    client, _, _, bob_id, alice_token = client_and_seed
    headers = {"Authorization": f"Bearer {alice_token}"}

    # Blank query & invalid JWT gracefully fall back
    assert client.get("/api/search", params={"q": "   "}).json()["query"] == ""
    assert client.get("/api/search", params={"q": "Bob"}, headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 200

    # Search users: active Bob is returned with is_friend=True, banned Bob is excluded
    user_res = client.get("/api/search", params={"q": "Bob", "type": "users"}, headers=headers)
    assert user_res.status_code == 200, user_res.text
    users = user_res.json()["users"]
    assert len(users) == 1
    assert users[0]["id"] == bob_id
    assert users[0]["is_friend"] is True

    # Anonymous search posts: only public non-hidden post visible
    anon_posts_res = client.get("/api/search", params={"q": "WINGS", "type": "posts"})
    assert anon_posts_res.status_code == 200, anon_posts_res.text
    anon_post_ids = {str(p["id"]) for p in anon_posts_res.json()["posts"]}
    assert "101" in anon_post_ids
    assert "102" not in anon_post_ids
    assert "103" not in anon_post_ids

    # Friend (Alice) search posts: sees both public and friends-only, still excludes hidden
    friend_posts_res = client.get("/api/search", params={"q": "WINGS", "type": "posts"}, headers=headers)
    assert friend_posts_res.status_code == 200, friend_posts_res.text
    friend_post_ids = {str(p["id"]) for p in friend_posts_res.json()["posts"]}
    assert "101" in friend_post_ids
    assert "102" in friend_post_ids
    assert "103" not in friend_post_ids
