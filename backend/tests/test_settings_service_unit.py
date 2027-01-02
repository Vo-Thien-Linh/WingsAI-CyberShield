"""Unit tests for Settings schemas, SettingsService, and /api/settings routes (`app/schemas/settings.py`, `app/services/settings_service.py`, `app/routes/settings.py`)."""

import types
from datetime import datetime
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

pytestmark = pytest.mark.unit

from main import app
from app.database import get_db
from app.schemas.settings import (
    AppearanceSettingsRequest,
    ChangePasswordRequest,
    NotificationSettingsRequest,
    PrivacySettingsRequest,
    SafetySettingsRequest,
    UpdateProfileRequest,
)
from app.services.settings_service import SettingsService
from app.utils.security import create_access_token, hash_password
from tests.unit_mock_helpers import mock_query, mock_seq_db, mock_user


def test_settings_schemas_and_service_unit():
    now = datetime.utcnow()
    u1 = types.SimpleNamespace(
        id="u1", username="u1", email="u1@e.com", phone="091", full_name="U1",
        password_hash=hash_password("Password123"), role="USER", status="active",
        avatar_url=None, cover_url=None, bio="b", workplace=None, job_title=None,
        location=None, hometown=None, education=None, high_school=None, relationship_status=None,
        two_factor_enabled=False, is_verified=True,
    )
    u2 = mock_user("u2", "Bob")
    s_obj = types.SimpleNamespace(
        user_id="u1", ai_shield_enabled=True, ai_sensitivity="standard",
        auto_hide_toxic_comments=True, filter_keywords="", block_strangers_messages=False,
        take_a_break_mode=False, post_default_privacy="public", who_can_send_friend_requests="everyone",
        who_can_message="everyone", show_email=False, show_phone=False,
        notify_likes=True, notify_comments=True, notify_friend_requests=True, notify_ai_warnings=True,
        notify_messages=True, notify_calls=True, sound_enabled=True, theme="light", language="vi", two_factor_enabled=False, updated_at=now,
    )

    # ChangePasswordRequest validators
    for bad_cp in [
        {"old_password": " ", "new_password": "Password123!", "confirm_password": "Password123!"},
        {"old_password": "OldPass123!", "new_password": "short", "confirm_password": "short"},
        {"old_password": "OldPass123!", "new_password": "alllowercase1", "confirm_password": "alllowercase1"},
        {"old_password": "OldPass123!", "new_password": "ALLUPPERCASE1", "confirm_password": "ALLUPPERCASE1"},
        {"old_password": "OldPass123!", "new_password": "NoDigitsHere", "confirm_password": "NoDigitsHere"},
        {"old_password": "OldPass123!", "new_password": "NewPass123!", "confirm_password": "Mismatch123!"},
        {"old_password": "OldPass123!", "new_password": "OldPass123!", "confirm_password": "OldPass123!"},
    ]:
        with pytest.raises(ValidationError):
            ChangePasswordRequest(**bad_cp)

    # Full settings, updates, 2FA, password change, duplicate phone guard
    db_s = MagicMock()
    db_s.query.side_effect = lambda model: mock_query(first_val=u1 if model.__name__ == "User" else s_obj)
    assert SettingsService.get_full_settings("u1", db_s).email == "u1@e.com"
    assert SettingsService.update_profile("u1", UpdateProfileRequest(full_name="U1 New"), db_s).full_name == "U1 New"
    assert SettingsService.update_safety("u1", SafetySettingsRequest(ai_shield_enabled=False, ai_sensitivity="high", auto_hide_toxic_comments=False, filter_keywords="bad", block_strangers_messages=True, take_a_break_mode=True), db_s).ai_sensitivity == "high"
    assert SettingsService.update_privacy("u1", PrivacySettingsRequest(post_default_privacy="friends", who_can_send_friend_requests="friends_of_friends", who_can_message="friends", show_email=False, show_phone=False), db_s).post_default_privacy == "friends"
    assert SettingsService.update_notifications("u1", NotificationSettingsRequest(notify_likes=False, notify_comments=False, notify_friend_requests=False, notify_ai_warnings=False, sound_enabled=False), db_s).notify_likes is False
    assert SettingsService.update_appearance("u1", AppearanceSettingsRequest(theme="dark", language="en"), db_s).theme == "dark"
    assert SettingsService.toggle_2fa("u1", db_s) is True
    SettingsService.change_password("u1", ChangePasswordRequest(old_password="Password123", new_password="NewPassword123", confirm_password="NewPassword123"), db_s)

    with pytest.raises(HTTPException):
        SettingsService.update_profile("u1", UpdateProfileRequest(phone="0911111111"), mock_seq_db(mock_query(first_val=u1), mock_query(first_val=u2)))
    SettingsService.update_profile(
        "u1",
        UpdateProfileRequest(
            full_name="Unit User", bio="B", location="L", hometown="H", education="E",
            high_school="HS", relationship_status="Single", avatar_url="a.png", cover_url="c.png", phone="0922222222",
        ),
        mock_seq_db(mock_query(first_val=u1), mock_query(first_val=None)),
    )

    # Block / unblock / list blocked users
    with pytest.raises(HTTPException):
        SettingsService.block_user("u1", "u1", db_s)
    assert SettingsService.block_user("u1", "u2", mock_seq_db(mock_query(first_val=u2), mock_query(first_val=None), mock_query(first_val=None))) is True
    blk_conv = types.SimpleNamespace(id=1, user1_id="u1", user2_id="u2", status="blocked", blocked_by="u1")
    assert SettingsService.unblock_user("u1", "u2", mock_seq_db(mock_query(first_val=blk_conv))) is True
    blk_fr = types.SimpleNamespace(id=1, requester_id="u1", addressee_id="u2", status="blocked", created_at=now)
    assert len(SettingsService.get_blocked_users("u1", mock_seq_db(mock_query(all_val=[blk_fr]), mock_query(first_val=u2)))) == 1


def test_settings_routes_unit(monkeypatch):
    fake_db = MagicMock()
    fake_user = mock_user("u1", "U1")
    app.dependency_overrides[get_db] = lambda: fake_db
    hdr = {"Authorization": f"Bearer {create_access_token({'sub': 'u1'})}"}

    try:
        monkeypatch.setattr(SettingsService, "get_full_settings", lambda u, db: {
            "user_id": "u1", "username": "u1", "full_name": "U1", "email": "u1@e.com",
            "ai_shield_enabled": True, "ai_sensitivity": "standard", "auto_hide_toxic_comments": True, "filter_keywords": "", "block_strangers_messages": False, "take_a_break_mode": False,
            "post_default_privacy": "public", "who_can_send_friend_requests": "everyone", "who_can_message": "everyone", "show_email": False, "show_phone": False,
            "notify_likes": True, "notify_comments": True, "notify_friend_requests": True, "notify_messages": True, "notify_ai_warnings": True, "sound_enabled": True,
            "theme": "light", "language": "vi", "two_factor_enabled": False,
        })
        monkeypatch.setattr(SettingsService, "update_profile", lambda u, r, db: fake_user)
        monkeypatch.setattr(SettingsService, "change_password", lambda u, r, db: True)
        monkeypatch.setattr(SettingsService, "update_safety", lambda u, r, db: types.SimpleNamespace(ai_shield_enabled=True, ai_sensitivity="high", auto_hide_toxic_comments=True, filter_keywords="", take_a_break_mode=False))
        monkeypatch.setattr(SettingsService, "update_privacy", lambda u, r, db: types.SimpleNamespace(post_default_privacy="public", who_can_send_friend_requests="everyone", who_can_message="everyone", show_email=False, show_phone=False))
        monkeypatch.setattr(SettingsService, "update_notifications", lambda u, r, db: types.SimpleNamespace(notify_likes=True))
        monkeypatch.setattr(SettingsService, "update_appearance", lambda u, r, db: types.SimpleNamespace(theme="dark", language="vi"))
        monkeypatch.setattr(SettingsService, "toggle_2fa", lambda u, db: True)
        monkeypatch.setattr(SettingsService, "get_blocked_users", lambda u, db: [])
        monkeypatch.setattr(SettingsService, "block_user", lambda u, t, db: True)
        monkeypatch.setattr(SettingsService, "unblock_user", lambda u, t, db: True)

        with TestClient(app) as client:
            assert client.get("/api/settings", headers=hdr).status_code == 200
            assert client.put("/api/settings/profile", headers=hdr, json={"full_name": "Nguyen"}).status_code == 200
            assert client.put("/api/settings/password", headers=hdr, json={"old_password": "Password123", "new_password": "NewPassword123", "confirm_password": "NewPassword123"}).status_code == 200
            assert client.put("/api/settings/safety", headers=hdr, json={"ai_sensitivity": "high"}).status_code == 200
            assert client.put("/api/settings/privacy", headers=hdr, json={"post_default_privacy": "public"}).status_code == 200
            assert client.put("/api/settings/notifications", headers=hdr, json={"notify_likes": True}).status_code == 200
            assert client.put("/api/settings/appearance", headers=hdr, json={"theme": "dark"}).status_code == 200
            assert client.post("/api/settings/2fa/toggle", headers=hdr).status_code == 200
            assert client.get("/api/settings/blocked-users", headers=hdr).status_code == 200
            assert client.post("/api/settings/block/u2", headers=hdr).status_code == 200
            assert client.delete("/api/settings/block/u2", headers=hdr).status_code == 200
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "update,schema,previous,changes",
    [
        (
            SettingsService.update_safety,
            SafetySettingsRequest,
            dict(ai_shield_enabled=True, ai_sensitivity="high", auto_hide_toxic_comments=True,
                 filter_keywords="spam", block_strangers_messages=True, take_a_break_mode=True),
            dict(ai_shield_enabled=False, filter_keywords=""),
        ),
        (
            SettingsService.update_privacy,
            PrivacySettingsRequest,
            dict(post_default_privacy="friends", who_can_send_friend_requests="friends_of_friends",
                 who_can_message="friends", show_email=True, show_phone=True),
            dict(show_phone=False),
        ),
        (
            SettingsService.update_notifications,
            NotificationSettingsRequest,
            dict(notify_likes=True, notify_comments=True, notify_friend_requests=False,
                 notify_ai_warnings=True, notify_messages=False, notify_calls=False, sound_enabled=True),
            dict(sound_enabled=False),
        ),
        (
            SettingsService.update_appearance,
            AppearanceSettingsRequest,
            dict(theme="dark", language="vi"),
            dict(language="en"),
        ),
        (
            SettingsService.update_profile,
            UpdateProfileRequest,
            dict(full_name="Alice", phone="0911111111", bio="About me", location="HCM",
                 hometown="HN", education="BK", high_school="THPT", relationship_status="Single",
                 avatar_url="https://example.com/avatar.png", cover_url="https://example.com/cover.png"),
            dict(bio="", phone="0911111111"),
        ),
    ],
)
def test_partial_settings_update_preserves_omitted_fields(update, schema, previous, changes):
    record = types.SimpleNamespace(**previous)
    db = mock_seq_db(mock_query(first_val=record))

    assert update("u1", schema(**changes), db) is record
    assert {key: getattr(record, key) for key in previous} == {**previous, **changes}
    db.query.assert_called_once()
    db.commit.assert_called_once_with()
    db.refresh.assert_called_once_with(record)


@pytest.mark.parametrize(
    "operation,args",
    [
        (SettingsService.get_full_settings, ()),
        (SettingsService.update_profile, (UpdateProfileRequest(full_name="Alice"),)),
        (
            SettingsService.change_password,
            (ChangePasswordRequest(old_password="Password123", new_password="NewPassword123",
                                   confirm_password="NewPassword123"),),
        ),
        (SettingsService.block_user, ("missing",)),
        (SettingsService.unblock_user, ("missing",)),
    ],
)
def test_missing_settings_resource_is_not_written(operation, args):
    db = mock_seq_db(mock_query(first_val=None))
    with pytest.raises(HTTPException) as exc:
        operation("u1", *args, db)

    assert exc.value.status_code == 404
    db.commit.assert_not_called()


def test_block_reuses_friendship_in_reverse_direction():
    friendship = types.SimpleNamespace(requester_id="u2", addressee_id="u1", status="accepted")
    target = mock_user("u2", "Bob")
    db = mock_seq_db(mock_query(first_val=target), mock_query(first_val=friendship))

    assert SettingsService.block_user("u1", "u2", db) is True
    assert vars(friendship) == dict(requester_id="u1", addressee_id="u2", status="blocked")
    db.add.assert_not_called()
    db.commit.assert_called_once_with()


def test_blocked_list_handles_missing_users_and_legacy_timestamps():
    first = types.SimpleNamespace(addressee_id="deleted", created_at=None)
    second = types.SimpleNamespace(addressee_id="u2", created_at=None)
    target = mock_user("u2", "Bob")
    db = mock_seq_db(mock_query(all_val=[first, second]), mock_query(first_val=None),
                     mock_query(first_val=target))

    blocked = SettingsService.get_blocked_users("u1", db)
    assert [(entry.id, entry.blocked_at) for entry in blocked] == [("u2", "Gần đây")]
