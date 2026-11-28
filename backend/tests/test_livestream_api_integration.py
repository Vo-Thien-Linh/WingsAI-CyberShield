import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from app.database import Base, get_db
from app.models.user import User
from app.utils.security import hash_password, create_access_token


@pytest.fixture(scope="function")
def client_and_users():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    streamer_id = "11111111-aaaa-1111-1111-111111111111"
    viewer_id = "22222222-bbbb-2222-2222-222222222222"

    db = TestingSessionLocal()
    streamer = User(
        id=streamer_id,
        username="streamer_one",
        email="streamer@example.com",
        phone="0944444444",
        full_name="Streamer One",
        password_hash=hash_password("Password123"),
        role="USER",
        status="active",
        is_verified=True,
    )
    viewer = User(
        id=viewer_id,
        username="viewer_one",
        email="viewer@example.com",
        phone="0955555555",
        full_name="Viewer One",
        password_hash=hash_password("Password123"),
        role="USER",
        status="active",
        is_verified=True,
    )
    db.add_all([streamer, viewer])
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    streamer_token = create_access_token({"sub": streamer_id})
    viewer_token = create_access_token({"sub": viewer_id})
    try:
        with TestClient(app) as client:
            yield client, streamer_id, streamer_token, viewer_token
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)


def test_livestream_create_list_detail_and_end_lifecycle(client_and_users):
    client, streamer_id, streamer_token, viewer_token = client_and_users
    streamer_headers = {"Authorization": f"Bearer {streamer_token}"}
    viewer_headers = {"Authorization": f"Bearer {viewer_token}"}

    # Unauthenticated creation rejected
    unauth = client.post(
        "/api/livestreams",
        json={"title": "Live Test", "description": "Mô tả", "category": "Trò chuyện"},
    )
    assert unauth.status_code == 401

    # Streamer creates live session
    create_res = client.post(
        "/api/livestreams",
        headers=streamer_headers,
        json={
            "title": "Hỏi đáp an toàn mạng",
            "description": "Phiên livestream kiểm thử tích hợp",
            "category": "Giáo dục",
        },
    )
    assert create_res.status_code == 200, create_res.text
    created = create_res.json()
    session_id = created["id"]
    assert created["streamer_id"] == streamer_id
    assert created["status"].upper() == "LIVE"

    # Active livestreams list includes the new session
    list_res = client.get("/api/livestreams")
    assert list_res.status_code == 200, list_res.text
    active_ids = [s["id"] for s in list_res.json()]
    assert session_id in active_ids

    # Detail endpoint returns the session
    detail_res = client.get(f"/api/livestreams/{session_id}")
    assert detail_res.status_code == 200, detail_res.text
    assert detail_res.json()["title"] == "Hỏi đáp an toàn mạng"

    # Viewer cannot end someone else's livestream
    forbidden_end = client.post(f"/api/livestreams/{session_id}/end", headers=viewer_headers)
    assert forbidden_end.status_code in (400, 403)

    # Streamer ends the livestream
    end_res = client.post(f"/api/livestreams/{session_id}/end", headers=streamer_headers)
    assert end_res.status_code == 200, end_res.text
    assert end_res.json()["status"].upper() == "ENDED"

    # Ended session is no longer in active list
    after_list = client.get("/api/livestreams")
    assert after_list.status_code == 200
    assert session_id not in [s["id"] for s in after_list.json()]
