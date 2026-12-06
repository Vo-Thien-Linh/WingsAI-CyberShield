"""Locators cho phân hệ Story (StoryBar, CreateStoryModal, StoryViewerModal) và Thông báo UI."""

from selenium.webdriver.common.by import By


class StoryNotifLocators:
    # --- Navbar ---
    NAV_HOME_TAB = (By.XPATH, "//header//button[@title='Trang chủ']")
    NAV_NOTIFICATIONS_TAB = (By.XPATH, "//header//button[@title='Thông báo']")

    # --- StoryBar & CreateStoryModal ---
    CREATE_STORY_CARD = (
        By.XPATH,
        "//div[contains(@class, 'cursor-pointer') and .//span[normalize-space()='Tạo tin']]",
    )
    TEXT_STORY_MODE_BTN = (
        By.XPATH,
        "//button[.//h3[normalize-space()='Tạo tin văn bản']]",
    )
    STORY_TEXTAREA = (
        By.XPATH,
        "//textarea[@placeholder='Bắt đầu nhập nội dung tin...']",
    )
    PUBLISH_STORY_BTN = (
        By.XPATH,
        "//button[.//span[normalize-space()='Chia sẻ lên tin']]",
    )
    SELF_STORY_CARD = (
        By.XPATH,
        "//div[contains(@class, 'group/story') and .//span[normalize-space()='Tin của bạn']]",
    )

    # --- StoryViewerModal ---
    STORY_VIEWER_OVERLAY = (
        By.XPATH,
        "//div[contains(@class, 'fixed') and contains(@class, 'bg-black/95')]",
    )

    # --- NotificationsView ---
    REFRESH_NOTIFICATIONS_BTN = (By.XPATH, "//button[@title='Làm mới thông báo']")
