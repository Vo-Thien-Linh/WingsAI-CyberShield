"""Locators cho phân hệ Nhóm cộng đồng (CommunityGroupsView)."""

from selenium.webdriver.common.by import By


class GroupLocators:
    # --- Thanh điều hướng & danh sách nhóm ---
    NAV_GROUPS_TAB = (By.XPATH, "//header//button[@title='Nhóm']")
    OPEN_CREATE_DIALOG_BTN = (By.XPATH, "//main//button[contains(normalize-space(), 'Tạo nhóm')]")
    SEARCH_GROUPS_INPUT = (By.XPATH, "//input[@placeholder='Tìm theo tên hoặc mô tả']")
    BACK_TO_ALL_GROUPS_BTN = (
        By.XPATH,
        "//main//button[contains(normalize-space(), 'Tất cả nhóm')]",
    )

    # --- Dialog Tạo nhóm mới ---
    CREATE_FORM = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]",
    )
    GROUP_NAME_INPUT = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//input[@placeholder='Ví dụ: Cộng đồng yêu sách']",
    )
    GROUP_DESC_TEXTAREA = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//textarea[contains(@placeholder, 'Nhóm dành cho ai')]",
    )
    GROUP_RULES_TEXTAREA = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//textarea[contains(@placeholder, 'quy tắc ứng xử')]",
    )
    PRIVACY_PRIVATE_BTN = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//button[.//span[contains(normalize-space(), 'Riêng tư')]]",
    )
    APPROVAL_MANUAL_BTN = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//button[.//span[normalize-space()='Quản trị viên duyệt']]",
    )
    SUBMIT_CREATE_GROUP_BTN = (
        By.XPATH,
        "//form[.//h2[normalize-space()='Tạo nhóm mới']]//button[normalize-space()='Tạo nhóm']",
    )

    # --- Trang chi tiết nhóm ---
    GROUP_NOTICE_BANNER = (By.XPATH, "//main//div[@role='status']")
    PENDING_MEMBER_BADGE = (
        By.XPATH,
        "//main//span[normalize-space()='Đang chờ duyệt thành viên']",
    )
    TOGGLE_POST_COMPOSER_BTN = (
        By.XPATH,
        "//button[@aria-controls='community-group-post-composer']",
    )
    POST_COMPOSER_TEXTAREA = (By.ID, "community-group-post")
    SUBMIT_GROUP_POST_BTN = (
        By.XPATH,
        "//form[@id='community-group-post-composer']//button[contains(normalize-space(), 'Gửi chờ duyệt') or contains(normalize-space(), 'Đăng bài') or contains(normalize-space(), 'Đăng thẳng')]",
    )

    # --- Các tab quản lý trong chi tiết nhóm ---
    TAB_POSTS = (By.XPATH, "//main//button[normalize-space()='Bài viết']")
    TAB_MEMBERS = (By.XPATH, "//main//button[contains(normalize-space(), 'Thành viên')]")
    TAB_REVIEW_QUEUE = (By.XPATH, "//main//button[contains(normalize-space(), 'Chờ duyệt')]")
    TAB_MEMBER_REQUESTS = (
        By.XPATH,
        "//main//button[starts-with(normalize-space(), 'Xin tham gia')]",
    )
