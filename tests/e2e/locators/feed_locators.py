"""Locators cho Bảng tin Trang chủ: CreatePostCard, FriendlyNudgeModal, PostCard và CommentModal."""

from selenium.webdriver.common.by import By


class FeedLocators:
    # --- Khung soạn bài viết (CreatePostCard) ---
    COMPOSER_TEXTAREA = (
        By.XPATH,
        "//form[.//span[normalize-space()='Đăng bài' or normalize-space()='Đang đăng...']]//textarea",
    )
    SUBMIT_POST_BTN = (
        By.XPATH,
        "//form//button[.//span[normalize-space()='Đăng bài']]",
    )
    POST_SUCCESS_BANNER = (
        By.XPATH,
        "//form//div[contains(@class, 'bg-emerald-50') and contains(normalize-space(), 'Đăng bài thành công')]",
    )

    # --- Hộp thoại Cảnh báo Kiểm duyệt AI (FriendlyNudgeModal) ---
    NUDGE_MODAL_TITLE = (
        By.XPATH,
        "//h3[contains(normalize-space(), 'Nhắc nhở nhẹ nhàng từ AI')]",
    )
    NUDGE_MODAL_CONTAINER = (
        By.XPATH,
        "//div[.//h3[contains(normalize-space(), 'Nhắc nhở nhẹ nhàng từ AI')] and .//button[contains(normalize-space(), 'Chỉnh sửa lại')]]",
    )
    NUDGE_FORCE_POST_BTN = (
        By.XPATH,
        "//button[normalize-space()='Vẫn tiếp tục đăng']",
    )
    NUDGE_EDIT_BTN = (
        By.XPATH,
        "//button[contains(normalize-space(), 'Chỉnh sửa lại')]",
    )

    # --- Hộp thoại Bình luận bài viết (Comment Modal) ---
    COMMENT_MODAL_CLOSE_BTN = (
        By.XPATH,
        "//button[@aria-label='Đóng hộp thoại bình luận']",
    )
    COMMENT_MODAL_INPUT = (
        By.XPATH,
        "//div[.//button[@aria-label='Đóng hộp thoại bình luận']]//input[contains(@placeholder, 'Bình luận dưới tên') or contains(@placeholder, 'Viết bình luận')]",
    )
    COMMENT_MODAL_SEND_BTN = (
        By.XPATH,
        "//div[.//button[@aria-label='Đóng hộp thoại bình luận']]//button[@aria-label='Gửi bình luận']",
    )

    # --- Thông báo nổi (NotificationToast) khi AI ẩn bài ---
    AI_MODERATION_TOAST = (
        By.XPATH,
        "//*[contains(normalize-space(), 'đã bị AI ẩn') or contains(normalize-space(), 'vi phạm chính sách')]",
    )
