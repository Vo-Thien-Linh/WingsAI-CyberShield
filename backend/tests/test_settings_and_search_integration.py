import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from app.database import Base, get_db
from app.models.user import User
from app.models.post import Post
from app.models.friendship import Friendship
from app.utils.security import hash_password, create_access_token


@pytest.fixture(scope="function")
def client_and_seed():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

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
    friendship = Friendship(
        requester_id=alice_id,
        addressee_id=bob_id,
        status="accepted",
    )
    public_post = Post(
        id="post-pub-1",
        author_id=bob_id,
        content="Chào mừng đến với dự án WINGS public post",
        ai_status="safe",
        privacy="public",
    )
    friends_post = Post(
        id="post-fr-1",
        author_id=bob_id,
        content="Bài viết WINGS chỉ dành cho bạn bè",
        ai_status="safe",
        privacy="friends",
    )
    hidden_post = Post(
        id="post-hid-1",
        author_id=bob_id,
        content="Bài viết WINGS bị ẩn bởi AI",
        ai_status="hidden",
        privacy="public",
    )
    db.add_all([alice, bob, banned_user, friendship, public_post, friends_post, hidden_post])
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
            yield client, alice_email, bob_id, alice_token
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)


def test_settings_full_update_and_change_password_flow(client_and_seed):
    client, alice_email, _, token = client_and_seed
    headers = {"Authorization": f"Bearer {token}"}

    # Unauthenticated request rejected
    assert client.get("/api/settings").status_code == 401

    # Fetch initial settings
    get_res = client.get("/api/settings", headers=headers)
    assert get_res.status_code == 200, get_res.text

    # Update profile
    prof_res = client.put(
        "/api/settings/profile",
        headers=headers,
        json={"full_name": "Alice Updated", "bio": "Yêu thích kiểm thử tích hợp"},
    )
    assert prof_res.status_code == 200, prof_res.text
    assert prof_res.json()["data"]["full_name"] == "Alice Updated"
    assert prof_res.json()["data"]["bio"] == "Yêu thích kiểm thử tích hợp"

    # Update AI safety settings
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
    assert safety_res.json()["data"]["filter_keywords"] == "spam,toxic"

    # Update privacy settings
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

    # Change password and verify login with new password
    pwd_res = client.put(
        "/api/settings/password",
        headers=headers,
        json={
            "old_password": "Password123",
            "new_password": "NewPassword456",
            "confirm_password": "NewPassword456",
        },
    )
    assert pwd_res.status_code == 200, pwd_res.text

    login_new = client.post(
        "/api/auth/login",
        json={"identifier": alice_email, "password": "NewPassword456"},
    )
    assert login_new.status_code == 200, login_new.text


def test_search_users_and_posts_privacy_integration(client_and_seed):
    client, _, bob_id, alice_token = client_and_seed
    headers = {"Authorization": f"Bearer {alice_token}"}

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
    anon_post_ids = {p["id"] for p in anon_posts_res.json()["posts"]}
    assert "post-pub-1" in anon_post_ids
    assert "post-fr-1" not in anon_post_ids
    assert "post-hid-1" not in anon_post_ids

    # Friend (Alice) search posts: sees both public and friends-only, still excludes hidden
    friend_posts_res = client.get(
        "/api/search",
        params={"q": "WINGS", "type": "posts"},
        headers=headers,
    )
    assert friend_posts_res.status_code == 200, friend_posts_res.text
    friend_post_ids = {p["id"] for p in friend_posts_res.json()["posts"]}
    assert "post-pub-1" in friend_post_ids
    assert "post-fr-1" in friend_post_ids
    assert "post-hid-1" not in friend_post_ids
