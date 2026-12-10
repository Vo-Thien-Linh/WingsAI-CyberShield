import asyncio
import pytest
from pydantic import ValidationError

from app.schemas.auth import (
    ForgotPasswordRequest,
    RegisterRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.schemas.settings import ChangePasswordRequest, UpdateProfileRequest
from app.routes.livestream import LiveRoomManager
from app.routes.message import ConnectionManager


class _DeadWebSocket:
    async def send_json(self, _payload):
        raise RuntimeError("socket closed")


class _OkWebSocket:
    def __init__(self):
        self.sent = []

    async def send_json(self, payload):
        self.sent.append(payload)


@pytest.mark.integration
def test_auth_and_settings_schema_validators_full_coverage():
    # UpdateProfileRequest
    assert UpdateProfileRequest(full_name="Nguyen Van A", phone="0912345678").phone == "0912345678"
    assert UpdateProfileRequest(full_name=None, phone="   ").full_name is None
    with pytest.raises(ValidationError):
        UpdateProfileRequest(full_name="   ")
    with pytest.raises(ValidationError):
        UpdateProfileRequest(full_name="Ab")
    with pytest.raises(ValidationError):
        UpdateProfileRequest(phone="12345")

    # ChangePasswordRequest
    ok_cp = ChangePasswordRequest(old_password="OldPassword1", new_password="NewPassword1", confirm_password="NewPassword1")
    assert ok_cp.new_password == "NewPassword1"
    for bad in [
        dict(old_password="   ", new_password="NewPassword1", confirm_password="NewPassword1"),
        dict(old_password="OldPassword1", new_password="", confirm_password=""),
        dict(old_password="OldPassword1", new_password="Short1", confirm_password="Short1"),
        dict(old_password="OldPassword1", new_password="lowercase1", confirm_password="lowercase1"),
        dict(old_password="OldPassword1", new_password="UPPERCASE1", confirm_password="UPPERCASE1"),
        dict(old_password="OldPassword1", new_password="NoDigitsHere", confirm_password="NoDigitsHere"),
        dict(old_password="OldPassword1", new_password="NewPassword1", confirm_password="Mismatch1"),
        dict(old_password="OldPassword1", new_password="OldPassword1", confirm_password="OldPassword1"),
    ]:
        with pytest.raises(ValidationError):
            ChangePasswordRequest(**bad)

    # VerifyEmailRequest, ResendOtpRequest, ForgotPasswordRequest
    assert VerifyEmailRequest(email=" Test@Example.com ", otp=" 123456 ").otp == "123456"
    for bad in [
        dict(email="   ", otp="123456"),
        dict(email="a@b.com", otp="   "),
        dict(email="a@b.com", otp="12345"),
    ]:
        with pytest.raises(ValidationError):
            VerifyEmailRequest(**bad)

    assert ResendOtpRequest(email=" A@B.com ").email == "a@b.com"
    with pytest.raises(ValidationError):
        ResendOtpRequest(email="   ")

    assert ForgotPasswordRequest(identifier=" user@example.com ").identifier == "user@example.com"
    with pytest.raises(ValidationError):
        ForgotPasswordRequest(identifier="   ")

    # RegisterRequest
    ok_reg = RegisterRequest(
        full_name="Minh Anh",
        email="minhanh@example.com",
        phone="+84912345678",
        password="Password123",
        confirm_password="Password123",
    )
    assert ok_reg.phone == "0912345678"
    base_reg = dict(
        full_name="Minh Anh",
        email="minhanh@example.com",
        phone="0912345678",
        password="Password123",
        confirm_password="Password123",
    )
    for overrides in [
        {"full_name": "   "},
        {"full_name": "An"},
        {"email": "   "},
        {"email": "invalid-email"},
        {"phone": "   "},
        {"phone": "0123456789"},
        {"password": ""},
        {"password": "Pass1"},
        {"password": "password123"},
        {"password": "PASSWORD123"},
        {"password": "PasswordOnly"},
        {"confirm_password": "OtherPassword1"},
    ]:
        with pytest.raises(ValidationError):
            RegisterRequest(**{**base_reg, **overrides})

    # ResetPasswordRequest
    ok_reset = ResetPasswordRequest(
        identifier="minhanh@example.com",
        otp="654321",
        new_password="NewPassword1",
        confirm_password="NewPassword1",
    )
    assert ok_reset.otp == "654321"
    base_reset = dict(
        identifier="minhanh@example.com",
        otp="654321",
        new_password="NewPassword1",
        confirm_password="NewPassword1",
    )
    for overrides in [
        {"identifier": "   "},
        {"otp": "   "},
        {"otp": "abc"},
        {"new_password": ""},
        {"new_password": "Short1"},
        {"new_password": "nouppercase1"},
        {"new_password": "NOLOWERCASE1"},
        {"new_password": "NoDigitsHere"},
        {"confirm_password": "Mismatch1"},
    ]:
        with pytest.raises(ValidationError):
            ResetPasswordRequest(**{**base_reset, **overrides})


@pytest.mark.integration
def test_live_room_and_connection_managers_handle_dead_sockets_and_exclusions():
    async def _run():
        # LiveRoomManager
        lrm = LiveRoomManager()
        ok_ws = _OkWebSocket()
        dead_ws = _DeadWebSocket()
        lrm.rooms[77] = {"u1": {ok_ws}, "u2": {dead_ws}}
        await lrm.broadcast(77, {"type": "PING"}, exclude_user_id="u1")
        assert ok_ws.sent == []
        assert "u2" not in lrm.rooms[77]

        dead_ws2 = _DeadWebSocket()
        lrm.rooms[77]["u3"] = {dead_ws2}
        await lrm.send_to_user(77, "u3", {"type": "DIRECT"})
        assert "u3" not in lrm.rooms[77]

        # ConnectionManager
        cm = ConnectionManager()
        cm_ok = _OkWebSocket()
        cm_dead = _DeadWebSocket()
        cm.active_connections["u1"] = {cm_ok}
        cm.active_connections["u2"] = {cm_dead}
        delivered = await cm.send_to_user("u2", {"type": "PING"})
        assert delivered is False
        assert "u2" not in cm.active_connections
        await cm.broadcast({"type": "ALL"}, exclude_user_id="u1")
        assert cm_ok.sent == []

    asyncio.run(_run())
