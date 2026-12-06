"""Cấu hình trung tâm và tài khoản kiểm thử cho bộ E2E Selenium (đọc từ .env / biến môi trường)."""

from __future__ import annotations

import os
import time
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Đường dẫn tương đối tính từ vị trí file này -> chạy được trên mọi máy / hệ điều hành
E2E_DIR: Path = Path(__file__).resolve().parent
PROJECT_ROOT: Path = E2E_DIR.parent.parent
REPORTS_DIR: Path = E2E_DIR / "reports"
SCREENSHOTS_DIR: Path = REPORTS_DIR / "screenshots"
FIXTURES_DIR: Path = E2E_DIR / "fixtures"

# Nạp tests/e2e/.env nếu người chạy có tạo riêng (không ghi đè biến môi trường truyền từ terminal/CI)
load_dotenv(E2E_DIR / ".env", override=False)


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return int(raw.strip())


def _env_str(name: str, default: str) -> str:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip()


@dataclass(frozen=True)
class E2ESettings:
    base_url: str
    api_url: str
    browser: str
    headless: bool
    browser_width: int
    browser_height: int
    default_timeout: int
    ai_timeout: int
    skip_health_check: bool


@dataclass(frozen=True)
class SeedAccount:
    user_id: str
    username: str
    email: str
    phone: str
    password: str
    full_name: str
    role: str = "USER"


settings = E2ESettings(
    base_url=_env_str("BASE_URL", "http://localhost:5173").rstrip("/"),
    api_url=_env_str("API_URL", "http://127.0.0.1:5000").rstrip("/"),
    browser=_env_str("BROWSER", "chrome").lower(),
    headless=_env_bool("HEADLESS", default=False),
    browser_width=_env_int("BROWSER_WIDTH", default=1440),
    browser_height=_env_int("BROWSER_HEIGHT", default=900),
    default_timeout=_env_int("DEFAULT_TIMEOUT", default=15),
    ai_timeout=_env_int("AI_TIMEOUT", default=35),
    skip_health_check=_env_bool("SKIP_HEALTH_CHECK", default=False),
)

# Mặc định khớp với database/seed.sql (Staging); mọi giá trị đều ghi đè được qua tests/e2e/.env
SEED_PASSWORD = _env_str("SEED_PASSWORD", "Password123")

USER_A = SeedAccount(
    user_id=_env_str("USER_A_ID", "a0000000-0000-0000-0000-000000000001"),
    username=_env_str("USER_A_USERNAME", "linh.vothien.16"),
    email=_env_str("USER_A_EMAIL", "linh.vothien@example.com"),
    phone=_env_str("USER_A_PHONE", "0912345678"),
    password=_env_str("USER_A_PASSWORD", SEED_PASSWORD),
    full_name=_env_str("USER_A_NAME", "Võ Thiện Linh"),
    role="USER",
)

USER_B = SeedAccount(
    user_id=_env_str("USER_B_ID", "a0000000-0000-0000-0000-000000000002"),
    username=_env_str("USER_B_USERNAME", "thutrang_le"),
    email=_env_str("USER_B_EMAIL", "thutrang@example.com"),
    phone=_env_str("USER_B_PHONE", "0987654321"),
    password=_env_str("USER_B_PASSWORD", SEED_PASSWORD),
    full_name=_env_str("USER_B_NAME", "Lê Thu Trang"),
    role="USER",
)

USER_C = SeedAccount(
    user_id=_env_str("USER_C_ID", "a0000000-0000-0000-0000-000000000003"),
    username=_env_str("USER_C_USERNAME", "nam_traveler"),
    email=_env_str("USER_C_EMAIL", "nam@example.com"),
    phone=_env_str("USER_C_PHONE", "0933333333"),
    password=_env_str("USER_C_PASSWORD", SEED_PASSWORD),
    full_name=_env_str("USER_C_NAME", "Trần Hoàng Nam"),
    role="USER",
)

ADMIN_ACCOUNT = SeedAccount(
    user_id=_env_str("ADMIN_ID", "a0000000-0000-0000-0000-000000000099"),
    username=_env_str("ADMIN_USERNAME", "admin_moderator"),
    email=_env_str("ADMIN_EMAIL", "admin@nexussocial.vn"),
    phone=_env_str("ADMIN_PHONE", "0909999999"),
    password=_env_str("ADMIN_PASSWORD", SEED_PASSWORD),
    full_name=_env_str("ADMIN_NAME", "Quản Trị Viên Hệ Thống"),
    role="ADMIN",
)

BANNED_ACCOUNT = SeedAccount(
    user_id=_env_str("BANNED_ID", "a0000000-0000-0000-0000-000000000004"),
    username=_env_str("BANNED_USERNAME", "tuan_tran_ai"),
    email=_env_str("BANNED_EMAIL", "tuan.tran.hack@darkmail.com"),
    phone=_env_str("BANNED_PHONE", "0988888888"),
    password=_env_str("BANNED_PASSWORD", SEED_PASSWORD),
    full_name=_env_str("BANNED_NAME", "Trần Minh Tuấn (Bị khóa)"),
    role="USER",
)


def unique_suffix() -> str:
    """Sinh chuỗi hậu tố duy nhất theo mili-giây để dữ liệu test không bị trùng giữa các lần chạy."""
    return f"{int(time.time() * 1000) % 100_000_000:08d}"


def unique_phone() -> str:
    """Sinh số điện thoại 10 chữ số hợp lệ ở Việt Nam không trùng với seed."""
    eight_digits = f"{int(time.time() * 1000) % 100_000_000:08d}"
    return f"09{eight_digits}"
