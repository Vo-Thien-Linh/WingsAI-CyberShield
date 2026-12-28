"""Unit tests for Auth schemas, AuthService, and /api/auth routes (`app/schemas/auth.py`, `app/services/auth_service.py`, `app/routes/auth.py`)."""

import types
from datetime import datetime, timedelta
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

pytestmark = pytest.mark.unit

from main import app
from app.database import get_db
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
    VerifyResetOtpRequest,
)
from app.services import auth_service
from app.services.auth_service import AuthService, normalize_phone_vn, seed_default_users
from app.utils.security import create_access_token, hash_password
from tests.unit_mock_helpers import mock_query, mock_seq_db, mock_user


def test_auth_schemas_validation_unit():
    req = RegisterRequest(
        full_name="Test User",
        email="TEST@Example.com",
        phone="+84912345678",
        password="Password123",
        confirm_password="Password123",
    )
    assert req.email == "test@example.com"

    for bad in [
        dict(full_name="A", email="a@b.com", phone="0912345678", password="Password123", confirm_password="Password123"),
        dict(full_name="An", email="a@b.com", phone="0912345678", password="Password123", confirm_password="Password123"),       # BVA min - 1 (len=2)
        dict(full_name="A" * 31, email="a@b.com", phone="0912345678", password="Password123", confirm_password="Password123"), # BVA max + 1 (len=31)
        dict(full_name=" ", email="a@b.com", phone="0912345678", password="Password123!", confirm_password="Password123!"),
        dict(full_name="Abc", email=" ", phone="0912345678", password="Password123!", confirm_password="Password123!"),
        dict(full_name="Valid", email="bad", phone="0912345678", password="Password123", confirm_password="Password123"),
        dict(full_name="Abc", email="a@b.com", phone=" ", password="Password123!", confirm_password="Password123!"),
        dict(full_name="Valid", email="a@b.com", phone="12", password="Password123", confirm_password="Password123"),
        dict(full_name="Abc", email="a@b.com", phone="+84912345678", password=" ", confirm_password=" "),
        dict(full_name="Valid", email="a@b.com", phone="0912345678", password="short", confirm_password="short"),
        dict(full_name="Valid", email="a@b.com", phone="0912345678", password="Pass12a", confirm_password="Pass12a"),          # BVA password min - 1 (len=7)
        dict(full_name="Valid", email="a@b.com", phone="0912345678", password="alllower1", confirm_password="alllower1"),
        dict(full_name="Valid", email="a@b.com", phone="0912345678", password="ALLUPPER1", confirm_password="ALLUPPER1"),
        dict(full_name="Valid", email="a@b.com", phone="0912345678", password="NoDigits!", confirm_password="NoDigits!"),
        dict(full_name="Valid", email="a@b.com", phone="0912345678", password="Password123", confirm_password="Other123"),
    ]:
        with pytest.raises(ValidationError):
            RegisterRequest(**bad)

    # BVA valid boundaries: full_name [3, 30] (len=3, 4, 29, 30) and password >= 8 (len=8)
    for valid_name, valid_pwd in [("Anh", "Pass12ab"), ("Minh", "Pass12ab"), ("A" * 29, "Pass12ab"), ("A" * 30, "Pass12ab")]:
        bva_req = RegisterRequest(
            full_name=valid_name,
            email="bva@example.com",
            phone="0912345678",
            password=valid_pwd,
            confirm_password=valid_pwd,
        )
        assert bva_req.full_name == valid_name

    VerifyEmailRequest(email="a@b.com", otp="123456")
    ResendOtpRequest(email="a@b.com")
    ForgotPasswordRequest(identifier="a@b.com")
    VerifyResetOtpRequest(identifier="a@b.com", otp="123456")
    ResetPasswordRequest(identifier="a@b.com", otp="123456", new_password="Password123", confirm_password="Password123")
    LoginRequest(identifier="a@b.com", password="Password123")

    for bad_rst in [
        {"email": " ", "otp": "123456", "new_password": "Password123!", "confirm_password": "Password123!"},
        {"email": "a@b.com", "otp": "123456", "new_password": "short", "confirm_password": "short"},
        {"email": "a@b.com", "otp": "123456", "new_password": "alllowercase1", "confirm_password": "alllowercase1"},
        {"email": "a@b.com", "otp": "123456", "new_password": "ALLUPPERCASE1", "confirm_password": "ALLUPPERCASE1"},
        {"email": "a@b.com", "otp": "123456", "new_password": "NoDigitsHere", "confirm_password": "NoDigitsHere"},
        {"email": "a@b.com", "otp": "123456", "new_password": "Password123!", "confirm_password": "Mismatch123!"},
    ]:
        with pytest.raises(ValidationError):
            ResetPasswordRequest(**bad_rst)


def test_auth_service_flows_and_guards_unit(monkeypatch):
    now = datetime.utcnow()
    assert normalize_phone_vn("+84912345678") == "0912345678"
    assert normalize_phone_vn("84912345678") == "0912345678"
    assert normalize_phone_vn("") == ""

    monkeypatch.setattr(auth_service, "send_otp_email", lambda *a, **kw: True)

    # seed_default_users on empty db & error rollback
    db = MagicMock()
    db.query.return_value = mock_query(count_val=0)
    seed_default_users(db)
    assert db.add_all.called

    db_err = MagicMock()
    db_err.query.side_effect = RuntimeError("db fail")
    seed_default_users(db_err)
    assert db_err.rollback.called

    # register success & duplicate
    db_reg = MagicMock()
    db_reg.query.return_value = mock_query(first_val=None)
    reg_req = RegisterRequest(full_name="Unit User", email="unit@example.com", phone="0912345678", password="Password123", confirm_password="Password123")
    assert AuthService.register(reg_req, db_reg)["email"] == "unit@example.com"

    db_dup = MagicMock()
    db_dup.query.return_value = mock_query(first_val=types.SimpleNamespace(email="unit@example.com", phone="0912345678"))
    with pytest.raises(HTTPException) as exc:
        AuthService.register(reg_req, db_dup)
    assert exc.value.status_code == 400

    # verify_email / login / sanctions / forgot / verify_reset / reset_password
    user_obj = types.SimpleNamespace(
        id="u1", username="u1", email="unit@example.com", phone="0912345678",
        full_name="Unit User", password_hash=hash_password("Password123"),
        role="USER", status="active", is_verified=False,
        cooldown_until=None, cooldown_reason=None, cooldown_violation_text=None,
        banned_until=None, ban_reason=None, avatar_url=None, cover_url=None, bio=None,
        created_at=now,
    )
    otp_obj = types.SimpleNamespace(id="o1", email="unit@example.com", code="123456", type="email_verification", is_used=False, expires_at=now + timedelta(minutes=5))

    db_ver = MagicMock()
    db_ver.query.side_effect = [mock_query(first_val=otp_obj), mock_query(first_val=user_obj)]
    assert "message" in AuthService.verify_email("unit@example.com", "123456", db_ver)
    assert user_obj.is_verified is True

    db_login = MagicMock()
    db_login.query.return_value = mock_query(first_val=user_obj)
    assert AuthService.login(LoginRequest(identifier="unit@example.com", password="Password123"), db_login).access_token

    # Active ban 403 & expired cooldown auto-unlock
    user_obj.status = "banned"
    user_obj.banned_until = now + timedelta(hours=1)
    with pytest.raises(HTTPException) as ban_exc:
        AuthService.login(LoginRequest(identifier="unit@example.com", password="Password123"), db_login)
    assert ban_exc.value.status_code == 403

    user_obj.status = "cooldown"
    user_obj.cooldown_until = now - timedelta(minutes=1)
    assert AuthService.login(LoginRequest(identifier="unit@example.com", password="Password123"), db_login).access_token
    assert user_obj.status == "active"

    # Forgot / verify_reset / reset happy paths
    db_fp = MagicMock()
    db_fp.query.return_value = mock_query(first_val=user_obj)
    assert "message" in AuthService.forgot_password("unit@example.com", db_fp)

    reset_otp = types.SimpleNamespace(email="unit@example.com", code="654321", type="password_reset", is_used=False, expires_at=now + timedelta(minutes=5))
    db_rst = MagicMock()
    db_rst.query.side_effect = [mock_query(first_val=user_obj), mock_query(first_val=reset_otp)]
    assert "message" in AuthService.verify_reset_otp("unit@example.com", "654321", db_rst)

    db_rst2 = MagicMock()
    db_rst2.query.side_effect = [mock_query(first_val=user_obj), mock_query(first_val=reset_otp)]
    assert "message" in AuthService.reset_password("unit@example.com", "654321", "NewPass123", db_rst2)

    # Error branches & expired temp ban auto-unlock & resend OTP
    u1 = mock_user("u1", "Alice")
    for fn in [
        lambda: AuthService.register(RegisterRequest(full_name="Unit User", email="u1@example.com", phone="0912345678", password="Password123!", confirm_password="Password123!"), mock_seq_db(mock_query(first_val=u1))),
        lambda: AuthService.verify_email("u1@example.com", "000000", mock_seq_db(mock_query(first_val=None))),
        lambda: AuthService.forgot_password("missing@example.com", mock_seq_db(mock_query(first_val=None))),
        lambda: AuthService.verify_reset_otp("u1@example.com", "000000", mock_seq_db(mock_query(first_val=None))),
        lambda: AuthService.reset_password("missing@example.com", "000000", "NewPass123!", mock_seq_db(mock_query(first_val=None))),
        lambda: AuthService.resend_verification_otp("missing@example.com", mock_seq_db(mock_query(first_val=None))),
    ]:
        with pytest.raises(HTTPException):
            fn()

    u_bad = types.SimpleNamespace(**{**mock_user("u9", "U9").__dict__, "password_hash": hash_password("Correct123!"), "is_verified": False, "is_active": True, "status": "active", "banned_until": None, "phone": "0900000009", "created_at": now})
    with pytest.raises(HTTPException):
        AuthService.login(LoginRequest(identifier="u9", password="WrongPass123!"), mock_seq_db(mock_query(first_val=u_bad)))
    assert AuthService.login(LoginRequest(identifier="u9", password="Correct123!"), mock_seq_db(mock_query(first_val=u_bad))).access_token

    u_unban = types.SimpleNamespace(**{**u_bad.__dict__, "is_verified": True, "status": "banned", "banned_until": now - timedelta(hours=1), "ban_reason": "old"})
    assert AuthService.login(LoginRequest(identifier="u9", password="Correct123!"), mock_seq_db(mock_query(first_val=u_unban))).access_token

    u_ver = types.SimpleNamespace(id="u12", email="u12@example.com", is_verified=True)
    assert "message" in AuthService.resend_verification_otp("u12@example.com", mock_seq_db(mock_query(first_val=u_ver)))

    u_unver = types.SimpleNamespace(id="u13", email="u13@example.com", full_name="U13", is_verified=False, password_hash="x")
    assert "email" in AuthService.resend_verification_otp("u13@example.com", mock_seq_db(mock_query(first_val=u_unver)))
    otp_rst = types.SimpleNamespace(email="u13@example.com", code="654321", type="password_reset", is_used=False, expires_at=now + timedelta(minutes=5))
    assert "message" in AuthService.reset_password("u13@example.com", "654321", "NewPass123!", mock_seq_db(mock_query(first_val=otp_rst), mock_query(first_val=u_unver)))


def test_auth_routes_unit(monkeypatch):
    fake_db = MagicMock()
    fake_user = types.SimpleNamespace(
        id="u1", username="u1", email="u1@e.com", phone="091", full_name="U1",
        avatar_url=None, cover_url=None, bio=None, role="USER", status="cooldown",
        cooldown_until=datetime.utcnow() - timedelta(minutes=1),
        cooldown_reason=None, cooldown_violation_text=None,
        is_verified=True, created_at=datetime.utcnow(),
    )
    fake_db.query.return_value = mock_query(first_val=fake_user, all_val=[])

    app.dependency_overrides[get_db] = lambda: fake_db
    tok = create_access_token({"sub": "u1"})
    hdr = {"Authorization": f"Bearer {tok}"}

    try:
        monkeypatch.setattr(AuthService, "register", lambda req, db: {"id": "u1"})
        monkeypatch.setattr(AuthService, "verify_email", lambda e, o, db: {"message": "ok"})
        monkeypatch.setattr(AuthService, "resend_verification_otp", lambda e, db: {"message": "ok"})
        monkeypatch.setattr(AuthService, "forgot_password", lambda i, db: {"message": "ok"})
        monkeypatch.setattr(AuthService, "verify_reset_otp", lambda i, o, db: {"message": "ok"})
        monkeypatch.setattr(AuthService, "reset_password", lambda **kw: {"message": "ok"})
        monkeypatch.setattr(AuthService, "login", lambda req, db: {"access_token": tok, "token_type": "bearer", "message": "ok", "user": {"id": "u1", "username": "u1", "email": "u1@e.com", "full_name": "U1", "role": "USER", "status": "active"}})
        monkeypatch.setattr(AuthService, "get_user_by_id", lambda uid, db: fake_user if uid == "u1" else None)

        with TestClient(app) as client:
            assert client.get("/").status_code == 200
            assert client.get("/health").status_code == 200
            assert client.post("/api/auth/register", json={"full_name": "Test", "email": "t@e.com", "phone": "0912345678", "password": "Password123", "confirm_password": "Password123", "terms_accepted": True}).status_code == 200
            assert client.post("/api/auth/verify-email", json={"email": "t@e.com", "otp": "123456"}).status_code == 200
            assert client.post("/api/auth/resend-verification-otp", json={"email": "t@e.com"}).status_code == 200
            assert client.post("/api/auth/forgot-password", json={"identifier": "t@e.com"}).status_code == 200
            assert client.post("/api/auth/verify-reset-otp", json={"identifier": "t@e.com", "otp": "123456"}).status_code == 200
            assert client.post("/api/auth/reset-password", json={"identifier": "t@e.com", "otp": "123456", "new_password": "Password123", "confirm_password": "Password123"}).status_code == 200
            assert client.post("/api/auth/login", json={"identifier": "t@e.com", "password": "Password123"}).status_code == 200
            assert client.post("/api/auth/logout").status_code == 200
            assert client.get("/api/auth/me", headers=hdr).status_code == 200
            assert client.get("/api/auth/demo-accounts").status_code == 200
    finally:
        app.dependency_overrides.clear()
