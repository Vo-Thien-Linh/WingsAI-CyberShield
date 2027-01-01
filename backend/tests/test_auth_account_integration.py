import pytest
from datetime import datetime, timedelta, timezone
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi import HTTPException

pytestmark = pytest.mark.integration

from app.database import Base
from app.models.user import User
from app.models.user_settings import UserSettings
from app.models.friendship import Friendship
from app.models.verification_code import VerificationCode
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    VerifyEmailRequest,
    ResendOtpRequest,
    ForgotPasswordRequest,
    VerifyResetOtpRequest,
    ResetPasswordRequest,
)
from app.schemas.settings import (
    UpdateProfileRequest,
    ChangePasswordRequest,
    SafetySettingsRequest,
    PrivacySettingsRequest,
    NotificationSettingsRequest,
    AppearanceSettingsRequest,
)
from app.routes.auth import (
    register as route_register,
    verify_email as route_verify_email,
    resend_verification_otp as route_resend_otp,
    login as route_login,
    get_current_user as route_get_me,
    forgot_password as route_forgot_password,
    verify_reset_otp as route_verify_reset_otp,
    reset_password as route_reset_password,
    logout as route_logout,
)
from app.routes.settings import (
    get_current_user_id as settings_get_user_id,
    get_settings as route_get_settings,
    update_profile as route_update_profile,
    change_password as route_change_password,
    update_safety as route_update_safety,
    update_privacy as route_update_privacy,
    update_notifications as route_update_notifications,
    update_appearance as route_update_appearance,
    toggle_2fa as route_toggle_2fa,
    block_user as route_block_user,
    get_blocked_users as route_get_blocked_users,
    unblock_user as route_unblock_user,
)
from app.utils.security import hash_password, verify_password

engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(scope="function")
def db_session(monkeypatch):
    # Chặn gửi SMTP thật trong quá trình chạy integration test
    monkeypatch.setattr(
        "app.services.auth_service.send_otp_email",
        lambda to_email, code, purpose="": True,
    )
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


def test_register_verify_email_and_login_full_lifecycle(db_session):
    """
    Kịch bản tích hợp 1:
    Đăng ký tài khoản -> Kiểm tra băm mật khẩu -> Gửi lại OTP -> Xác thực Email -> Đăng nhập bằng Email & SĐT -> Gọi /auth/me
    """
    reg_req = RegisterRequest(
        full_name="Nguyễn Văn An",
        email="An.Nguyen@Example.com",
        phone="+84912345678",
        password="Password123",
        confirm_password="Password123",
        terms_accepted=True,
    )
    reg_res = route_register(reg_req, db=db_session)
    assert reg_res.success is True
    assert reg_res.data["email"] == "an.nguyen@example.com"
    assert reg_res.data["phone"] == "0912345678"
    assert reg_res.data["is_verified"] is False
    first_otp = reg_res.data["demo_otp"]
    assert len(first_otp) == 6

    # Kiểm tra mật khẩu trong DB đã được mã hóa Bcrypt (không lưu plain text)
    user_in_db = db_session.query(User).filter(User.email == "an.nguyen@example.com").first()
    assert user_in_db is not None
    assert user_in_db.password_hash != "Password123"
    assert verify_password("Password123", user_in_db.password_hash) is True

    # Gửi lại mã OTP mới -> Mã OTP cũ phải bị vô hiệu hóa
    resend_res = route_resend_otp(ResendOtpRequest(email="an.nguyen@example.com"), db=db_session)
    assert resend_res.success is True
    new_otp = resend_res.data["demo_otp"]

    if new_otp != first_otp:
        with pytest.raises(HTTPException) as exc_old_otp:
            route_verify_email(
                VerifyEmailRequest(email="an.nguyen@example.com", otp=first_otp),
                db=db_session,
            )
        assert exc_old_otp.value.status_code == 400

    # Xác thực email bằng OTP mới thành công
    verify_res = route_verify_email(
        VerifyEmailRequest(email="an.nguyen@example.com", otp=new_otp),
        db=db_session,
    )
    assert verify_res.success is True
    assert verify_res.data["is_verified"] is True

    # Dùng lại mã OTP đã sử dụng phải bị từ chối
    with pytest.raises(HTTPException) as exc_reused:
        route_verify_email(
            VerifyEmailRequest(email="an.nguyen@example.com", otp=new_otp),
            db=db_session,
        )
    assert exc_reused.value.status_code == 400

    # Đăng nhập bằng Email
    login_email_res = route_login(
        LoginRequest(identifier="an.nguyen@example.com", password="Password123"),
        db=db_session,
    )
    assert login_email_res.access_token
    assert login_email_res.user.is_verified is True

    # Đăng nhập bằng Số điện thoại (định dạng +84)
    login_phone_res = route_login(
        LoginRequest(identifier="+84912345678", password="Password123"),
        db=db_session,
    )
    assert login_phone_res.access_token
    assert login_phone_res.user.id == user_in_db.id

    # Lấy thông tin tài khoản hiện tại qua GET /auth/me với Bearer JWT
    me_res = route_get_me(
        authorization=f"Bearer {login_email_res.access_token}",
        db=db_session,
    )
    assert me_res.id == user_in_db.id
    assert me_res.full_name == "Nguyễn Văn An"
    assert me_res.email == "an.nguyen@example.com"

    # Đăng xuất
    logout_res = route_logout()
    assert logout_res.success is True


def test_register_duplicate_constraints_and_login_security(db_session):
    """
    Kịch bản tích hợp 2:
    Chặn đăng ký trùng Tên hiển thị, Email, Số điện thoại; chặn đăng nhập sai mật khẩu hoặc tài khoản bị khóa (banned);
    tự động gỡ phạt cooldown khi hết hạn.
    """
    route_register(
        RegisterRequest(
            full_name="Trần Bảo Ngọc",
            email="ngoc.tran@example.com",
            phone="0987654321",
            password="Password123",
            confirm_password="Password123",
            terms_accepted=True,
        ),
        db=db_session,
    )

    # 1. Trùng tên hiển thị (không phân biệt hoa thường)
    with pytest.raises(HTTPException) as exc_name:
        route_register(
            RegisterRequest(
                full_name="trần bảo ngọc",
                email="other@example.com",
                phone="0911222333",
                password="Password123",
                confirm_password="Password123",
                terms_accepted=True,
            ),
            db=db_session,
        )
    assert exc_name.value.status_code == 400
    assert "Tên đã được tồn tại" in exc_name.value.detail

    # 2. Trùng Email
    with pytest.raises(HTTPException) as exc_email:
        route_register(
            RegisterRequest(
                full_name="Người Dùng Khác",
                email="NGOC.TRAN@example.com",
                phone="0911222333",
                password="Password123",
                confirm_password="Password123",
                terms_accepted=True,
            ),
            db=db_session,
        )
    assert exc_email.value.status_code == 400
    assert "Email đã được sử dụng" in exc_email.value.detail

    # 3. Trùng Số điện thoại (nhập +84987654321 so với 0987654321)
    with pytest.raises(HTTPException) as exc_phone:
        route_register(
            RegisterRequest(
                full_name="Người Dùng Thứ Ba",
                email="user3@example.com",
                phone="+84987654321",
                password="Password123",
                confirm_password="Password123",
                terms_accepted=True,
            ),
            db=db_session,
        )
    assert exc_phone.value.status_code == 400
    assert "Số điện thoại đã được sử dụng" in exc_phone.value.detail

    # 4. Đăng nhập sai mật khẩu -> 401
    with pytest.raises(HTTPException) as exc_wrong_pwd:
        route_login(
            LoginRequest(identifier="ngoc.tran@example.com", password="WrongPassword999"),
            db=db_session,
        )
    assert exc_wrong_pwd.value.status_code == 401
    assert "không chính xác" in exc_wrong_pwd.value.detail

    # 5. Tài khoản bị khóa vĩnh viễn -> 403 Forbidden
    user = db_session.query(User).filter(User.email == "ngoc.tran@example.com").first()
    user.status = "banned"
    user.ban_reason = "Spam độc hại"
    db_session.commit()

    with pytest.raises(HTTPException) as exc_banned:
        route_login(
            LoginRequest(identifier="ngoc.tran@example.com", password="Password123"),
            db=db_session,
        )
    assert exc_banned.value.status_code == 403
    assert "khóa vĩnh viễn" in exc_banned.value.detail

    # 6. Tài khoản đang bị cooldown nhưng thời hạn phạt đã hết -> Tự động mở lại thành 'active' khi đăng nhập
    user.status = "cooldown"
    user.ban_reason = None
    user.cooldown_until = datetime.now(timezone.utc) - timedelta(minutes=5)
    user.cooldown_reason = "Bình luận vi phạm"
    db_session.commit()

    login_after_cooldown = route_login(
        LoginRequest(identifier="ngoc.tran@example.com", password="Password123"),
        db=db_session,
    )
    assert login_after_cooldown.user.status == "active"
    assert login_after_cooldown.user.cooldown_until is None


def test_forgot_and_reset_password_flow(db_session):
    """
    Kịch bản tích hợp 3:
    Quên mật khẩu -> Nhận OTP -> Kiểm tra OTP -> Đặt lại mật khẩu mới -> Đăng nhập bằng mật khẩu mới
    """
    route_register(
        RegisterRequest(
            full_name="Lê Hoàng Nam",
            email="nam.le@example.com",
            phone="0933444555",
            password="OldPassword123",
            confirm_password="OldPassword123",
            terms_accepted=True,
        ),
        db=db_session,
    )

    # 1. Yêu cầu quên mật khẩu
    forgot_res = route_forgot_password(
        ForgotPasswordRequest(identifier="nam.le@example.com"),
        db=db_session,
    )
    assert forgot_res.success is True
    reset_otp = forgot_res.data["demo_otp"]
    assert "***" in forgot_res.data["masked_email"]

    # 2. Xác thực mã OTP quên mật khẩu
    verify_otp_res = route_verify_reset_otp(
        VerifyResetOtpRequest(identifier="nam.le@example.com", otp=reset_otp),
        db=db_session,
    )
    assert verify_otp_res.success is True
    assert verify_otp_res.data["valid"] is True

    # 3. Đặt lại mật khẩu mới
    reset_res = route_reset_password(
        ResetPasswordRequest(
            identifier="nam.le@example.com",
            otp=reset_otp,
            new_password="NewPassword456",
            confirm_password="NewPassword456",
        ),
        db=db_session,
    )
    assert reset_res.success is True

    # 4. Đăng nhập bằng mật khẩu cũ phải thất bại
    with pytest.raises(HTTPException) as exc_old:
        route_login(
            LoginRequest(identifier="nam.le@example.com", password="OldPassword123"),
            db=db_session,
        )
    assert exc_old.value.status_code == 401

    # 5. Đăng nhập bằng mật khẩu mới thành công
    login_new = route_login(
        LoginRequest(identifier="nam.le@example.com", password="NewPassword456"),
        db=db_session,
    )
    assert login_new.access_token
    assert login_new.user.email == "nam.le@example.com"


def test_account_settings_profile_password_and_blocking_flow(db_session):
    """
    Kịch bản tích hợp 4:
    Quản lý tài khoản & cài đặt (/api/settings):
    Lấy cài đặt -> Cập nhật hồ sơ -> Đổi mật khẩu -> Cấu hình AI Safety, Privacy, 2FA -> Chặn & Bỏ chặn người dùng
    """
    # Tạo 2 người dùng qua luồng đăng ký
    route_register(
        RegisterRequest(
            full_name="Phạm Minh Đức",
            email="duc.pham@example.com",
            phone="0977111222",
            password="Password123",
            confirm_password="Password123",
            terms_accepted=True,
        ),
        db=db_session,
    )
    reg_target = route_register(
        RegisterRequest(
            full_name="Đặng Thu Hà",
            email="ha.dang@example.com",
            phone="0977333444",
            password="Password123",
            confirm_password="Password123",
            terms_accepted=True,
        ),
        db=db_session,
    )
    target_id = reg_target.data["id"]

    login_res = route_login(
        LoginRequest(identifier="duc.pham@example.com", password="Password123"),
        db=db_session,
    )
    current_user_id = settings_get_user_id(
        authorization=f"Bearer {login_res.access_token}",
        x_user_id=None,
        db=db_session,
    )

    # 1. Lấy toàn bộ cài đặt mặc định
    initial_settings = route_get_settings(current_user_id=current_user_id, db=db_session)
    assert initial_settings.email == "duc.pham@example.com"
    assert initial_settings.ai_shield_enabled is True
    assert initial_settings.two_factor_enabled is False

    # 2. Cập nhật hồ sơ cá nhân
    upd_profile = route_update_profile(
        req=UpdateProfileRequest(
            full_name="Phạm Minh Đức Official",
            bio="Kỹ sư An toàn thông tin",
            location="TP. Hồ Chí Minh",
            education="ĐH Giao thông Vận tải",
        ),
        current_user_id=current_user_id,
        db=db_session,
    )
    assert upd_profile.success is True
    assert upd_profile.data["full_name"] == "Phạm Minh Đức Official"
    assert upd_profile.data["bio"] == "Kỹ sư An toàn thông tin"

    # Chặn cập nhật trùng số điện thoại của người dùng khác
    with pytest.raises(HTTPException) as exc_dup_phone:
        route_update_profile(
            req=UpdateProfileRequest(phone="0977333444"),
            current_user_id=current_user_id,
            db=db_session,
        )
    assert exc_dup_phone.value.status_code == 400

    # 3. Đổi mật khẩu tài khoản
    with pytest.raises(HTTPException) as exc_wrong_old:
        route_change_password(
            req=ChangePasswordRequest(
                old_password="WrongOldPassword1",
                new_password="UpdatedPass789",
                confirm_password="UpdatedPass789",
            ),
            current_user_id=current_user_id,
            db=db_session,
        )
    assert exc_wrong_old.value.status_code == 400

    change_pwd_res = route_change_password(
        req=ChangePasswordRequest(
            old_password="Password123",
            new_password="UpdatedPass789",
            confirm_password="UpdatedPass789",
        ),
        current_user_id=current_user_id,
        db=db_session,
    )
    assert change_pwd_res.success is True

    # 4. Cập nhật Safety, Privacy, Notifications, Appearance & Bật 2FA
    safety_res = route_update_safety(
        req=SafetySettingsRequest(
            ai_shield_enabled=True,
            ai_sensitivity="standard",
            filter_keywords="lừa đảo, cờ bạc",
            take_a_break_mode=True,
        ),
        current_user_id=current_user_id,
        db=db_session,
    )
    assert safety_res.data["ai_sensitivity"] == "standard"
    assert safety_res.data["take_a_break_mode"] is True

    privacy_res = route_update_privacy(
        req=PrivacySettingsRequest(
            post_default_privacy="friends",
            who_can_send_friend_requests="friends_of_friends",
            show_email=True,
            show_phone=False,
        ),
        current_user_id=current_user_id,
        db=db_session,
    )
    assert privacy_res.data["who_can_send_friend_requests"] == "friends_of_friends"
    assert privacy_res.data["show_email"] is True

    route_update_notifications(
        req=NotificationSettingsRequest(notify_likes=False, notify_ai_warnings=True),
        current_user_id=current_user_id,
        db=db_session,
    )
    appear_res = route_update_appearance(
        req=AppearanceSettingsRequest(theme="dark", language="en"),
        current_user_id=current_user_id,
        db=db_session,
    )
    assert appear_res.data["theme"] == "dark"

    tfa_res = route_toggle_2fa(current_user_id=current_user_id, db=db_session)
    assert tfa_res.data["two_factor_enabled"] is True

    # 5. Chặn & Bỏ chặn người dùng
    with pytest.raises(HTTPException) as exc_self_block:
        route_block_user(target_user_id=current_user_id, current_user_id=current_user_id, db=db_session)
    assert exc_self_block.value.status_code == 400

    block_res = route_block_user(target_user_id=target_id, current_user_id=current_user_id, db=db_session)
    assert block_res.success is True

    blocked_list = route_get_blocked_users(current_user_id=current_user_id, db=db_session)
    assert len(blocked_list) == 1
    assert blocked_list[0].id == target_id

    settings_after_block = route_get_settings(current_user_id=current_user_id, db=db_session)
    assert settings_after_block.blocked_count == 1

    unblock_res = route_unblock_user(target_user_id=target_id, current_user_id=current_user_id, db=db_session)
    assert unblock_res.success is True
    assert len(route_get_blocked_users(current_user_id=current_user_id, db=db_session)) == 0
