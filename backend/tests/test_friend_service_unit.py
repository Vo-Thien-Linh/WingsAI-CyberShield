"""Unit tests for FriendService and /api/friends routes (`app/services/friend_service.py`, `app/routes/friend.py`)."""

import types
from datetime import datetime
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

pytestmark = pytest.mark.unit

from main import app
from app.database import get_db
from app.services.friend_service import FriendService
from app.utils.security import create_access_token
from tests.unit_mock_helpers import mock_query, mock_seq_db, mock_user


def test_friend_service_flows_and_guards_unit():
    u1, u2, u3, u4 = mock_user("u1", "Alice"), mock_user("u2", "Bob"), mock_user("u3", "Charlie"), mock_user("u4", "Dave")

    # Self-request, missing target, duplicate pending, already accepted
    with pytest.raises(HTTPException):
        FriendService.send_request("u1", "u1", mock_seq_db())
    with pytest.raises(HTTPException) as exc404:
        FriendService.send_request("u1", "u2", mock_seq_db(mock_query(first_val=None)))
    assert exc404.value.status_code == 404
    with pytest.raises(HTTPException):
        FriendService.send_request("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=types.SimpleNamespace(id=1, status="pending", requester_id="u1", addressee_id="u2"))))
    with pytest.raises(HTTPException):
        FriendService.send_request("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=types.SimpleNamespace(status="accepted"))))

    # Send request happy paths (new, re-open rejected, auto-accept reverse pending)
    assert FriendService.send_request("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=None))).success is True
    f_rej = types.SimpleNamespace(id=9, requester_id="u1", addressee_id="u2", status="rejected")
    assert FriendService.send_request("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=f_rej))).message
    f_rev = types.SimpleNamespace(id=10, requester_id="u2", addressee_id="u1", status="pending")
    assert FriendService.send_request("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=f_rev))).message

    # Friendship statuses
    assert FriendService.get_friendship_status("u1", "u1", MagicMock()).status == "self"
    assert FriendService.get_friendship_status("u1", "u2", mock_seq_db(mock_query(first_val=None))).status == "none"
    assert FriendService.get_friendship_status("u1", "u2", mock_seq_db(mock_query(first_val=types.SimpleNamespace(id=1, status="pending", requester_id="u1")))).status == "pending_sent"
    assert FriendService.get_friendship_status("u1", "u2", mock_seq_db(mock_query(first_val=types.SimpleNamespace(id=2, status="pending", requester_id="u2")))).status == "pending_received"
    assert FriendService.get_friendship_status("u1", "u2", mock_seq_db(mock_query(first_val=types.SimpleNamespace(id=3, status="accepted")))).status == "friends"

    # Accept, reject, cancel, unfriend (happy & 404 paths)
    req_obj = types.SimpleNamespace(id=5, requester_id="u1", addressee_id="u2", status="pending", created_at=datetime.utcnow())
    assert FriendService.accept_request(5, "u2", mock_seq_db(mock_query(first_val=req_obj), mock_query(first_val=None))).success is True
    req_obj.status = "pending"
    assert FriendService.reject_request(5, "u2", mock_seq_db(mock_query(first_val=req_obj))).success is True
    assert FriendService.cancel_sent_request("u2", "u1", mock_seq_db(mock_query(first_val=req_obj))).success is True

    fr_obj = types.SimpleNamespace(id=6, requester_id="u1", addressee_id="u2", status="accepted")
    assert FriendService.unfriend("u2", "u1", mock_seq_db(mock_query(first_val=fr_obj), mock_query(first_val=None))).success is True

    for fn in [
        lambda: FriendService.accept_request(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: FriendService.reject_request(99, "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: FriendService.cancel_sent_request("u2", "u1", mock_seq_db(mock_query(first_val=None))),
        lambda: FriendService.unfriend("u2", "u1", mock_seq_db(mock_query(first_val=None))),
    ]:
        with pytest.raises(HTTPException):
            fn()

    # Follow / Unfollow / Follow stats unit tests
    FriendService._ensure_follow("u1", "u1", MagicMock())
    assert FriendService.get_following_ids("u1", mock_seq_db(mock_query(all_val=[("u2",)]))) == ["u2"]
    assert FriendService.get_follower_ids("u1", mock_seq_db(mock_query(all_val=[("u3",)]))) == ["u3"]

    with pytest.raises(HTTPException) as exc_self_follow:
        FriendService.follow_user("u1", "u1", MagicMock())
    assert exc_self_follow.value.status_code == 400

    with pytest.raises(HTTPException) as exc_missing_follow:
        FriendService.follow_user("u1", "u2", mock_seq_db(mock_query(first_val=None)))
    assert exc_missing_follow.value.status_code == 404

    with pytest.raises(HTTPException) as exc_blocked_follow:
        FriendService.follow_user("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=types.SimpleNamespace(status="blocked"))))
    assert exc_blocked_follow.value.status_code == 403

    res_follow = FriendService.follow_user("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=None), mock_query(first_val=None)))
    assert res_follow.success is True and res_follow.data["is_following"] is True

    with pytest.raises(HTTPException) as exc_self_unfollow:
        FriendService.unfollow_user("u1", "u1", MagicMock())
    assert exc_self_unfollow.value.status_code == 400

    q_zero = mock_query()
    q_zero.delete.return_value = 0
    with pytest.raises(HTTPException) as exc_not_following:
        FriendService.unfollow_user("u1", "u2", mock_seq_db(q_zero))
    assert exc_not_following.value.status_code == 404

    q_one = mock_query()
    q_one.delete.return_value = 1
    res_unfollow = FriendService.unfollow_user("u1", "u2", mock_seq_db(q_one))
    assert res_unfollow.success is True and res_unfollow.data["is_following"] is False

    fs_self = FriendService.get_follow_status("u1", "u1", mock_seq_db(mock_query(count_val=2), mock_query(count_val=3)))
    assert fs_self.is_following is False and fs_self.followers_count == 2 and fs_self.following_count == 3
    fs_other = FriendService.get_follow_status("u1", "u2", mock_seq_db(mock_query(first_val=("f1",)), mock_query(count_val=4), mock_query(count_val=5)))
    assert fs_other.is_following is True and fs_other.followers_count == 4 and fs_other.following_count == 5

    # Pending requests, friends list, suggestions (with mutual friends)
    assert isinstance(FriendService.get_pending_requests("u2", mock_seq_db(mock_query(all_val=[req_obj]), mock_query(all_val=[u1]), mock_query(all_val=[]), mock_query(all_val=[]))), list)
    assert isinstance(FriendService.get_friends_list("u1", mock_seq_db(mock_query(all_val=[fr_obj]), mock_query(all_val=[u2]), mock_query(all_val=[]), mock_query(all_val=[])), search="Bob"), list)

    db_sugg = mock_seq_db(
        mock_query(all_val=[types.SimpleNamespace(requester_id="u1", addressee_id="u2", status="accepted")]),
        mock_query(all_val=[types.SimpleNamespace(requester_id="u1", addressee_id="u3", status="pending")]),
        mock_query(all_val=[types.SimpleNamespace(requester_id="u2", addressee_id="u4", status="accepted")]),
        mock_query(all_val=[u4]),
    )
    assert isinstance(FriendService.get_suggestions("u1", db_sugg, limit=5), list)


def test_friend_routes_unit(monkeypatch):
    fake_db = MagicMock()
    app.dependency_overrides[get_db] = lambda: fake_db
    hdr = {"Authorization": f"Bearer {create_access_token({'sub': 'u1'})}"}

    try:
        monkeypatch.setattr(FriendService, "send_request", lambda c, t, db: {"success": True, "message": "ok"})
        monkeypatch.setattr(FriendService, "accept_request", lambda r, c, db: {"success": True, "message": "ok"})
        monkeypatch.setattr(FriendService, "reject_request", lambda r, c, db: {"success": True, "message": "ok"})
        monkeypatch.setattr(FriendService, "cancel_sent_request", lambda t, c, db: {"success": True, "message": "ok"})
        monkeypatch.setattr(FriendService, "unfriend", lambda t, c, db: {"success": True, "message": "ok"})
        monkeypatch.setattr(FriendService, "get_pending_requests", lambda c, db: [])
        monkeypatch.setattr(FriendService, "get_friends_list", lambda c, db, s=None: [])
        monkeypatch.setattr(FriendService, "get_suggestions", lambda c, db, l=20: [])
        monkeypatch.setattr(FriendService, "get_friendship_status", lambda c, t, db: {"status": "none", "target_user_id": t, "request_id": None})
        monkeypatch.setattr(FriendService, "get_following_ids", lambda c, db: ["u2"])
        monkeypatch.setattr(FriendService, "get_follower_ids", lambda c, db: ["u3"])
        monkeypatch.setattr(FriendService, "follow_user", lambda c, t, db: {"success": True, "message": "ok", "data": {"is_following": True}})
        monkeypatch.setattr(FriendService, "unfollow_user", lambda c, t, db: {"success": True, "message": "ok", "data": {"is_following": False}})
        monkeypatch.setattr(FriendService, "get_follow_status", lambda c, t, db: {"target_user_id": t, "is_following": True, "followers_count": 1, "following_count": 1})

        with TestClient(app) as client:
            assert client.post("/api/friends/request/u2", headers=hdr).status_code == 200
            assert client.post("/api/friends/accept/1", headers=hdr).status_code == 200
            assert client.post("/api/friends/reject/1", headers=hdr).status_code == 200
            assert client.delete("/api/friends/cancel/u2", headers=hdr).status_code == 200
            assert client.delete("/api/friends/u2", headers=hdr).status_code == 200
            assert client.get("/api/friends/requests", headers=hdr).status_code == 200
            assert client.get("/api/friends/list", headers=hdr).status_code == 200
            assert client.get("/api/friends/suggestions", headers=hdr).status_code == 200
            assert client.get("/api/friends/status/u2", headers=hdr).status_code == 200
            assert client.get("/api/friends/following", headers=hdr).json() == ["u2"]
            assert client.get("/api/friends/followers", headers=hdr).json() == ["u3"]
            assert client.post("/api/friends/follow/u2", headers=hdr).status_code == 200
            assert client.delete("/api/friends/follow/u2", headers=hdr).status_code == 200
            assert client.get("/api/friends/follow-status/u2", headers=hdr).json()["is_following"] is True
    finally:
        app.dependency_overrides.clear()
