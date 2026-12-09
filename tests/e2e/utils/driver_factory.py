"""Factory khởi tạo Selenium WebDriver đa trình duyệt (Chrome / Edge / Firefox) qua Selenium Manager."""

from __future__ import annotations

from selenium import webdriver
from selenium.webdriver.chrome.options import Options as ChromeOptions
from selenium.webdriver.edge.options import Options as EdgeOptions
from selenium.webdriver.firefox.options import Options as FirefoxOptions
from selenium.webdriver.remote.webdriver import WebDriver

from config import E2ESettings, settings


def create_driver(cfg: E2ESettings = settings) -> WebDriver:
    """
    Khởi tạo WebDriver theo biến BROWSER (mặc định chrome).
    Dùng Selenium Manager tích hợp sẵn của Selenium 4 -> tự tải driver trên Windows/macOS/Linux.
    """
    browser = cfg.browser

    if browser == "chrome":
        options = ChromeOptions()
        if cfg.headless:
            options.add_argument("--headless=new")

        options.add_argument(f"--window-size={cfg.browser_width},{cfg.browser_height}")
        options.add_argument("--disable-notifications")
        options.add_argument("--disable-popup-blocking")
        options.add_argument("--disable-infobars")
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--disable-gpu")
        options.add_argument("--lang=vi")

        # Tắt thanh thông báo tự động hóa và popup cảnh báo lộ mật khẩu mẫu của Chrome
        options.add_experimental_option("excludeSwitches", ["enable-automation"])
        options.add_experimental_option("useAutomationExtension", False)
        options.add_experimental_option(
            "prefs",
            {
                "credentials_enable_service": False,
                "profile.password_manager_enabled": False,
                "profile.password_manager_leak_detection": False,
                "intl.accept_languages": "vi-VN,vi,en-US,en",
            },
        )
        driver = webdriver.Chrome(options=options)

    elif browser == "edge":
        options = EdgeOptions()
        if cfg.headless:
            options.add_argument("--headless=new")
        options.add_argument(f"--window-size={cfg.browser_width},{cfg.browser_height}")
        options.add_argument("--disable-notifications")
        options.add_argument("--disable-popup-blocking")
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--disable-gpu")
        options.add_argument("--lang=vi")
        options.add_experimental_option("excludeSwitches", ["enable-automation"])
        driver = webdriver.Edge(options=options)

    elif browser == "firefox":
        options = FirefoxOptions()
        if cfg.headless:
            options.add_argument("-headless")
        options.set_preference("dom.webnotifications.enabled", False)
        options.set_preference("intl.accept_languages", "vi-VN,vi,en-US,en")
        driver = webdriver.Firefox(options=options)

    else:
        raise ValueError(
            f"Trình duyệt không được hỗ trợ: '{browser}'. "
            "Vui lòng chọn BROWSER=chrome, edge hoặc firefox."
        )

    driver.set_window_size(cfg.browser_width, cfg.browser_height)
    if not cfg.headless:
        try:
            inner_width = driver.execute_script("return window.innerWidth;")
            if inner_width and inner_width < 1024:
                driver.maximize_window()
        except Exception:
            pass
    driver.set_page_load_timeout(30)
    return driver
