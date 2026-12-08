from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

import main
from app.utils.security import create_access_token

pytestmark = pytest.mark.unit


def test_root_and_health_routes_expose_the_running_app():
    client = TestClient(main.app)

    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["status"] == "online"
    assert response.json()["version"] == main.settings.VERSION
    for path in ("/health", "/api/health"):
        assert client.get(path).json()["status"] == "OK"


def test_request_validation_returns_the_user_facing_message():
    token = create_access_token({"sub": "u1"})
    response = TestClient(main.app).put(
        "/api/v1/settings/safety",
        headers={"Authorization": f"Bearer {token}"},
        json={"ai_sensitivity": "invalid"},
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "Độ nhạy AI phải là 'high', 'standard' hoặc 'low'"}


def test_startup_closes_its_session_when_demo_seeding_fails(monkeypatch, capsys):
    create_tables = Mock()
    session = Mock()
    seed = Mock(side_effect=RuntimeError("demo rows unavailable"))
    monkeypatch.setattr(main.Base.metadata, "create_all", create_tables)
    monkeypatch.setattr(main, "SessionLocal", Mock(return_value=session))
    monkeypatch.setattr(main, "seed_default_users", seed)

    main.on_startup()

    create_tables.assert_called_once_with(bind=main.engine)
    seed.assert_called_once_with(session)
    session.close.assert_called_once_with()
    assert "demo rows unavailable" in capsys.readouterr().out
