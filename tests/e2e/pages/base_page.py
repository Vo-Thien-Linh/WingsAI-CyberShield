"""BasePage dùng chung cho toàn bộ Page Object Model (POM) của WINGS."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Callable

from selenium.common.exceptions import (
    ElementClickInterceptedException,
    StaleElementReferenceException,
    TimeoutException,
)
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.remote.webelement import WebElement
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from config import settings

Locator = tuple[str, str]
SELECT_ALL_MODIFIER = Keys.COMMAND if sys.platform == "darwin" else Keys.CONTROL


class BasePage:
    """Lớp nền bao bọc Explicit Wait và các thao tác an toàn với React SPA."""

    def __init__(self, driver: WebDriver, base_url: str | None = None) -> None:
        self.driver = driver
        self.base_url = (base_url or settings.base_url).rstrip("/")

    def _wait(self, timeout: int | float | None = None) -> WebDriverWait:
        wait_seconds = settings.default_timeout if timeout is None else timeout
        return WebDriverWait(
            self.driver,
            wait_seconds,
            ignored_exceptions=(StaleElementReferenceException,),
        )

    def open(self, path: str = "/") -> None:
        """Mở trang theo đường dẫn tương đối so với BASE_URL."""
        rel = path.lstrip("/")
        target = f"{self.base_url}/{rel}" if rel else self.base_url
        self.driver.get(target)

    def refresh(self) -> None:
        self.driver.refresh()

    def wait_visible(self, locator: Locator, timeout: int | float | None = None) -> WebElement:
        return self._wait(timeout).until(EC.visibility_of_element_located(locator))

    def wait_all_visible(
        self, locator: Locator, timeout: int | float | None = None
    ) -> list[WebElement]:
        return self._wait(timeout).until(EC.visibility_of_all_elements_located(locator))

    def wait_present(self, locator: Locator, timeout: int | float | None = None) -> WebElement:
        return self._wait(timeout).until(EC.presence_of_element_located(locator))

    def wait_clickable(self, locator: Locator, timeout: int | float | None = None) -> WebElement:
        return self._wait(timeout).until(EC.element_to_be_clickable(locator))

    def wait_invisible(self, locator: Locator, timeout: int | float | None = None) -> bool:
        return bool(self._wait(timeout).until(EC.invisibility_of_element_located(locator)))

    def wait_until(
        self,
        condition: Callable[[WebDriver], object],
        timeout: int | float | None = None,
        message: str = "",
    ):
        return self._wait(timeout).until(condition, message=message)

    def is_visible(self, locator: Locator, timeout: float = 2.0) -> bool:
        try:
            self.wait_visible(locator, timeout=timeout)
            return True
        except TimeoutException:
            return False

    def wait_text_visible(
        self,
        text: str,
        timeout: int | float | None = None,
        scope_xpath: str = "//body",
    ) -> WebElement:
        """Chờ đến khi một phần tử hiển thị có chứa đoạn văn bản mong muốn."""
        escaped = self._xpath_literal(text)
        locator = (By.XPATH, f"{scope_xpath}//*[contains(normalize-space(.), {escaped})]")
        return self.wait_visible(locator, timeout=timeout)

    def scroll_into_view(self, element: WebElement) -> None:
        self.driver.execute_script(
            "arguments[0].scrollIntoView({block: 'center', inline: 'nearest'});",
            element,
        )

    def click(self, locator: Locator, timeout: int | float | None = None) -> None:
        """Click an toàn: tự cuộn vào vùng nhìn thấy và xử lý che khuất bởi header cố định / animation."""
        last_exc: Exception | None = None
        for _ in range(3):
            try:
                element = self.wait_clickable(locator, timeout=timeout)
                self.scroll_into_view(element)
                element.click()
                return
            except ElementClickInterceptedException as exc:
                last_exc = exc
                element = self.wait_visible(locator, timeout=timeout)
                self.driver.execute_script("arguments[0].click();", element)
                return
            except StaleElementReferenceException as exc:
                last_exc = exc
        if last_exc:
            raise last_exc

    def js_click(self, locator: Locator, timeout: int | float | None = None) -> None:
        element = self.wait_present(locator, timeout=timeout)
        self.scroll_into_view(element)
        self.driver.execute_script("arguments[0].click();", element)

    def type_text(
        self,
        locator: Locator,
        text: str,
        clear: bool = True,
        timeout: int | float | None = None,
    ) -> WebElement:
        """Nhập liệu tương thích với Controlled Inputs của React 18/19 trên Windows/macOS/Linux."""
        element = self.wait_visible(locator, timeout=timeout)
        self.scroll_into_view(element)
        try:
            element.click()
        except ElementClickInterceptedException:
            self.driver.execute_script("arguments[0].focus();", element)
        if clear:
            current_val = element.get_attribute("value") or ""
            if current_val:
                element.send_keys(SELECT_ALL_MODIFIER, "a")
                element.send_keys(Keys.BACKSPACE)
            element.clear()
        if text:
            element.send_keys(text)
        return element

    def hover(self, locator: Locator, timeout: int | float | None = None) -> WebElement:
        element = self.wait_visible(locator, timeout=timeout)
        self.scroll_into_view(element)
        ActionChains(self.driver).move_to_element(element).perform()
        return element

    def upload_file(
        self,
        file_input_locator: Locator,
        file_path: str | Path,
        timeout: int | float | None = None,
    ) -> None:
        """Đẩy đường dẫn tuyệt đối chuẩn hóa vào thẻ <input type='file'> (kể cả khi thẻ bị ẩn CSS)."""
        resolved = str(Path(file_path).resolve())
        file_input = self.wait_present(file_input_locator, timeout=timeout)
        file_input.send_keys(resolved)

    def clear_storage_and_reload(self) -> None:
        """Xóa sạch phiên đăng nhập (localStorage / sessionStorage / cookies) trên trình duyệt hiện tại."""
        self.driver.delete_all_cookies()
        self.driver.execute_script("window.localStorage.clear(); window.sessionStorage.clear();")
        self.driver.refresh()

    @staticmethod
    def _xpath_literal(value: str) -> str:
        """Escape chuỗi bất kỳ an toàn cho biểu thức XPath (kể cả chuỗi chứa dấu nháy đơn và nháy kép)."""
        if "'" not in value:
            return f"'{value}'"
        if '"' not in value:
            return f'"{value}"'
        parts = value.split("'")
        joined = ", \"'\", ".join(f"'{part}'" for part in parts)
        return f"concat({joined})"
