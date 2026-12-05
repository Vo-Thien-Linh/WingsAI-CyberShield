"""Integration tests for App Config, Security JWT/Bcrypt, and Email SMTP (`app/config.py`, `app/utils/security.py`, `app/utils/email_service.py`)."""

import importlib
import smtplib
from datetime import timedelta

import pytest

pytestmark = pytest.mark.integration

from app.utils import email_service
from app.utils.security import create_access_token, verify_password


def test_config_jwt_validation_and_security_helpers(monkeypatch):
    import app.config as cfg_mod

    orig_secret = cfg_mod.settings.JWT_SECRET_KEY
    try:
        monkeypatch.setenv("JWT_SECRET_KEY", "too-short")
        with pytest.raises(RuntimeError):
            importlib.reload(cfg_mod)

        monkeypatch.setenv("JWT_SECRET_KEY", "nexussocial-super-secret-jwt-key-2026-very-secure")
        with pytest.raises(RuntimeError):
            importlib.reload(cfg_mod)
    finally:
        monkeypatch.setenv("JWT_SECRET_KEY", orig_secret)
        importlib.reload(cfg_mod)

    assert verify_password("Password123", "not-a-valid-bcrypt-hash") is False
    tok_custom = create_access_token({"sub": "user-1"}, expires_delta=timedelta(minutes=5))
    assert isinstance(tok_custom, str) and len(tok_custom) > 20


def test_email_service_smtp_delivery_and_error_paths(monkeypatch):
    # Unconfigured SMTP returns False cleanly
    monkeypatch.delenv("SMTP_USER", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    assert email_service.send_otp_email("u@example.com", "123456") is False

    class _FakeSMTP:
        def __init__(self, host, port, timeout=15):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def ehlo(self):
            pass

        def starttls(self):
            pass

        def login(self, u, p):
            pass

        def sendmail(self, f, t, m):
            pass

        def quit(self):
            pass

    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USER", "bot@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "app-pass-1234")

    # STARTTLS (port 587)
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setattr(smtplib, "SMTP", _FakeSMTP)
    assert email_service.send_otp_email("u@example.com", "654321") is True

    # SSL (port 465)
    monkeypatch.setenv("SMTP_PORT", "465")
    monkeypatch.setattr(smtplib, "SMTP_SSL", _FakeSMTP)
    assert email_service.send_otp_email("u@example.com", "654321") is True

    # Generic SMTP runtime error
    class _BrokenSMTP(_FakeSMTP):
        def login(self, u, p):
            raise RuntimeError("SMTP runtime error")

    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setattr(smtplib, "SMTP", _BrokenSMTP)
    assert email_service.send_otp_email("u@example.com", "654321") is False

    # SMTPAuthenticationError (535)
    class _FailAuthSMTP:
        def __init__(self, *a, **kw):
            raise smtplib.SMTPAuthenticationError(535, b"Bad credentials")

    monkeypatch.setattr(smtplib, "SMTP", _FailAuthSMTP)
    assert email_service.send_otp_email("to@example.com", "123456", purpose="reset") is False
