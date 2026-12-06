"""
Luồng 1 (E2E-01): Đăng nhập / Đăng ký / Báo lỗi sai mật khẩu.

Kịch bản kiểm thử End-to-End trên môi trường Staging:
1. Nhập sai mật khẩu -> Kiểm tra thông báo lỗi hiển thị đúng trên giao diện và không cho phép đăng nhập.
2. Đăng ký tài khoản mới với dữ liệu duy nhất -> Nhận & xác thực mã OTP 6 chữ số -> Kích hoạt thành công.
3. Đăng nhập bằng tài khoản vừa đăng ký -> Kiểm tra thông tin trên Navbar -> Đăng xuất & Đăng nhập tài khoản Seed.
"""

from __future__ import annotations

import pytest

from config import USER_A, unique_phone, unique_suffix
from pages.auth_page import AuthPage


@pytest.mark.e2e
@pytest.mark.auth
def test_e2e_01_auth_register_login_and_wrong_password(driver, evidence) -> None:
    auth = AuthPage(driver)

    # ------------------------------------------------------------------
    # 1. KIỂM TRA BÁO LỖI KHI ĐĂNG NHẬP SAI MẬT KHẨU
    # ------------------------------------------------------------------
    auth.open_home_as_guest()
    auth.submit_login_form(identifier=USER_A.email, password="WrongPassword999")

    error_text = auth.wait_for_error_message()
    assert "không chính xác" in error_text.lower(), (
        f"Thông báo lỗi sai mật khẩu không khớp mong đợi: {error_text!r}"
    )
    assert not auth.is_visible(auth.NAV_USER_MENU_BTN, timeout=1.5), (
        "Nhập sai mật khẩu nhưng giao diện lại hiển thị trạng thái đã đăng nhập!"
    )
    evidence.capture(
        driver,
        step_name="01_wrong_password_error",
        label="[E2E-01.1] Báo lỗi khi nhập sai mật khẩu",
    )

    # ------------------------------------------------------------------
    # 2. ĐĂNG KÝ TÀI KHOẢN MỚI & KÍCH HOẠT BẰNG MÃ OTP 6 CHỮ SỐ
    # ------------------------------------------------------------------
    suffix = unique_suffix()
    new_full_name = f"E2E User {suffix}"
    new_email = f"e2e.user.{suffix}@example.com"
    new_phone = unique_phone()
    new_password = "WingsTest123"

    otp_code = auth.submit_registration_and_read_otp(
        full_name=new_full_name,
        email=new_email,
        phone=new_phone,
        password=new_password,
    )
    assert len(otp_code) == 6 and otp_code.isdigit(), f"Mã OTP đọc được không hợp lệ: {otp_code!r}"

    evidence.capture(
        driver,
        step_name="02_register_otp_verification",
        label="[E2E-01.2] Màn hình nhận mã OTP xác thực sau khi đăng ký",
    )

    auth.enter_and_confirm_otp(otp_code)

    prefilled_identifier = (
        auth.wait_visible(auth.LOGIN_IDENTIFIER_INPUT).get_attribute("value") or ""
    )
    assert prefilled_identifier.strip().lower() == new_email.lower(), (
        f"Sau khi kích hoạt OTP, ô Email đăng nhập chưa tự điền đúng email mới: {prefilled_identifier!r}"
    )

    # ------------------------------------------------------------------
    # 3. ĐĂNG NHẬP TÀI KHOẢN VỪA TẠO, ĐĂNG XUẤT & ĐĂNG NHẬP TÀI KHOẢN SEED
    # ------------------------------------------------------------------
    auth.type_text(auth.LOGIN_PASSWORD_INPUT, new_password)
    auth.click(auth.LOGIN_SUBMIT_BTN)
    auth.wait_until_logged_in(expected_name=new_full_name)

    dropdown_info = auth.open_user_dropdown_and_get_info()
    assert new_full_name in dropdown_info, (
        f"Menu tài khoản không hiển thị tên người dùng vừa tạo ({new_full_name}): {dropdown_info!r}"
    )
    assert new_email in dropdown_info, (
        f"Menu tài khoản không hiển thị email vừa tạo ({new_email}): {dropdown_info!r}"
    )
    evidence.capture(
        driver,
        step_name="03_login_new_registered_user",
        label="[E2E-01.3] Đăng nhập thành công bằng tài khoản vừa đăng ký",
    )

    # Đăng xuất và đăng nhập thử bằng tài khoản Seed chuẩn (Võ Thiện Linh)
    auth.logout()
    auth.submit_login_form(identifier=USER_A.email, password=USER_A.password)
    auth.wait_until_logged_in(expected_name=USER_A.full_name)
