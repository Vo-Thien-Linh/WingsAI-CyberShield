"""Locators cho phân hệ Tin nhắn 1-1 và Thu hồi tin nhắn (MessagesView + FriendsView)."""

from selenium.webdriver.common.by import By


class MessageLocators:
    NAV_MESSAGES_TAB = (By.XPATH, "//header//button[@title='Tin nhắn']")
    NAV_FRIENDS_TAB = (By.XPATH, "//header//button[@title='Bạn bè']")
    FRIENDS_ALL_TAB = (By.XPATH, "//button[contains(normalize-space(), 'Tất cả bạn bè')]")

    CHAT_INPUT = (By.XPATH, "//input[contains(@placeholder, 'Nhắn tin cho')]")
    CHAT_SEND_BTN = (
        By.XPATH,
        "//form//button[@type='submit' and contains(@title, 'Gửi tin nhắn')]",
    )

    RECALL_MODAL_HEADING = (By.XPATH, "//h3[normalize-space()='Thu hồi tin nhắn?']")
    RECALL_CONFIRM_BTN = (
        By.XPATH,
        "//div[contains(@class, 'max-w-sm') and .//h3[normalize-space()='Thu hồi tin nhắn?']]"
        "//button[contains(@class, 'bg-rose-600') and .//span[normalize-space()='Thu hồi']]",
    )
    RECALLED_PLACEHOLDER = (
        By.XPATH,
        "//div[contains(@class, 'group/bubble')]//span[normalize-space()='Tin nhắn đã được thu hồi']",
    )
