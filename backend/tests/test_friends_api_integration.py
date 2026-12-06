"""PostgreSQL 17 integration tests for the Friends API (`app/routes/friend.py`, `app/services/friend_service.py`)."""

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.user import User
from app.utils.security import create_access_token, hash_password
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db


@pytest.fixture(scope="function")
def client_and_users():
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    u1 = "11111111-1111-4111-8111-111111111111"
    u2 = "22222222-2222-4222-8222-222222222222"
    u3 = "33333333-3333-4333-8333-333333333333"

    db = TestingSessionLocal()
    db.add_all([
        User(id=u1, username="friend_one", email="f1@example.com", phone="0901111111", full_name="Friend One", password_hash=hash_password("Password123"), role="USER", status="active", is_verified=True),
        User(id=u2, username="friend_two", email="f2@example.com", phone="0902222222", full_name="Friend Two", password_hash=hash_password("Password123"), role="USER", status="active", is_verified=True),
        User(id=u3, username="friend_three", email="f3@example.com", phone="0903333333", full_name="Friend Three", password_hash=hash_password("Password123"), role="USER", status="active", is_verified=True),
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
    try:
        with TestClient(app) as client:
            yield client, (u1, u2, u3)
    finally:
        app.dependency_overrides.clear()


def test_friends_lifecycle_suggestions_and_errors(client_and_users):
    client, (u1, u2, u3) = client_and_users
    h1 = {"Authorization": f"Bearer {create_access_token({'sub': u1})}"}
    h2 = {"Authorization": f"Bearer {create_access_token({'sub': u2})}"}
    h3 = {"Authorization": f"Bearer {create_access_token({'sub': u3})}"}

    # Auth guard (401)
    assert client.get("/api/friends/list").status_code == 401
    assert client.get("/api/friends/list", headers={"Authorization": "Bearer bad.token"}).status_code == 401

    # Self-request (400) & missing user / request (404)
    assert client.post(f"/api/friends/request/{u1}", headers=h1).status_code == 400
    assert client.post("/api/friends/request/99999999-9999-4999-8999-999999999999", headers=h1).status_code == 404
    assert client.post("/api/friends/accept/999999", headers=h1).status_code == 404
    assert client.post("/api/friends/reject/999999", headers=h1).status_code == 404
    assert client.delete("/api/friends/cancel/99999999-9999-4999-8999-999999999999", headers=h1).status_code == 404

    # u1 -> u2 send request -> duplicate 400 -> reverse request while pending -> status checks
    assert client.post(f"/api/friends/request/{u2}", headers=h1).status_code == 200
    assert client.post(f"/api/friends/request/{u2}", headers=h1).status_code == 400
    assert client.get(f"/api/friends/status/{u2}", headers=h1).json()["status"] == "pending_sent"
    assert client.get(f"/api/friends/status/{u1}", headers=h2).json()["status"] == "pending_received"
    assert client.get(f"/api/friends/status/{u1}", headers=h1).json()["status"] == "self"
    assert client.get(f"/api/friends/status/{u3}", headers=h1).json()["status"] == "none"

    # u2 lists pending requests, wrong user (u3) cannot accept
    pending = client.get("/api/friends/requests", headers=h2).json()
    assert len(pending) == 1
    req_id = pending[0]["id"]
    assert client.post(f"/api/friends/accept/{req_id}", headers=h3).status_code in (400, 403, 404)

    # u2 accepts u1 -> u2 becomes friends with u3 -> u1 gets u3 as mutual-friend suggestion
    assert client.post(f"/api/friends/accept/{req_id}", headers=h2).status_code == 200
    assert client.get(f"/api/friends/status/{u2}", headers=h1).json()["status"] == "friends"
    assert len(client.get("/api/friends/list?search=Two", headers=h1).json()) == 1

    assert client.post(f"/api/friends/request/{u3}", headers=h2).status_code == 200
    req23_id = client.get("/api/friends/requests", headers=h3).json()[0]["id"]
    assert client.post(f"/api/friends/accept/{req23_id}", headers=h3).status_code == 200

    sugg = client.get("/api/friends/suggestions?limit=10", headers=h1).json()
    assert any(s["id"] == u3 and s["mutual_count"] >= 1 for s in sugg)

    # Cancel sent request, reject request, re-send after declined, reverse request, unfriend
    assert client.post(f"/api/friends/request/{u3}", headers=h1).status_code == 200
    assert client.get("/api/friends/suggestions", headers=h1).status_code == 200
    assert client.get("/api/friends/suggestions", headers=h3).status_code == 200
    assert client.delete(f"/api/friends/cancel/{u3}", headers=h1).status_code == 200
    assert client.post(f"/api/friends/request/{u3}", headers=h1).status_code == 200
    rej_id = client.get("/api/friends/requests", headers=h3).json()[0]["id"]
    assert client.post(f"/api/friends/reject/{rej_id}", headers=h3).status_code == 200

    # Re-sending after rejection re-opens declined -> pending; reverse request auto-handles
    assert client.post(f"/api/friends/request/{u3}", headers=h1).status_code == 200
    assert client.post(f"/api/friends/request/{u1}", headers=h3).status_code in (200, 400)

    assert client.delete(f"/api/friends/{u2}", headers=h1).status_code == 200
    assert client.delete(f"/api/friends/{u2}", headers=h1).status_code in (400, 404)

    # Blocking u3 reports friendship status == "blocked" & rejects direct follow (403)
    assert client.post(f"/api/settings/block/{u3}", headers=h1).status_code == 200
    assert client.get(f"/api/friends/status/{u3}", headers=h1).json()["status"] == "blocked"
    assert client.post(f"/api/friends/follow/{u3}", headers=h1).status_code == 403


def test_follow_and_unfollow_lifecycle_pg(client_and_users):
    client, (u1, u2, u3) = client_and_users
    h1 = {"Authorization": f"Bearer {create_access_token({'sub': u1})}"}
    h2 = {"Authorization": f"Bearer {create_access_token({'sub': u2})}"}

    # Guard cases: 400 self, 404 missing user, 404 unfollow when not following
    assert client.post(f"/api/friends/follow/{u1}", headers=h1).status_code == 400
    assert client.delete(f"/api/friends/follow/{u1}", headers=h1).status_code == 400
    assert client.post("/api/friends/follow/99999999-9999-4999-8999-999999999999", headers=h1).status_code == 404
    assert client.delete(f"/api/friends/follow/{u2}", headers=h1).status_code == 404

    # Standalone follow u1 -> u2 (without friend request)
    res_follow = client.post(f"/api/friends/follow/{u2}", headers=h1)
    assert res_follow.status_code == 200
    assert res_follow.json()["data"]["is_following"] is True

    # Idempotent follow & verify following/followers lists + follow-status
    assert client.post(f"/api/friends/follow/{u2}", headers=h1).status_code == 200
    assert client.get("/api/friends/following", headers=h1).json() == [u2]
    assert client.get("/api/friends/followers", headers=h2).json() == [u1]
    stats = client.get(f"/api/friends/follow-status/{u2}", headers=h1).json()
    assert stats["is_following"] is True
    assert stats["followers_count"] == 1
    assert stats["following_count"] == 0

    # Unfollow removes relation cleanly
    res_unfollow = client.delete(f"/api/friends/follow/{u2}", headers=h1)
    assert res_unfollow.status_code == 200
    assert res_unfollow.json()["data"]["is_following"] is False
    assert client.get("/api/friends/following", headers=h1).json() == []
    assert client.get(f"/api/friends/follow-status/{u2}", headers=h1).json()["is_following"] is False

    # Friend lifecycle syncs follows & unfriend clears mutual follows
    assert client.post(f"/api/friends/request/{u3}", headers=h1).status_code == 200
    assert u3 in client.get("/api/friends/following", headers=h1).json()
    req_id = client.get("/api/friends/requests", headers={"Authorization": f"Bearer {create_access_token({'sub': u3})}"}).json()[0]["id"]
    h3 = {"Authorization": f"Bearer {create_access_token({'sub': u3})}"}
    assert client.post(f"/api/friends/accept/{req_id}", headers=h3).status_code == 200
    assert u1 in client.get("/api/friends/following", headers=h3).json()
    assert client.delete(f"/api/friends/{u3}", headers=h1).status_code == 200
    assert u3 not in client.get("/api/friends/following", headers=h1).json()
    assert u1 not in client.get("/api/friends/following", headers=h3).json()
