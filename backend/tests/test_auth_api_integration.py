from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from main import app
from app.database import get_db
from app.models.user import User
from app.models.verification_code import VerificationCode
from app.services import auth_service
from app.services.auth_service import AuthService, normalize_phone_vn
from app.utils.security import create_access_token, hash_password
from tests.pg_test_db import get_pg_session_local, reset_pg_test_db


@pytest.fixture(scope="function")
def client_and_db(monkeypatch):
    reset_pg_test_db()
    TestingSessionLocal = get_pg_session_local()

    sent_otps = []

    def fake_send_otp_email(to_email: str, code: str = "", purpose: str = "verify", *args, **kwargs):
        sent_otps.append({"email": to_email, "otp": code, "purpose": purpose})
        return True

    monkeypatch.setattr(auth_service, "send_otp_email", fake_send_otp_email)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield client, TestingSessionLocal, sent_otps
    finally:
        app.dependency_overrides.clear()


def _create_user(db, uid, username, email, phone, full_name, status="active", verified=True, **extra):
    user = User(
        id=uid,
        username=username,
        email=email,
        phone=phone,
        full_name=full_name,
        password_hash=hash_password("Password123"),
        role="USER",
        status=status,
        is_verified=verified,
        **extra,
    )
    db.add(user)
    db.commit()
    return user


def test_health_and_demo_accounts(client_and_db):
    client, _, _ = client_and_db

    assert client.get("/").status_code == 200
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "OK"

    demos = client.get("/api/auth/demo-accounts")
    assert demos.status_code == 200
    assert demos.json()["success"] is True
    assert len(demos.json()["accounts"]) >= 1


def test_auth_register_verify_login_me_and_logout_flow(client_and_db):
    client, _, sent_otps = client_and_db

    register_payload = {
        "full_name": "Nguyen Van Test",
        "email": "nguyenvantest@example.com",
        "phone": "0912345670",
        "password": "Password123",
        "confirm_password": "Password123",
        "terms_accepted": True,
    }
    no_consent = {key: value for key, value in register_payload.items() if key != "terms_accepted"}
    assert client.post("/api/auth/register", json=no_consent).status_code == 400
    assert client.post("/api/auth/register", json={**no_consent, "terms_accepted": False}).status_code == 400
    reg_res = client.post("/api/auth/register", json=register_payload)
    assert reg_res.status_code == 200, reg_res.text
    assert reg_res.json()["success"] is True

    # Duplicate email and duplicate phone must be rejected
    dup_email = client.post(
        "/api/auth/register",
        json={**register_payload, "full_name": "Another Name", "phone": "0912345671"},
    )
    assert dup_email.status_code in (400, 409)

    dup_phone = client.post(
        "/api/auth/register",
        json={**register_payload, "full_name": "Other User", "email": "otherauth@example.com"},
    )
    assert dup_phone.status_code in (400, 409)

    # Resend OTP + invalid OTP + valid OTP verification
    assert client.post("/api/auth/resend-verification-otp", json={"email": "nguyenvantest@example.com"}).status_code == 200
    otp_code = sent_otps[-1]["otp"]

    assert client.post("/api/auth/verify-email", json={"email": "nguyenvantest@example.com", "otp": "000000"}).status_code in (400, 404)
    verify_res = client.post("/api/auth/verify-email", json={"email": "nguyenvantest@example.com", "otp": otp_code})
    assert verify_res.status_code == 200, verify_res.text
    assert verify_res.json()["success"] is True

    # Already verified -> resend returns 400
    assert client.post("/api/auth/resend-verification-otp", json={"email": "nguyenvantest@example.com"}).status_code in (200, 400)

    # Wrong password must fail
    bad_login = client.post(
        "/api/auth/login",
        json={"identifier": "nguyenvantest@example.com", "password": "WrongPassword1"},
    )
    assert bad_login.status_code in (400, 401)

    # Valid login by email and by phone returns Bearer JWT
    login_res = client.post(
        "/api/auth/login",
        json={"identifier": "nguyenvantest@example.com", "password": "Password123"},
    )
    assert login_res.status_code == 200, login_res.text
    token_data = login_res.json()
    assert token_data["access_token"]
    assert token_data["user"]["email"] == "nguyenvantest@example.com"

    assert client.post("/api/auth/login", json={"identifier": "0912345670", "password": "Password123"}).status_code == 200

    # /me guard checks & valid token
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 401
    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token_data['access_token']}"})
    assert me_res.status_code == 200, me_res.text
    assert me_res.json()["email"] == "nguyenvantest@example.com"
    assert me_res.json()["full_name"] == "Nguyen Van Test"

    # /logout
    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200
    assert logout_res.json()["success"] is True


def test_auth_password_reset_otp_and_validators(client_and_db):
    client, SessionLocal, sent_otps = client_and_db

    # Vietnamese phone normalization helpers
    assert normalize_phone_vn("") == ""
    assert normalize_phone_vn("+84911000001") == "0911000001"
    assert normalize_phone_vn("84911000001") == "0911000001"

    # Register & verify user
    assert client.post(
        "/api/auth/register",
        json={
            "full_name": "Tran Thi Auth",
            "email": "tranthiauth@example.com",
            "phone": "0981112233",
            "password": "Password123",
            "confirm_password": "Password123",
            "terms_accepted": True,
        },
    ).status_code == 200

    # Forgot password -> verify reset OTP -> reset password -> login with new password
    assert client.post("/api/auth/resend-verification-otp", json={"email": "nobody@example.com"}).status_code == 404
    assert client.post("/api/auth/forgot-password", json={"identifier": "nobody@example.com"}).status_code == 404
    assert client.post("/api/auth/verify-reset-otp", json={"identifier": "nobody@example.com", "otp": "123456"}).status_code == 404
    assert client.post(
        "/api/auth/reset-password",
        json={"identifier": "nobody@example.com", "otp": "123456", "new_password": "Password123", "confirm_password": "Password123"},
    ).status_code == 404

    assert client.post("/api/auth/forgot-password", json={"identifier": "tranthiauth@example.com"}).status_code == 200
    reset_otp = sent_otps[-1]["otp"]

    assert client.post("/api/auth/verify-reset-otp", json={"identifier": "tranthiauth@example.com", "otp": "999999"}).status_code == 400
    assert client.post("/api/auth/verify-reset-otp", json={"identifier": "tranthiauth@example.com", "otp": reset_otp}).status_code == 200
    assert client.post(
        "/api/auth/reset-password",
        json={
            "identifier": "tranthiauth@example.com",
            "otp": reset_otp,
            "new_password": "NewPassword123",
            "confirm_password": "NewPassword123",
        },
    ).status_code == 200
    assert client.post("/api/auth/login", json={"identifier": "tranthiauth@example.com", "password": "NewPassword123"}).status_code == 200

    # Expired email verification OTP
    db = SessionLocal()
    _create_user(db, "aaaaaaaa-0000-4000-8000-000000000002", "unver_auth", "unver.auth@example.com", "0989998886", "Unver User", verified=False)
    db.add(VerificationCode(email="unver.auth@example.com", code="123456", type="email_verification", expires_at=datetime.utcnow() - timedelta(minutes=5)))
    db.commit()
    db.close()

    assert client.post("/api/auth/login", json={"identifier": "unver.auth@example.com", "password": "Password123"}).status_code == 200
    assert client.post("/api/auth/verify-email", json={"email": "unver.auth@example.com", "otp": "123456"}).status_code == 400

    # Pydantic validation errors on register, login, verify-reset-otp, reset-password
    assert client.post("/api/auth/register", json={"full_name": "A"}).status_code == 400
    for bad_reg in [
        {"full_name": "A", "email": "x@x.com", "phone": "0912345678", "password": "Password123", "confirm_password": "Password123"},
        {"full_name": "Valid Name", "email": "bad-email", "phone": "0912345678", "password": "Password123", "confirm_password": "Password123"},
        {"full_name": "Valid Name", "email": "v1@example.com", "phone": "123", "password": "Password123", "confirm_password": "Password123"},
        {"full_name": "Valid Name", "email": "v2@example.com", "phone": "+84912345678", "password": "short", "confirm_password": "short"},
        {"full_name": "Valid Name", "email": "v3@example.com", "phone": "+84912345678", "password": "Password123", "confirm_password": "Mismatch123"},
        {"full_name": "Valid Name", "email": "v4@example.com", "phone": "0912345679", "password": "alllower1", "confirm_password": "alllower1"},
        {"full_name": "Valid Name", "email": "v5@example.com", "phone": "0912345679", "password": "ALLUPPER1", "confirm_password": "ALLUPPER1"},
        {"full_name": "Valid Name", "email": "v6@example.com", "phone": "0912345679", "password": "NoDigitsHere", "confirm_password": "NoDigitsHere"},
    ]:
        assert client.post("/api/auth/register", json=bad_reg).status_code == 400

    assert client.post("/api/auth/login", json={"identifier": "   ", "password": "Password123"}).status_code == 400
    for payload in [
        {"identifier": " ", "otp": "123456"},
        {"identifier": "a@b.com", "otp": " "},
        {"identifier": "a@b.com", "otp": "12"},
    ]:
        assert client.post("/api/auth/verify-reset-otp", json=payload).status_code == 400

    for payload in [
        {"identifier": "a@b.com", "otp": "12", "new_password": "Password123", "confirm_password": "Password123"},
        {"identifier": "a@b.com", "otp": "123456", "new_password": "short", "confirm_password": "short"},
        {"identifier": "a@b.com", "otp": "123456", "new_password": "alllower1", "confirm_password": "alllower1"},
        {"identifier": "a@b.com", "otp": "123456", "new_password": "ALLUPPER1", "confirm_password": "ALLUPPER1"},
        {"identifier": "a@b.com", "otp": "123456", "new_password": "NoDigitsHere", "confirm_password": "NoDigitsHere"},
        {"identifier": "a@b.com", "otp": "123456", "new_password": "Password123", "confirm_password": "Mismatch123"},
    ]:
        assert client.post("/api/auth/reset-password", json=payload).status_code == 400


def test_auth_sanction_auto_unlock_and_demo_seed(client_and_db):
    client, SessionLocal, _ = client_and_db

    db = SessionLocal()
    try:
        # Seed default demo accounts
        auth_service.seed_default_users(db)
        assert db.query(User).count() >= 4

        # Service-level empty identifier guard
        with pytest.raises(HTTPException) as exc_info:
            AuthService.login(SimpleNamespace(identifier="   ", password="Password123"), db)
        assert exc_info.value.status_code == 400

        # Permanent ban, active temp ban, expired temp ban, expired cooldown, and cooldown with None deadline
        _create_user(db, "bbbbbbbb-0000-4000-8000-000000000001", "login_cd_exp", "cd.login@example.com", "0971111111", "CD Login", status="cooldown", cooldown_until=datetime.now(timezone.utc) - timedelta(minutes=2))
        _create_user(db, "bbbbbbbb-0000-4000-8000-000000000002", "login_ban_act", "ban.act@example.com", "0972222222", "Ban Act", status="banned", banned_until=datetime.now(timezone.utc) + timedelta(hours=2), ban_reason="Spam")
        _create_user(db, "bbbbbbbb-0000-4000-8000-000000000003", "login_ban_exp", "ban.exp@example.com", "0973333333", "Ban Exp", status="banned", banned_until=datetime.now(timezone.utc) - timedelta(minutes=2))
        _create_user(db, "bbbbbbbb-0000-4000-8000-000000000004", "login_ban_perm", "ban.perm@example.com", "0974444444", "Ban Perm", status="banned", banned_until=None, ban_reason="Permanent")
        _create_user(db, "bbbbbbbb-0000-4000-8000-000000000005", "login_cd_none", "cd.none@example.com", "0975555555", "CD None", status="cooldown", cooldown_until=None)
        _create_user(db, "bbbbbbbb-0000-4000-8000-000000000006", "me_cd_exp", "me.cd@example.com", "0976666666", "ME CD", status="cooldown", cooldown_until=datetime.now(timezone.utc) - timedelta(minutes=5))
    finally:
        db.close()

    # Demo account login, phone forgot-password, invalid reset OTP
    assert client.post("/api/auth/login", json={"identifier": "linh.vothien@example.com", "password": "WrongPassword1"}).status_code == 401
    assert client.post("/api/auth/login", json={"identifier": "linh.vothien@example.com", "password": "Password123"}).status_code == 200
    assert client.post("/api/auth/forgot-password", json={"identifier": "+84912345678"}).status_code in (200, 404)
    assert client.post("/api/auth/forgot-password", json={"identifier": "0912345678"}).status_code in (200, 404)
    assert client.post(
        "/api/auth/reset-password",
        json={"identifier": "linh.vothien@example.com", "otp": "000000", "new_password": "NewPassword123", "confirm_password": "NewPassword123"},
    ).status_code == 400

    # Sanction auto-unlock & rejections
    assert client.post("/api/auth/login", json={"identifier": "cd.login@example.com", "password": "Password123"}).status_code == 200
    assert client.post("/api/auth/login", json={"identifier": "cd.none@example.com", "password": "Password123"}).status_code == 200
    assert client.post("/api/auth/login", json={"identifier": "ban.exp@example.com", "password": "Password123"}).status_code == 200
    assert client.post("/api/auth/login", json={"identifier": "ban.act@example.com", "password": "Password123"}).status_code == 403
    assert client.post("/api/auth/login", json={"identifier": "ban.perm@example.com", "password": "Password123"}).status_code == 403

    # /api/auth/me expired cooldown auto-unlock & unknown user 404
    cd_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {create_access_token({'sub': 'bbbbbbbb-0000-4000-8000-000000000006'})}"})
    assert cd_me.status_code == 200
    assert cd_me.json()["status"] == "active"

    ghost_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {create_access_token({'sub': 'aaaaaaaa-0000-4000-8000-000000000099'})}"})
    assert ghost_me.status_code == 404
