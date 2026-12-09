"""Page Object cho phân hệ Tin nhắn 1-1 và Thu hồi tin nhắn (MessagesView + FriendsView)."""

from __future__ import annotations

from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys

from locators.message_locators import MessageLocators
from pages.base_page import BasePage, Locator


class MessagePage(BasePage, MessageLocators):
    """Đóng gói thao tác mở hội thoại 1-1, gửi tin nhắn và thu hồi tin nhắn realtime."""

    def _click_nav_tab(self, desktop_locator: Locator, mobile_label: str) -> None:
        """Click tab điều hướng trên Header (desktop >= md) hoặc tự động fallback sang BottomNav (màn hình hẹp < md)."""
        if self.is_visible(desktop_locator, timeout=3):
            self.click(desktop_locator)
            return
        lit = self._xpath_literal(mobile_label)
        bottom_nav_btn: Locator = (
            By.XPATH,
            f"//nav[@aria-label='Thanh điều hướng dưới']//button[.//span[normalize-space()={lit}]]",
        )
        self.click(bottom_nav_btn)

    def open_direct_chat_with(self, friend_full_name: str) -> None:
        """
        Mở hội thoại 1-1 với bạn bè:
        - Ưu tiên chọn trực tiếp ở danh sách bên trái trong tab Tin nhắn.
        - Nếu DB vừa reset chưa có hội thoại nào, tự động qua tab Bạn bè -> bấm 'Nhắn tin'.
        """
        self._click_nav_tab(self.NAV_MESSAGES_TAB, "Tin nhắn")
        lit = self._xpath_literal(friend_full_name)
        sidebar_conv: Locator = (
            By.XPATH,
            f"//button[.//h3[contains(normalize-space(), {lit})]]",
        )
        if self.is_visible(sidebar_conv, timeout=2.5):
            self.click(sidebar_conv)
        else:
            self._click_nav_tab(self.NAV_FRIENDS_TAB, "Bạn bè")
            self.click(self.FRIENDS_ALL_TAB)
            friend_msg_btn: Locator = (
                By.XPATH,
                f"//div[.//h4[normalize-space()={lit}]]//button[contains(normalize-space(), 'Nhắn tin')]",
            )
            self.click(friend_msg_btn)

        self.wait_visible(self.CHAT_INPUT)

    def send_text_message(self, text: str) -> None:
        """Gửi tin nhắn văn bản trong khung chat 1-1 hiện tại và chờ bong bóng tin nhắn xuất hiện."""
        inp = self.type_text(self.CHAT_INPUT, text)
        if self.is_visible(self.CHAT_SEND_BTN, timeout=1.5):
            self.click(self.CHAT_SEND_BTN)
        else:
            inp.send_keys(Keys.ENTER)
        self.wait_message_visible(text)

    def message_bubble_locator(self, text: str) -> Locator:
        lit = self._xpath_literal(text)
        return (By.XPATH, f"//div[contains(@class, 'group/bubble') and contains(., {lit})]")

    def wait_message_visible(self, text: str, timeout: float | None = None):
        return self.wait_visible(self.message_bubble_locator(text), timeout=timeout)

    def wait_message_gone(self, text: str, timeout: float | None = None) -> bool:
        return self.wait_invisible(self.message_bubble_locator(text), timeout=timeout)

    def recall_message(self, text: str) -> None:
        """Hover lên tin nhắn của mình -> bấm nút 'Thu hồi' -> xác nhận trên Modal."""
        bubble_loc = self.message_bubble_locator(text)
        self.hover(bubble_loc)

        lit = self._xpath_literal(text)
        recall_btn_loc: Locator = (
            By.XPATH,
            f"//div[contains(@class, 'group/bubble') and contains(., {lit})]"
            f"//button[@title='Thu hồi tin nhắn này']",
        )
        recall_btn = self.wait_present(recall_btn_loc)
        self.driver.execute_script("arguments[0].click();", recall_btn)

        self.wait_visible(self.RECALL_MODAL_HEADING)
        self.click(self.RECALL_CONFIRM_BTN)
        self.wait_invisible(self.RECALL_MODAL_HEADING)
        self.wait_message_gone(text)

    def count_recalled_bubbles(self) -> int:
        return len(self.driver.find_elements(*self.RECALLED_PLACEHOLDER))
