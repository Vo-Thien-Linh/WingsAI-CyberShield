"""Page Object cho phân hệ Story (StoryBar, CreateStoryModal, StoryViewerModal) và Thông báo UI."""

from __future__ import annotations

from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys

from config import settings
from pages.base_page import BasePage, Locator


class StoryNotifPage(BasePage):
    """Đóng gói thao tác đăng Story, xem/tương tác Story và kiểm chứng Thông báo trên UI."""

    # --- Navbar ---
    NAV_HOME_TAB: Locator = (By.XPATH, "//header//button[@title='Trang chủ']")
    NAV_NOTIFICATIONS_TAB: Locator = (By.XPATH, "//header//button[@title='Thông báo']")

    # --- StoryBar & CreateStoryModal ---
    CREATE_STORY_CARD: Locator = (
        By.XPATH,
        "//div[contains(@class, 'cursor-pointer') and .//span[normalize-space()='Tạo tin']]",
    )
    TEXT_STORY_MODE_BTN: Locator = (
        By.XPATH,
        "//button[.//h3[normalize-space()='Tạo tin văn bản']]",
    )
    STORY_TEXTAREA: Locator = (
        By.XPATH,
        "//textarea[@placeholder='Bắt đầu nhập nội dung tin...']",
    )
    PUBLISH_STORY_BTN: Locator = (
        By.XPATH,
        "//button[.//span[normalize-space()='Chia sẻ lên tin']]",
    )
    SELF_STORY_CARD: Locator = (
        By.XPATH,
        "//div[contains(@class, 'group/story') and .//span[normalize-space()='Tin của bạn']]",
    )

    # --- StoryViewerModal ---
    STORY_VIEWER_OVERLAY: Locator = (
        By.XPATH,
        "//div[contains(@class, 'fixed') and contains(@class, 'bg-black/95')]",
    )

    # --- NotificationsView ---
    REFRESH_NOTIFICATIONS_BTN: Locator = (By.XPATH, "//button[@title='Làm mới thông báo']")

    def create_text_story(self, text: str) -> None:
        """Tạo Story dạng văn bản từ Trang chủ và chờ thẻ 'Tin của bạn' hiển thị trên StoryBar."""
        self.click(self.NAV_HOME_TAB)
        self.click(self.CREATE_STORY_CARD)
        self.click(self.TEXT_STORY_MODE_BTN)
        self.type_text(self.STORY_TEXTAREA, text)
        self.click(self.PUBLISH_STORY_BTN)

        self.wait_invisible(self.STORY_TEXTAREA, timeout=settings.ai_timeout)
        self.wait_visible(self.SELF_STORY_CARD, timeout=settings.default_timeout)

    def open_story_by_author(self, author_full_name: str) -> None:
        """Làm mới Trang chủ và nhấn vào thẻ Story của tác giả chỉ định để mở StoryViewerModal."""
        self.click(self.NAV_HOME_TAB)
        lit = self._xpath_literal(author_full_name)
        story_card: Locator = (
            By.XPATH,
            f"//div[contains(@class, 'group/story') and .//span[normalize-space()={lit}]]",
        )
        if not self.is_visible(story_card, timeout=4):
            self.refresh()
        self.click(story_card)
        self.wait_visible(self.STORY_VIEWER_OVERLAY)

    def wait_story_text_in_viewer(self, expected_text: str) -> str:
        """Chờ nội dung Story hiển thị trong StoryViewerModal (tự duyệt tới tin mới nhất nếu có nhiều tin)."""
        lit = self._xpath_literal(expected_text)
        target_loc: Locator = (
            By.XPATH,
            f"//div[contains(@class, 'bg-black/95')]//*[contains(normalize-space(), {lit})]",
        )
        # Nếu tác giả có nhiều tin từ lần chạy trước, bấm mũi tên phải để tới tin vừa đăng
        for _ in range(8):
            if self.is_visible(target_loc, timeout=2):
                return self.wait_visible(target_loc).text.strip()
            self.driver.find_element(By.TAG_NAME, "body").send_keys(Keys.ARROW_RIGHT)
            if not self.is_visible(self.STORY_VIEWER_OVERLAY, timeout=1):
                break
        return self.wait_visible(target_loc, timeout=5).text.strip()

    def react_in_story_viewer(self, reaction_label: str = "Yêu thích") -> None:
        """Thả cảm xúc trực tiếp trên StoryViewerModal để kích hoạt thông báo cho chủ Story."""
        btn_loc: Locator = (
            By.XPATH,
            f"//div[contains(@class, 'bg-black/95')]//button[@title={self._xpath_literal(reaction_label)}]",
        )
        self.click(btn_loc)

    def close_story_viewer(self) -> None:
        if self.is_visible(self.STORY_VIEWER_OVERLAY, timeout=1):
            self.driver.find_element(By.TAG_NAME, "body").send_keys(Keys.ESCAPE)
            self.wait_invisible(self.STORY_VIEWER_OVERLAY, timeout=5)

    def open_notifications_and_wait_for_actor(
        self,
        actor_name: str,
        keyword: str = "tin",
    ) -> str:
        """Mở tab Thông báo, làm mới nếu cần và kiểm tra thông báo từ actor_name xuất hiện trên UI."""
        self.click(self.NAV_NOTIFICATIONS_TAB)
        self.wait_visible(self.REFRESH_NOTIFICATIONS_BTN)

        lit_actor = self._xpath_literal(actor_name)
        lit_kw = self._xpath_literal(keyword)
        notif_item: Locator = (
            By.XPATH,
            f"//div[contains(., {lit_actor}) and contains(., {lit_kw}) and .//button[@title='Xóa thông báo này']]",
        )
        for _ in range(3):
            if self.is_visible(notif_item, timeout=4):
                el = self.wait_visible(notif_item)
                self.scroll_into_view(el)
                return el.text.strip()
            self.click(self.REFRESH_NOTIFICATIONS_BTN)

        el = self.wait_visible(notif_item, timeout=settings.default_timeout)
        return el.text.strip()
