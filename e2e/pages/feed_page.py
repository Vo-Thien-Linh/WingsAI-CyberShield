"""Page Object cho Bảng tin Trang chủ: Đăng bài, Kiểm duyệt AI, Thả cảm xúc và Bình luận."""

from __future__ import annotations

from selenium.webdriver.common.by import By
from selenium.webdriver.remote.webelement import WebElement

from config import settings
from pages.base_page import BasePage, Locator


class FeedPage(BasePage):
    """Đóng gói các thao tác trên CreatePostCard, FriendlyNudgeModal, PostCard và CommentModal."""

    # --- Khung soạn bài viết (CreatePostCard) ---
    COMPOSER_TEXTAREA: Locator = (
        By.XPATH,
        "//form[.//span[normalize-space()='Đăng bài' or normalize-space()='Đang đăng...']]//textarea",
    )
    SUBMIT_POST_BTN: Locator = (
        By.XPATH,
        "//form//button[.//span[normalize-space()='Đăng bài']]",
    )
    POST_SUCCESS_BANNER: Locator = (
        By.XPATH,
        "//form//div[contains(@class, 'bg-emerald-50') and contains(normalize-space(), 'Đăng bài thành công')]",
    )

    # --- Hộp thoại Cảnh báo Kiểm duyệt AI (FriendlyNudgeModal) ---
    NUDGE_MODAL_TITLE: Locator = (
        By.XPATH,
        "//h3[contains(normalize-space(), 'Nhắc nhở nhẹ nhàng từ AI')]",
    )
    NUDGE_MODAL_CONTAINER: Locator = (
        By.XPATH,
        "//div[.//h3[contains(normalize-space(), 'Nhắc nhở nhẹ nhàng từ AI')] and .//button[contains(normalize-space(), 'Chỉnh sửa lại')]]",
    )
    NUDGE_FORCE_POST_BTN: Locator = (
        By.XPATH,
        "//button[normalize-space()='Vẫn tiếp tục đăng']",
    )
    NUDGE_EDIT_BTN: Locator = (
        By.XPATH,
        "//button[contains(normalize-space(), 'Chỉnh sửa lại')]",
    )

    # --- Hộp thoại Bình luận bài viết (Comment Modal) ---
    COMMENT_MODAL_CLOSE_BTN: Locator = (
        By.XPATH,
        "//button[@aria-label='Đóng hộp thoại bình luận']",
    )
    COMMENT_MODAL_INPUT: Locator = (
        By.XPATH,
        "//div[.//button[@aria-label='Đóng hộp thoại bình luận']]//input[contains(@placeholder, 'Bình luận dưới tên') or contains(@placeholder, 'Viết bình luận')]",
    )
    COMMENT_MODAL_SEND_BTN: Locator = (
        By.XPATH,
        "//div[.//button[@aria-label='Đóng hộp thoại bình luận']]//button[@aria-label='Gửi bình luận']",
    )

    # --- Thông báo nổi (NotificationToast) khi AI ẩn bài ---
    AI_MODERATION_TOAST: Locator = (
        By.XPATH,
        "//*[contains(normalize-space(), 'đã bị AI ẩn') or contains(normalize-space(), 'vi phạm chính sách')]",
    )

    def post_card_locator(self, unique_text: str) -> Locator:
        """Định vị thẻ bài viết ngoài Bảng tin (có id='post-<id>') chứa đoạn văn bản duy nhất."""
        lit = self._xpath_literal(unique_text)
        return (By.XPATH, f"//div[starts-with(@id, 'post-') and contains(., {lit})]")

    def compose_and_click_submit(self, content: str) -> None:
        """Nhập nội dung bài viết vào khung đăng bài và nhấn Đăng bài."""
        self.type_text(self.COMPOSER_TEXTAREA, content)
        self.click(self.SUBMIT_POST_BTN)

    def create_clean_post_and_wait_on_feed(self, content: str) -> WebElement:
        """Đăng bài viết sạch và chờ bài xuất hiện công khai trên Bảng tin."""
        self.compose_and_click_submit(content)
        self.wait_visible(self.POST_SUCCESS_BANNER, timeout=settings.ai_timeout)
        return self.wait_visible(self.post_card_locator(content), timeout=settings.default_timeout)

    def react_to_post(self, unique_post_text: str, reaction_label: str = "Yêu thích") -> None:
        """
        Rê chuột vào nút Thích của bài viết để mở thanh 6 cảm xúc và chọn cảm xúc mong muốn
        (ví dụ: 'Yêu thích', 'Haha', 'Wow'...), tránh cuộn trang khi PortalPopover đang mở.
        """
        lit_post = self._xpath_literal(unique_post_text)
        like_trigger: Locator = (
            By.XPATH,
            f"//div[starts-with(@id, 'post-') and contains(., {lit_post})]"
            f"//button[.//span[normalize-space()='Thích']]",
        )
        trigger_el = self.wait_visible(like_trigger)
        self.scroll_into_view(trigger_el)
        self.hover(like_trigger)

        reaction_option: Locator = (
            By.XPATH,
            f"//button[@title={self._xpath_literal(reaction_label)}]",
        )
        if self.is_visible(reaction_option, timeout=2.5):
            option_el = self.wait_present(reaction_option)
            self.driver.execute_script("arguments[0].click();", option_el)
        else:
            self.driver.execute_script("arguments[0].click();", trigger_el)

        # Chờ bộ đếm cảm xúc trên bài cập nhật lên 1 cảm xúc
        reacted_badge: Locator = (
            By.XPATH,
            f"//div[starts-with(@id, 'post-') and contains(., {lit_post})]"
            f"//*[contains(normalize-space(), '1 cảm xúc')]",
        )
        self.wait_visible(reacted_badge)

    def get_post_card_text(self, unique_post_text: str) -> str:
        return self.wait_visible(self.post_card_locator(unique_post_text)).text

    def open_comments_and_submit(self, unique_post_text: str, comment_text: str) -> str:
        """Mở hộp thoại Bình luận của bài viết, gửi bình luận mới và trả về nội dung hiển thị trong modal."""
        lit_post = self._xpath_literal(unique_post_text)
        comment_btn: Locator = (
            By.XPATH,
            f"//div[starts-with(@id, 'post-') and contains(., {lit_post})]"
            f"//button[.//span[normalize-space()='Bình luận']]",
        )
        self.click(comment_btn)
        self.wait_visible(self.COMMENT_MODAL_CLOSE_BTN)

        self.type_text(self.COMMENT_MODAL_INPUT, comment_text)
        self.click(self.COMMENT_MODAL_SEND_BTN)

        comment_in_modal: Locator = (
            By.XPATH,
            f"//div[.//button[@aria-label='Đóng hộp thoại bình luận']]"
            f"//*[contains(normalize-space(), {self._xpath_literal(comment_text)})]",
        )
        el = self.wait_visible(comment_in_modal, timeout=settings.ai_timeout)
        return el.text.strip()

    def close_comment_modal(self) -> None:
        if self.is_visible(self.COMMENT_MODAL_CLOSE_BTN, timeout=2):
            self.click(self.COMMENT_MODAL_CLOSE_BTN)
            self.wait_invisible(self.COMMENT_MODAL_CLOSE_BTN)

    def wait_for_ai_nudge_warning(self) -> str:
        """Chờ hộp thoại Nhắc nhở nhẹ nhàng từ AI xuất hiện khi đăng bài có ngôn từ vi phạm."""
        self.wait_visible(self.NUDGE_MODAL_TITLE, timeout=settings.ai_timeout)
        container = self.wait_visible(self.NUDGE_MODAL_CONTAINER)
        return container.text.strip()

    def confirm_force_post_after_nudge(self) -> None:
        """Bấm 'Vẫn tiếp tục đăng' trên hộp thoại cảnh báo AI để kiểm chứng cơ chế giữ/ẩn bài vi phạm."""
        self.click(self.NUDGE_FORCE_POST_BTN)
        self.wait_invisible(self.NUDGE_MODAL_TITLE, timeout=settings.ai_timeout)

    def is_post_visible_on_public_feed(self, unique_post_text: str, timeout: float = 3.0) -> bool:
        return self.is_visible(self.post_card_locator(unique_post_text), timeout=timeout)
