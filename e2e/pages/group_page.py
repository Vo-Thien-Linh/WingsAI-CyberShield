"""Page Object cho phân hệ Nhóm cộng đồng (CommunityGroupsView)."""

from __future__ import annotations

from selenium.webdriver.common.by import By

from config import settings
from pages.base_page import BasePage, Locator


class GroupPage(BasePage):
    """Đóng gói thao tác tạo nhóm, xin tham gia, duyệt thành viên và duyệt bài viết trong nhóm."""

    # --- Thanh điều hướng & danh sách nhóm ---
    NAV_GROUPS_TAB: Locator = (By.XPATH, "//header//button[@title='Nhóm']")
    OPEN_CREATE_DIALOG_BTN: Locator = (By.XPATH, "//main//button[contains(normalize-space(), 'Tạo nhóm')]")
    SEARCH_GROUPS_INPUT: Locator = (By.XPATH, "//input[@placeholder='Tìm theo tên hoặc mô tả']")
    BACK_TO_ALL_GROUPS_BTN: Locator = (
        By.XPATH,
        "//main//button[contains(normalize-space(), 'Tất cả nhóm')]",
    )

    # --- Dialog Tạo nhóm mới ---
    CREATE_FORM: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]",
    )
    GROUP_NAME_INPUT: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//input[@placeholder='Ví dụ: Cộng đồng yêu sách']",
    )
    GROUP_DESC_TEXTAREA: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//textarea[contains(@placeholder, 'Nhóm dành cho ai')]",
    )
    GROUP_RULES_TEXTAREA: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//textarea[contains(@placeholder, 'quy tắc ứng xử')]",
    )
    PRIVACY_PRIVATE_BTN: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//button[.//span[contains(normalize-space(), 'Riêng tư')]]",
    )
    APPROVAL_MANUAL_BTN: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//button[.//span[normalize-space()='Quản trị viên duyệt']]",
    )
    SUBMIT_CREATE_GROUP_BTN: Locator = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//button[normalize-space()='Tạo nhóm']",
    )

    # --- Trang chi tiết nhóm ---
    GROUP_NOTICE_BANNER: Locator = (By.XPATH, "//main//div[@role='status']")
    PENDING_MEMBER_BADGE: Locator = (
        By.XPATH,
        "//main//span[normalize-space()='Đang chờ duyệt thành viên']",
    )
    TOGGLE_POST_COMPOSER_BTN: Locator = (
        By.XPATH,
        "//button[@aria-controls='community-group-post-composer']",
    )
    POST_COMPOSER_TEXTAREA: Locator = (By.ID, "community-group-post")
    SUBMIT_GROUP_POST_BTN: Locator = (
        By.XPATH,
        "//form[@id='community-group-post-composer']//button[contains(normalize-space(), 'Gửi chờ duyệt') or contains(normalize-space(), 'Đăng bài') or contains(normalize-space(), 'Đăng thẳng')]",
    )

    # --- Các tab quản lý trong chi tiết nhóm ---
    TAB_POSTS: Locator = (By.XPATH, "//main//button[normalize-space()='Bài viết']")
    TAB_MEMBERS: Locator = (By.XPATH, "//main//button[contains(normalize-space(), 'Thành viên')]")
    TAB_REVIEW_QUEUE: Locator = (By.XPATH, "//main//button[contains(normalize-space(), 'Chờ duyệt')]")
    TAB_MEMBER_REQUESTS: Locator = (
        By.XPATH,
        "//main//button[starts-with(normalize-space(), 'Xin tham gia')]",
    )

    def open_groups_directory(self) -> None:
        self.click(self.NAV_GROUPS_TAB)
        if self.is_visible(self.BACK_TO_ALL_GROUPS_BTN, timeout=1.5):
            self.click(self.BACK_TO_ALL_GROUPS_BTN)
        self.wait_visible(self.SEARCH_GROUPS_INPUT)

    def create_private_manual_group(
        self,
        name: str,
        description: str = "Nhóm kiểm thử tự động E2E Selenium",
        rules: str = "Tôn trọng cộng đồng, trao đổi văn minh.",
    ) -> None:
        """Tạo nhóm Riêng tư với chế độ Quản trị viên duyệt bài thủ công."""
        self.open_groups_directory()
        self.click(self.OPEN_CREATE_DIALOG_BTN)
        self.wait_visible(self.CREATE_FORM)

        self.type_text(self.GROUP_NAME_INPUT, name)
        self.type_text(self.GROUP_DESC_TEXTAREA, description)
        self.type_text(self.GROUP_RULES_TEXTAREA, rules)
        self.click(self.PRIVACY_PRIVATE_BTN)
        self.click(self.APPROVAL_MANUAL_BTN)
        self.click(self.SUBMIT_CREATE_GROUP_BTN)

        # Sau khi tạo thành công, giao diện tự mở trang chi tiết nhóm vừa tạo
        self.wait_visible((By.XPATH, f"//main//h1[normalize-space()={self._xpath_literal(name)}]"))

    def search_and_open_group(self, group_name: str) -> None:
        """Quay về danh sách nhóm, tìm theo tên và mở trang chi tiết để nạp lại dữ liệu mới nhất."""
        self.open_groups_directory()
        self.type_text(self.SEARCH_GROUPS_INPUT, group_name)
        lit = self._xpath_literal(group_name)
        open_btn: Locator = (
            By.XPATH,
            f"//article[.//h3[normalize-space()={lit}]]//button[normalize-space()='Xem nhóm']",
        )
        self.click(open_btn)
        self.wait_visible((By.XPATH, f"//main//h1[normalize-space()={lit}]"))

    def search_and_request_join_private_group(self, group_name: str) -> None:
        """Tìm nhóm Riêng tư và nhấn 'Xin tham gia', xác nhận trạng thái chờ duyệt thành viên."""
        self.open_groups_directory()
        self.type_text(self.SEARCH_GROUPS_INPUT, group_name)
        lit = self._xpath_literal(group_name)
        join_btn: Locator = (
            By.XPATH,
            f"//article[.//h3[normalize-space()={lit}]]//button[normalize-space()='Xin tham gia']",
        )
        self.click(join_btn)
        self.wait_visible(self.PENDING_MEMBER_BADGE)

    def open_member_requests_and_approve(self, member_full_name: str) -> None:
        """Mở tab 'Xin tham gia' trong nhóm và bấm 'Duyệt' cho thành viên chỉ định."""
        self.click(self.TAB_MEMBER_REQUESTS)
        lit = self._xpath_literal(member_full_name)
        member_card: Locator = (
            By.XPATH,
            f"//article[contains(., {lit}) and .//button[normalize-space()='Duyệt']]",
        )
        self.wait_visible(member_card)
        approve_btn: Locator = (
            By.XPATH,
            f"//article[contains(., {lit})]//button[normalize-space()='Duyệt']",
        )
        self.click(approve_btn)
        self.wait_invisible(member_card)

    def submit_member_post_for_approval(self, content: str) -> str:
        """Thành viên mở khung soạn bài trong nhóm và gửi bài vào hàng đợi chờ duyệt."""
        toggle_btn = self.wait_visible(self.TOGGLE_POST_COMPOSER_BTN)
        if toggle_btn.get_attribute("aria-expanded") != "true":
            self.click(self.TOGGLE_POST_COMPOSER_BTN)

        self.type_text(self.POST_COMPOSER_TEXTAREA, content)
        self.click(self.SUBMIT_GROUP_POST_BTN)

        notice_el = self.wait_visible(self.GROUP_NOTICE_BANNER, timeout=settings.ai_timeout)
        return notice_el.text.strip()

    def open_review_queue_and_approve_post(self, unique_post_content: str) -> str:
        """Chủ nhóm mở tab 'Chờ duyệt', tìm đúng bài viết và nhấn 'Duyệt bài'."""
        self.click(self.TAB_REVIEW_QUEUE)
        lit = self._xpath_literal(unique_post_content)
        review_card: Locator = (
            By.XPATH,
            f"//article[contains(., {lit}) and .//button[contains(normalize-space(), 'Duyệt bài')]]",
        )
        self.wait_visible(review_card)
        approve_btn: Locator = (
            By.XPATH,
            f"//article[contains(., {lit})]//button[contains(normalize-space(), 'Duyệt bài')]",
        )
        self.click(approve_btn)
        self.wait_invisible(review_card, timeout=settings.ai_timeout)
        return self.wait_visible(self.GROUP_NOTICE_BANNER).text.strip()

    def verify_post_visible_in_group_feed(self, unique_post_content: str) -> str:
        """Chuyển sang tab 'Bài viết' của nhóm và xác nhận bài đã được đăng công khai trong nhóm."""
        self.click(self.TAB_POSTS)
        lit = self._xpath_literal(unique_post_content)
        post_el = self.wait_visible((By.XPATH, f"//main//*[contains(normalize-space(), {lit})]"))
        self.scroll_into_view(post_el)
        return post_el.text.strip()
