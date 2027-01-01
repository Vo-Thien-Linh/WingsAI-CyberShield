from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.models.user import User
from app.models.verification_code import VerificationCode  # register table metadata
from app.routes.auth import router
from app.services import auth_service


def test_registration_requires_and_records_terms(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine)
    app = FastAPI()
    app.include_router(router, prefix="/api")

    def test_db():
        with session_factory() as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    monkeypatch.setattr(auth_service, "send_otp_email", lambda *args, **kwargs: True)
    payload = {
        "full_name": "Terms Test", "email": "terms@example.com", "phone": "0912345678",
        "password": "Password123", "confirm_password": "Password123",
    }
    try:
        with TestClient(app) as client:
            assert client.post("/api/auth/register", json=payload).status_code == 400
            assert client.post("/api/auth/register", json={**payload, "terms_accepted": False}).status_code == 400
            assert client.post("/api/auth/register", json={**payload, "terms_accepted": True}).status_code == 200
        with session_factory() as db:
            user = db.query(User).filter_by(email=payload["email"]).one()
            assert user.terms_version == "1.0"
            assert user.terms_accepted_at is not None
    finally:
        engine.dispose()
