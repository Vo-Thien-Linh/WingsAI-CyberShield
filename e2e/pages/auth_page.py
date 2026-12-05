"""Page Object cho chức năng Xác thực (Đăng nhập, Đăng ký, OTP, Đăng xuất) và điều hướng Navbar."""

from __future__ import annotations

import re

from selenium.webdriver.common.by import By

from pages.base_page import BasePage


class AuthPage(BasePage):
    """Đóng gói toàn bộ tương tác với Navbar (Guest/Auth) và AuthModal."""

    # --- Navbar Locators ---
    NAV_LOGIN_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Đăng nhập']]")
    NAV_REGISTER_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Đăng ký']]")
    NAV_USER_MENU_BTN = (By.XPATH, "//header//button[@title='Menu tài khoản']")
    NAV_LOGOUT_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Đăng xuất']]")
    NAV_PRIVILEGED_BTN = (By.ID, "nav-privileged-btn")

    # --- AuthModal Container & Tabs ---
    MODAL_CONTAINER = (
        By.XPATH,
        "//div[contains(@class, 'fixed') and .//h2[normalize-space()='WINGS']]",
    )
    TAB_LOGIN_BTN = (
        By.XPATH,
        "//div[contains(@class, 'fixed')]//button[@type='button' and normalize-space()='Đăng nhập']",
    )
    TAB_REGISTER_BTN = (
        By.XPATH,
        "//div[contains(@class, 'fixed')]//button[@type='button' and normalize-space()='Đăng ký tài khoản']",
    )

    # --- Feedback Alerts ---
    ERROR_ALERT = (
        By.XPATH,
        "//div[contains(@class, 'bg-rose-50') and contains(@class, 'text-rose-700')]",
    )
    SUCCESS_ALERT = (
        By.XPATH,
        "//div[contains(@class, 'bg-emerald-50') and contains(@class, 'text-emerald-800')]",
    )

    # --- Login Form ---
    LOGIN_IDENTIFIER_INPUT = (
        By.XPATH,
        "//input[@placeholder='Nhập email (ten@gmail.com) hoặc SĐT (09...)']",
    )
    LOGIN_PASSWORD_INPUT = (By.XPATH, "//input[@placeholder='Nhập mật khẩu của bạn']")
    LOGIN_SUBMIT_BTN = (By.ID, "btn-auth-submit")

    # --- Register Form ---
    REG_FULLNAME_INPUT = (By.XPATH, "//input[contains(@placeholder, 'Nguyễn Văn An')]")
    REG_EMAIL_INPUT = (By.XPATH, "//input[contains(@placeholder, 'ten@gmail.com')]")
    REG_PHONE_INPUT = (By.XPATH, "//input[contains(@placeholder, '0912345678')]")
    REG_PASSWORD_INPUT = (By.XPATH, "//input[contains(@placeholder, 'Tối thiểu 8 ký tự')]")
    REG_CONFIRM_PASSWORD_INPUT = (By.XPATH, "//input[@placeholder='Nhập lại mật khẩu']")
    REG_SUBMIT_BTN = (
        By.XPATH,
        "//form//button[@type='submit' and .//span[contains(normalize-space(), 'Đăng ký')]]",
    )

    # --- OTP Email Verification Form ---
    OTP_HEADING = (By.XPATH, "//h3[normalize-space()='Xác thực tài khoản Gmail']")
    OTP_FALLBACK_CODE = (
        By.XPATH,
        "//p[contains(., 'Mã OTP để bạn kích hoạt ngay')]//span[contains(@class, 'font-mono')]",
    )
    OTP_INPUT = (By.XPATH, "//input[@maxlength='6']")
    OTP_VERIFY_SUBMIT_BTN = (
        By.XPATH,
        "//form//button[@type='submit' and .//span[contains(normalize-space(), 'Xác nhận & Kích hoạt tài khoản')]]",
    )

    def open_home_as_guest(self) -> None:
        """Mở trang chủ và đảm bảo bắt đầu ở trạng thái chưa đăng nhập."""
        self.open("/")
        if self.is_visible(self.NAV_USER_MENU_BTN, timeout=2):
            self.clear_storage_and_reload()
        self.wait_visible(self.NAV_LOGIN_BTN)

    def open_login_modal(self) -> None:
        if not self.is_visible(self.MODAL_CONTAINER, timeout=1.5):
            self.click(self.NAV_LOGIN_BTN)
        self.wait_visible(self.MODAL_CONTAINER)
        if not self.is_visible(self.LOGIN_IDENTIFIER_INPUT, timeout=1.5):
            self.click(self.TAB_LOGIN_BTN)
        self.wait_visible(self.LOGIN_IDENTIFIER_INPUT)

    def switch_to_register_tab(self) -> None:
        if not self.is_visible(self.MODAL_CONTAINER, timeout=1.5):
            self.click(self.NAV_REGISTER_BTN)
            self.wait_visible(self.REG_FULLNAME_INPUT)
            return
        self.click(self.TAB_REGISTER_BTN)
        self.wait_visible(self.REG_FULLNAME_INPUT)

    def submit_login_form(self, identifier: str, password: str) -> None:
        """Điền thông tin đăng nhập và nhấn nút Submit (dùng chung cho cả ca đúng và ca sai mật khẩu)."""
        self.open_login_modal()
        self.type_text(self.LOGIN_IDENTIFIER_INPUT, identifier)
        # Click ra ngoài vùng gợi ý tài khoản (nếu có lịch sử đăng nhập) để đóng popover che ô mật khẩu
        self.click((By.XPATH, "//div[contains(@class, 'fixed')]//h2[normalize-space()='WINGS']"))
        self.type_text(self.LOGIN_PASSWORD_INPUT, password)
        self.click(self.LOGIN_SUBMIT_BTN)

    def wait_for_error_message(self, timeout: float | None = None) -> str:
        alert = self.wait_visible(self.ERROR_ALERT, timeout=timeout)
        return alert.text.strip()

    def login_expect_success(
        self,
        identifier: str,
        password: str,
        expected_name: str | None = None,
    ) -> None:
        """Đăng nhập hoàn chỉnh từ trang chủ và chờ AuthModal tự đóng + Navbar hiển thị tài khoản."""
        self.open_home_as_guest()
        self.submit_login_form(identifier, password)
        self.wait_until_logged_in(expected_name=expected_name)

    def wait_until_logged_in(self, expected_name: str | None = None) -> None:
        self.wait_invisible(self.MODAL_CONTAINER)
        self.wait_visible(self.NAV_USER_MENU_BTN)
        if expected_name:
            avatar_locator = (
                By.XPATH,
                f"//header//button[@title='Menu tài khoản']//img[@alt={self._xpath_literal(expected_name)}]",
            )
            self.wait_visible(avatar_locator)

    def _install_demo_otp_sniffer(self) -> None:
        """
        Ghi nhận thụ động demo_otp từ phản hồi /auth/register phòng trường hợp máy chạy có cấu hình
        SMTP_USER thật trong backend/.env khiến UI ẩn khung fallback OTP màu vàng.
        """
        self.driver.execute_script(
            """
            window.__wingsLastDemoOtp = '';
            if (!window.__wingsFetchHooked) {
              const origFetch = window.fetch.bind(window);
              window.fetch = async (...args) => {
                const response = await origFetch(...args);
                try {
                  const url = String(args[0] || '');
                  if (url.includes('/auth/register') || url.includes('/auth/resend-verification-otp')) {
                    const cloned = response.clone();
                    cloned.json().then((body) => {
                      if (body && body.data && body.data.demo_otp) {
                        window.__wingsLastDemoOtp = String(body.data.demo_otp);
                      }
                    }).catch(() => {});
                  }
                } catch (_) {}
                return response;
              };
              window.__wingsFetchHooked = true;
            }
            """
        )

    def submit_registration_and_read_otp(
        self,
        full_name: str,
        email: str,
        phone: str,
        password: str,
    ) -> str:
        """Điền form Đăng ký, gửi yêu cầu và đọc mã OTP 6 chữ số để kích hoạt."""
        self.switch_to_register_tab()
        self._install_demo_otp_sniffer()

        self.type_text(self.REG_FULLNAME_INPUT, full_name)
        self.type_text(self.REG_EMAIL_INPUT, email)
        self.type_text(self.REG_PHONE_INPUT, phone)
        self.type_text(self.REG_PASSWORD_INPUT, password)
        self.type_text(self.REG_CONFIRM_PASSWORD_INPUT, password)
        self.click(self.REG_SUBMIT_BTN)

        self.wait_visible(self.OTP_HEADING)

        # Ưu tiên đọc trực tiếp mã OTP hiển thị trên giao diện (chế độ Staging mặc định)
        if self.is_visible(self.OTP_FALLBACK_CODE, timeout=3):
            raw_otp = self.wait_visible(self.OTP_FALLBACK_CODE).text.strip()
            match = re.search(r"\b(\d{6})\b", raw_otp)
            if match:
                return match.group(1)

        # Dự phòng nếu máy người chạy có cấu hình SMTP thật ẩn banner fallback
        otp_from_response = self.wait_until(
            lambda d: d.execute_script("return window.__wingsLastDemoOtp || '';"),
            timeout=5,
            message="Không lấy được mã demo_otp để xác thực tài khoản đăng ký.",
        )
        return str(otp_from_response).strip()

    def enter_and_confirm_otp(self, otp_code: str) -> None:
        """Điền mã OTP 6 số, bấm kích hoạt và chờ tự động chuyển sang form Đăng nhập."""
        self.type_text(self.OTP_INPUT, otp_code)
        self.click(self.OTP_VERIFY_SUBMIT_BTN)
        # Sau 1.5s AuthModal tự chuyển sang tab 'login' và điền sẵn email vừa xác thực
        self.wait_visible(self.LOGIN_PASSWORD_INPUT, timeout=15)

    def open_user_dropdown_and_get_info(self) -> str:
        """Mở menu tài khoản góc phải Navbar và trả về toàn bộ văn bản thông tin user."""
        if not self.is_visible(self.NAV_LOGOUT_BTN, timeout=1):
            self.click(self.NAV_USER_MENU_BTN)
        self.wait_visible(self.NAV_LOGOUT_BTN)
        dropdown = self.wait_visible(
            (By.XPATH, "//header//div[contains(@class, 'w-64') and .//span[normalize-space()='Đăng xuất']]")
        )
        return dropdown.text.strip()

    def logout(self) -> None:
        """Đăng xuất khỏi hệ thống thông qua Menu tài khoản trên Navbar."""
        if not self.is_visible(self.NAV_LOGOUT_BTN, timeout=1):
            self.click(self.NAV_USER_MENU_BTN)
        self.click(self.NAV_LOGOUT_BTN)
        self.wait_visible(self.NAV_LOGIN_BTN)

    def open_my_profile(self) -> None:
        """Mở Trang cá nhân thông qua Menu tài khoản trên Navbar."""
        profile_btn = (By.XPATH, "//header//button[.//span[normalize-space()='Trang cá nhân']]")
        if not self.is_visible(profile_btn, timeout=1):
            self.click(self.NAV_USER_MENU_BTN)
        self.click(profile_btn)

    def navigate_to_tab(self, tab_title: str) -> None:
        """Chuyển sang các tab chính trên thanh điều hướng theo thuộc tính title ('Trang chủ', 'Nhóm', 'Tin nhắn', 'Thông báo', ...)."""
        btn_locator = (By.XPATH, f"//header//button[@title={self._xpath_literal(tab_title)}]")
        self.click(btn_locator)
