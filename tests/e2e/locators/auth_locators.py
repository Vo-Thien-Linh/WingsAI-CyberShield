"""Locators cho Navbar (Guest/Auth) và AuthModal (Đăng nhập, Đăng ký, OTP)."""

from selenium.webdriver.common.by import By


class AuthLocators:
    # --- Navbar ---
    NAV_LOGIN_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Đăng nhập']]")
    NAV_REGISTER_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Đăng ký']]")
    NAV_USER_MENU_BTN = (By.XPATH, "//header//button[@title='Menu tài khoản']")
    NAV_LOGOUT_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Đăng xuất']]")
    NAV_PROFILE_BTN = (By.XPATH, "//header//button[.//span[normalize-space()='Trang cá nhân']]")
    NAV_PRIVILEGED_BTN = (By.ID, "nav-privileged-btn")
    NAV_USER_DROPDOWN = (
        By.XPATH,
        "//header//div[contains(@class, 'w-64') and .//span[normalize-space()='Đăng xuất']]",
    )

    # --- AuthModal Container & Tabs ---
    MODAL_CONTAINER = (
        By.XPATH,
        "//div[contains(@class, 'fixed') and .//h2[normalize-space()='WINGS']]",
    )
    MODAL_TITLE = (By.XPATH, "//div[contains(@class, 'fixed')]//h2[normalize-space()='WINGS']")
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
