"""Unit tests for Security JWT/Bcrypt and Email SMTP utilities (`app/utils/security.py`, `app/utils/email_service.py`)."""

import smtplib
from datetime import timedelta

import pytest

pytestmark = pytest.mark.unit

from app.utils import email_service
from app.utils.security import create_access_token, decode_access_token, hash_password, verify_password


def test_security_password_hashing_and_jwt_unit():
    hashed = hash_password("Password123")
    assert verify_password("Password123", hashed) is True
    assert verify_password("Wrong123", hashed) is False
    assert verify_password("Password123", "not-a-bcrypt-hash") is False

    tok = create_access_token({"sub": "u-1"}, expires_delta=timedelta(minutes=5))
    assert decode_access_token(tok)["sub"] == "u-1"
    assert decode_access_token("bad.token.value") is None


def test_email_service_smtp_delivery_and_errors_unit(monkeypatch):
    monkeypatch.delenv("SMTP_USER", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    assert email_service.send_otp_email("u@example.com", "123456") is False

    class _OkSMTP:
        def __init__(self, *a, **kw):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

        def ehlo(self):
            pass

        def starttls(self):
            pass

        def login(self, u, p):
            pass

        def sendmail(self, f, t, m):
            pass

    monkeypatch.setenv("SMTP_USER", "bot@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "pass")

    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setattr(smtplib, "SMTP", _OkSMTP)
    assert email_service.send_otp_email("u@example.com", "123456") is True

    monkeypatch.setenv("SMTP_PORT", "465")
    monkeypatch.setattr(smtplib, "SMTP_SSL", _OkSMTP)
    assert email_service.send_otp_email("u@example.com", "123456") is True

    class _AuthErrSMTP(_OkSMTP):
        def login(self, u, p):
            raise smtplib.SMTPAuthenticationError(535, b"Bad auth")

    monkeypatch.setattr(smtplib, "SMTP_SSL", _AuthErrSMTP)
    assert email_service.send_otp_email("u@example.com", "123456") is False

    class _GenErrSMTP(_OkSMTP):
        def login(self, u, p):
            raise RuntimeError("Network down")

    monkeypatch.setattr(smtplib, "SMTP_SSL", _GenErrSMTP)
    assert email_service.send_otp_email("u@example.com", "123456") is False
