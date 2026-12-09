"""Page Object cho luồng User gửi Report / Appeal và Admin xử lý trên ModeratorView."""

from __future__ import annotations

from selenium.webdriver.common.by import By

from config import settings
from locators.moderation_locators import ModerationLocators
from pages.base_page import BasePage, Locator


class ModerationPage(BasePage, ModerationLocators):
    """Đóng gói thao tác gửi Báo cáo, gửi Khiếu nại AI (User) và xử lý trên Khu vực kiểm duyệt (Admin)."""

    def _open_post_menu(self, unique_post_text: str) -> None:
        lit = self._xpath_literal(unique_post_text)
        menu_btn: Locator = (
            By.XPATH,
            f"//div[starts-with(@id, 'post-') and contains(., {lit})]"
            f"//button[@title='Tùy chọn bài viết']",
        )
        self.click(menu_btn)

    def submit_post_report(self, unique_post_text: str, details: str) -> None:
        """Mở menu '...' trên bài viết của người khác -> chọn 'Báo cáo bài viết này' -> gửi Report."""
        self._open_post_menu(unique_post_text)
        report_item: Locator = (
            By.XPATH,
            "//div[@role='menu']//button[.//span[normalize-space()='Báo cáo bài viết này']]",
        )
        self.click(report_item)
        self.wait_visible(self.REPORT_MODAL_HEADING)

        self.type_text(self.REPORT_DETAILS_TEXTAREA, details)
        self.click(self.REPORT_SUBMIT_BTN)
        # ReportModal hiển thị thông báo thành công rồi tự đóng sau 1.5s -> chấp nhận cả 2 trạng thái đã thấy heading hoặc modal đã tự đóng
        self.wait_until(
            lambda d: (
                bool(d.find_elements(*self.REPORT_SUCCESS_HEADING))
                or not bool(d.find_elements(*self.REPORT_MODAL_HEADING))
            ),
            timeout=10,
            message="Modal báo cáo không xác nhận thành công hoặc không tự đóng sau khi gửi.",
        )
        self.wait_invisible(self.REPORT_MODAL_HEADING, timeout=10)

    def submit_ai_post_appeal(self, unique_post_text: str, appeal_reason: str) -> None:
        """Mở menu '...' trên bài viết bị AI gắn nhãn -> chọn 'Khiếu nại kiểm duyệt AI' -> gửi Appeal."""
        self._open_post_menu(unique_post_text)
        appeal_item: Locator = (
            By.XPATH,
            "//div[@role='menu']//button[.//span[normalize-space()='Khiếu nại kiểm duyệt AI']]",
        )
        self.click(appeal_item)
        self.wait_visible(self.APPEAL_MODAL_HEADING)

        self.type_text(self.APPEAL_REASON_TEXTAREA, appeal_reason)
        self.click(self.APPEAL_SUBMIT_BTN)
        self.wait_until(
            lambda d: (
                bool(d.find_elements(*self.APPEAL_SUCCESS_HEADING))
                or not bool(d.find_elements(*self.APPEAL_MODAL_HEADING))
            ),
            timeout=10,
            message="Modal khiếu nại không xác nhận thành công hoặc không tự đóng sau khi gửi.",
        )
        self.wait_invisible(self.APPEAL_MODAL_HEADING, timeout=10)

    def open_admin_moderation_area(self) -> None:
        """Từ phiên Admin, mở giao diện Khu vực kiểm duyệt (ModeratorView)."""
        if self.is_visible(self.MODERATION_HEADING, timeout=2):
            return
        if not self.is_visible(self.OPEN_MODERATION_BTN, timeout=3):
            self.click(self.NAV_ADMIN_BTN)
        self.click(self.OPEN_MODERATION_BTN)
        self.wait_visible(self.MODERATION_HEADING)

    def approve_appeal_by_marker(self, marker_text: str, admin_note: str) -> str:
        """Trên tab Khiếu nại, tìm đúng đơn khiếu nại theo marker và duyệt chấp nhận (2 bước xác nhận)."""
        self.click(self.TAB_APPEALS_BTN)
        lit = self._xpath_literal(marker_text)
        resolve_btn: Locator = (
            By.XPATH,
            f"//tr[contains(., {lit})]//button[.//span[normalize-space()='Xử lý khiếu nại']]",
        )
        if not self.is_visible(resolve_btn, timeout=4):
            self.refresh()
            self.open_admin_moderation_area()
            self.click(self.TAB_APPEALS_BTN)

        self.click(resolve_btn)
        self.wait_visible(self.APPEAL_CONTINUE_APPROVE_BTN)
        self.type_text(self.APPEAL_RESOLVE_NOTES, admin_note)
        self.click(self.APPEAL_CONTINUE_APPROVE_BTN)

        self.wait_visible(self.APPEAL_FINAL_CONFIRM_BTN)
        self.click(self.APPEAL_FINAL_CONFIRM_BTN)
        self.wait_invisible(self.APPEAL_FINAL_CONFIRM_BTN, timeout=settings.default_timeout)

        # Kiểm tra dòng khiếu nại đã cập nhật trạng thái 'Đã chấp nhận'
        approved_row: Locator = (
            By.XPATH,
            f"//tr[contains(., {lit}) and contains(., 'Đã chấp nhận')]",
        )
        row_el = self.wait_visible(approved_row, timeout=settings.default_timeout)
        self.scroll_into_view(row_el)
        return row_el.text.strip()

    def dismiss_report_by_marker(self, marker_text: str, admin_note: str) -> str:
        """Trên tab Báo cáo, tìm đúng báo cáo theo marker và xử lý trên ReportResolutionModal."""
        self.click(self.TAB_REPORTS_BTN)
        lit = self._xpath_literal(marker_text)
        report_card_btn: Locator = (
            By.XPATH,
            f"//div[contains(@class, 'py-4') and contains(., {lit})]"
            f"//button[.//span[normalize-space()='Xử lý báo cáo']]",
        )
        if not self.is_visible(report_card_btn, timeout=5):
            if self.is_visible(self.REFRESH_REPORTS_BTN, timeout=2):
                self.click(self.REFRESH_REPORTS_BTN)
        if not self.is_visible(report_card_btn, timeout=5):
            self.refresh()
            self.open_admin_moderation_area()
            self.click(self.TAB_REPORTS_BTN)
        self.click(report_card_btn)
        self.wait_visible(self.REPORT_RESOLVE_HEADING)

        self.click(self.REPORT_DISMISS_RADIO_LABEL)
        self.type_text(self.REPORT_RESOLVE_NOTES, admin_note)
        self.click(self.REPORT_RESOLVE_SUBMIT_BTN)
        self.wait_invisible(self.REPORT_RESOLVE_HEADING, timeout=settings.default_timeout)

        resolved_card: Locator = (
            By.XPATH,
            f"//div[contains(@class, 'py-4') and contains(., {lit}) and contains(., 'Báo cáo SAI')]",
        )
        card_el = self.wait_visible(resolved_card, timeout=settings.default_timeout)
        self.scroll_into_view(card_el)
        return card_el.text.strip()
