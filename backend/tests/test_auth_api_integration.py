import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from app.database import Base, get_db
from app.services import auth_service


@pytest.fixture(scope="function")
def client_and_db(monkeypatch):
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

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
        Base.metadata.drop_all(bind=engine)


def test_health_and_demo_accounts(client_and_db):
    client, _, _ = client_and_db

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
    }
    reg_res = client.post("/api/auth/register", json=register_payload)
    assert reg_res.status_code == 200, reg_res.text
    reg_body = reg_res.json()
    assert reg_body["success"] is True

    # Duplicate email must be rejected
    dup_res = client.post(
        "/api/auth/register",
        json={**register_payload, "full_name": "Another Name", "phone": "0912345671"},
    )
    assert dup_res.status_code in (400, 409)

    # Verify email if OTP was issued
    if sent_otps:
        otp_code = sent_otps[-1]["otp"]
        verify_res = client.post(
            "/api/auth/verify-email",
            json={"email": "nguyenvantest@example.com", "otp": otp_code},
        )
        assert verify_res.status_code == 200, verify_res.text
        assert verify_res.json()["success"] is True

    # Wrong password must fail
    bad_login = client.post(
        "/api/auth/login",
        json={"identifier": "nguyenvantest@example.com", "password": "WrongPassword1"},
    )
    assert bad_login.status_code in (400, 401)

    # Valid login returns Bearer JWT
    login_res = client.post(
        "/api/auth/login",
        json={"identifier": "nguyenvantest@example.com", "password": "Password123"},
    )
    assert login_res.status_code == 200, login_res.text
    token_data = login_res.json()
    assert token_data["access_token"]
    assert token_data["user"]["email"] == "nguyenvantest@example.com"

    # /me without token -> 401
    unauth_me = client.get("/api/auth/me")
    assert unauth_me.status_code == 401

    # /me with invalid token -> 401
    invalid_me = client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"})
    assert invalid_me.status_code == 401

    # /me with valid token -> 200 and matches registered user
    me_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert me_res.status_code == 200, me_res.text
    assert me_res.json()["email"] == "nguyenvantest@example.com"
    assert me_res.json()["full_name"] == "Nguyen Van Test"

    # /logout -> 200
    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200
    assert logout_res.json()["success"] is True
