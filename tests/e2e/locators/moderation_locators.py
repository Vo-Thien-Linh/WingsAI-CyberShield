"""Locators cho luồng User gửi Report / Appeal và Admin xử lý trên ModeratorView."""

from selenium.webdriver.common.by import By


class ModerationLocators:
    # --- User: ReportModal ---
    REPORT_MODAL_HEADING = (
        By.XPATH,
        "//h2[.//span[normalize-space()='Báo cáo vi phạm tiêu chuẩn']]",
    )
    REPORT_DETAILS_TEXTAREA = (
        By.XPATH,
        "//div[.//span[normalize-space()='Báo cáo vi phạm tiêu chuẩn']]//textarea",
    )
    REPORT_SUBMIT_BTN = (
        By.XPATH,
        "//button[@type='submit' and .//span[normalize-space()='Gửi Báo Cáo']]",
    )
    REPORT_SUCCESS_HEADING = (
        By.XPATH,
        "//h3[normalize-space()='Báo cáo đã được tiếp nhận!']",
    )

    # --- User: AppealModal ---
    APPEAL_MODAL_HEADING = (
        By.XPATH,
        "//h2[contains(normalize-space(), 'Khiếu nại phán quyết AI')]",
    )
    APPEAL_REASON_TEXTAREA = (
        By.XPATH,
        "//div[.//h2[contains(normalize-space(), 'Khiếu nại phán quyết AI')]]//textarea",
    )
    APPEAL_SUBMIT_BTN = (
        By.XPATH,
        "//button[@type='submit' and .//span[normalize-space()='Gửi Đơn Khiếu Nại']]",
    )
    APPEAL_SUCCESS_HEADING = (
        By.XPATH,
        "//h3[normalize-space()='Đơn khiếu nại đã được gửi!']",
    )

    # --- User: Post menu items ---
    MENU_REPORT_POST_ITEM = (
        By.XPATH,
        "//div[@role='menu']//button[.//span[normalize-space()='Báo cáo bài viết này']]",
    )
    MENU_APPEAL_AI_ITEM = (
        By.XPATH,
        "//div[@role='menu']//button[.//span[normalize-space()='Khiếu nại kiểm duyệt AI']]",
    )

    # --- Admin: AdminDashboardView -> ModeratorView ---
    NAV_ADMIN_BTN = (By.ID, "nav-privileged-btn")
    OPEN_MODERATION_BTN = (
        By.XPATH,
        "//button[.//span[normalize-space()='Mở khu vực kiểm duyệt' or normalize-space()='Mở trang kiểm duyệt']]",
    )
    MODERATION_HEADING = (
        By.XPATH,
        "//h1[contains(normalize-space(), 'Khu vực kiểm duyệt')]",
    )
    TAB_APPEALS_BTN = (By.XPATH, "//button[.//span[normalize-space()='Khiếu nại']]")
    TAB_REPORTS_BTN = (By.XPATH, "//button[.//span[normalize-space()='Báo cáo']]")
    REFRESH_REPORTS_BTN = (
        By.XPATH,
        "//button[@title='Tải lại danh sách báo cáo mới nhất từ hệ thống']",
    )

    # --- Admin: AppealResolutionModal ---
    APPEAL_RESOLVE_NOTES = (
        By.XPATH,
        "//form[.//button[contains(normalize-space(), 'Tiếp tục chấp thuận khiếu nại')]]//textarea",
    )
    APPEAL_CONTINUE_APPROVE_BTN = (
        By.XPATH,
        "//button[@type='submit' and normalize-space()='Tiếp tục chấp thuận khiếu nại']",
    )
    APPEAL_FINAL_CONFIRM_BTN = (
        By.XPATH,
        "//button[@type='button' and normalize-space()='Xác nhận chấp nhận khiếu nại']",
    )

    # --- Admin: ReportResolutionModal ---
    REPORT_RESOLVE_HEADING = (
        By.XPATH,
        "//h3[normalize-space()='Xử lý báo cáo vi phạm']",
    )
    REPORT_DISMISS_RADIO_LABEL = (
        By.XPATH,
        "//label[.//input[@name='decision' and @value='dismissed']]",
    )
    REPORT_RESOLVE_NOTES = (
        By.XPATH,
        "//div[.//h3[normalize-space()='Xử lý báo cáo vi phạm']]//textarea",
    )
    REPORT_RESOLVE_SUBMIT_BTN = (
        By.XPATH,
        "//button[@type='submit' and contains(normalize-space(), 'Xác nhận Báo Cáo Sai')]",
    )
