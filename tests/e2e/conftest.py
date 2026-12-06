"""Pytest configuration: Pre-flight Staging check, Multi-browser WebDriver factory & HTML Report hooks."""

from __future__ import annotations

import base64
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Callable, Generator

# Tắt gửi telemetry ẩn danh của Selenium Manager để khởi động nhanh và sạch log hơn
os.environ.setdefault("SE_AVOID_STATS", "true")

import pytest
import pytest_html.extras as html_extras
import requests
from requests.adapters import HTTPAdapter
from selenium.webdriver.remote.webdriver import WebDriver
from urllib3.util.retry import Retry

# Đảm bảo import nội bộ trong thư mục tests/e2e/ luôn hoạt động dù đứng ở thư mục nào chạy lệnh pytest
E2E_ROOT = Path(__file__).resolve().parent
if str(E2E_ROOT) not in sys.path:
    sys.path.insert(0, str(E2E_ROOT))

from config import ADMIN_ACCOUNT, REPORTS_DIR, SCREENSHOTS_DIR, USER_A, USER_B, settings  # noqa: E402
from utils.driver_factory import create_driver  # noqa: E402


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", value.strip())
    return cleaned.strip("_")[:80] or "step"


def _flow_folder_name(node: pytest.Item) -> str:
    """Trích tên thư mục luồng ngắn gọn từ tên test (ví dụ: e2e_01_auth, e2e_02_post_ai...)."""
    match = re.search(r"(e2e_\d{2})", node.name.lower())
    if match:
        stem = Path(str(node.fspath)).stem
        if stem.startswith("test_"):
            stem = stem[len("test_") :]
        return _slugify(stem)
    return _slugify(node.name)


@pytest.hookimpl(tryfirst=True)
def pytest_configure(config: pytest.Config) -> None:
    """Chuẩn hóa đường dẫn xuất báo cáo luôn nằm gọn trong tests/e2e/reports/ bất kể thư mục chạy lệnh."""
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)

    htmlpath = getattr(config.option, "htmlpath", None)
    if htmlpath == "reports/e2e_report.html":
        config.option.htmlpath = str(REPORTS_DIR / "e2e_report.html")


def pytest_html_report_title(report) -> None:
    report.title = "WINGS CyberShield — Báo cáo Kiểm thử Tự động E2E (Selenium)"


def pytest_html_results_summary(prefix: list, summary: list, postfix: list) -> None:
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    mode_label = "Headless" if settings.headless else "GUI Browser"
    prefix.extend(
        [
            f"<p><strong>Frontend URL:</strong> <code>{settings.base_url}</code> | "
            f"<strong>API Gateway:</strong> <code>{settings.api_url}</code></p>",
            f"<p><strong>Trình duyệt:</strong> {settings.browser.upper()} ({mode_label}, "
            f"{settings.browser_width}x{settings.browser_height}) | "
            f"<strong>Thời điểm chạy:</strong> {now_str}</p>",
        ]
    )


def _build_retry_session() -> requests.Session:
    """Tạo HTTP Session có cơ chế Retry/backoff chuẩn (urllib3) thay cho time.sleep cố định."""
    retry = Retry(
        total=3,
        connect=3,
        read=3,
        status=3,
        backoff_factor=1.0,
        status_forcelist=[207, 500, 502, 503, 504],
        allowed_methods=["GET"],
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry)
    session = requests.Session()
    session.mount("http://", adapter)
    session.mount("https://", adapter)
    return session


def _check_staging_ready() -> None:
    """Kiểm tra nhanh API Gateway, các Microservices và Frontend Vite đã bật trước khi chạy E2E."""
    health_url = f"{settings.api_url}/api/health"
    session = _build_retry_session()

    try:
        gw_resp = session.get(health_url, timeout=5)
        if gw_resp.status_code != 200:
            if gw_resp.status_code == 207:
                data = gw_resp.json()
                down_services = [
                    f"{svc.get('service')} (:{svc.get('port')} - {svc.get('status')})"
                    for svc in data.get("services", [])
                    if svc.get("status") != "UP"
                ]
                detail = (
                    f"API Gateway phản hồi 207 — có service chưa sẵn sàng: {', '.join(down_services)}"
                )
            else:
                detail = f"API Gateway ({health_url}) trả mã HTTP {gw_resp.status_code}"
            pytest.exit(
                f"\n[E2E PRE-FLIGHT ERROR] Môi trường Staging chưa sẵn sàng!\n"
                f"  Chi tiết: {detail}\n"
                f"  Cách khắc phục: Mở Docker Desktop rồi chạy ./start-staging.bat (Windows) "
                f"hoặc ./start-staging.sh (macOS/Linux).",
                returncode=2,
            )
    except requests.RequestException as exc:
        pytest.exit(
            f"\n[E2E PRE-FLIGHT ERROR] Môi trường Staging chưa sẵn sàng!\n"
            f"  Chi tiết: Không kết nối được API Gateway ({health_url}): {exc}\n"
            f"  Cách khắc phục: Mở Docker Desktop rồi chạy ./start-staging.bat (Windows) "
            f"hoặc ./start-staging.sh (macOS/Linux).",
            returncode=2,
        )

    try:
        fe_resp = session.get(settings.base_url, timeout=5)
        if fe_resp.status_code >= 400:
            pytest.exit(
                f"\n[E2E PRE-FLIGHT ERROR] Không truy cập được giao diện Frontend!\n"
                f"  Chi tiết: Frontend ({settings.base_url}) trả mã HTTP {fe_resp.status_code}\n"
                f"  Cách khắc phục: Đảm bảo Frontend Vite (:5173) từ start-staging đang chạy.",
                returncode=2,
            )
    except requests.RequestException as exc:
        pytest.exit(
            f"\n[E2E PRE-FLIGHT ERROR] Không truy cập được giao diện Frontend!\n"
            f"  Chi tiết: Không kết nối được Frontend ({settings.base_url}): {exc}\n"
            f"  Cách khắc phục: Đảm bảo Frontend Vite (:5173) từ start-staging đang chạy.",
            returncode=2,
        )
    finally:
        session.close()


def _restore_seed_accounts_hygiene() -> None:
    """
    Khôi phục trạng thái sạch (clear_cooldown + trustScore=100) cho tài khoản Seed qua Admin API
    để các luồng kiểm duyệt AI (E2E-02, E2E-06) chạy lặp lại nhiều lần không làm tụt điểm uy tín
    gây khóa đăng bài 24h cho các luồng sau.
    """
    try:
        login_res = requests.post(
            f"{settings.api_url}/api/v1/auth/login",
            json={"identifier": ADMIN_ACCOUNT.email, "password": ADMIN_ACCOUNT.password},
            timeout=5,
        )
        if login_res.status_code != 200:
            return
        token = login_res.json().get("access_token")
        if not token:
            return

        headers = {
            "Authorization": f"Bearer {token}",
            "x-user-id": ADMIN_ACCOUNT.user_id,
        }
        for acc in (USER_A, USER_B):
            requests.post(
                f"{settings.api_url}/api/users/{acc.user_id}/sanction",
                headers=headers,
                json={"action": "clear_cooldown", "reason": "E2E automated hygiene"},
                timeout=5,
            )
            requests.patch(
                f"{settings.api_url}/api/users/{acc.user_id}/trust-score",
                headers=headers,
                json={"trustScore": 100, "reason": "E2E automated hygiene"},
                timeout=5,
            )
    except requests.RequestException:
        pass


@pytest.fixture(scope="session", autouse=True)
def verify_staging_environment(request: pytest.FixtureRequest) -> None:
    """Tự động kiểm tra Staging đầu phiên test (bỏ qua khi chỉ chạy --collect-only hoặc SKIP_HEALTH_CHECK=true)."""
    if request.config.option.collectonly or settings.skip_health_check:
        return
    _check_staging_ready()
    _restore_seed_accounts_hygiene()


@pytest.fixture(autouse=True)
def reset_seed_account_hygiene_after_test(request: pytest.FixtureRequest) -> Generator[None, None, None]:
    """Đảm bảo tài khoản Seed luôn sạch cooldown & đủ điểm uy tín sau các luồng cố tình tạo vi phạm AI."""
    yield
    if not request.config.option.collectonly and not settings.skip_health_check:
        if any(m in request.keywords for m in ("post_ai", "moderation")):
            _restore_seed_accounts_hygiene()


class EvidenceRecorder:
    """
    Ghi lại ảnh chụp màn hình theo cấu trúc `tests/e2e/reports/screenshots/<luồng>/<timestamp>_<bước>.png`
    và nhúng base64 trực tiếp vào báo cáo HTML (`tests/e2e/reports/e2e_report.html`).
    """

    def __init__(self, node: pytest.Item) -> None:
        self._node = node
        self._flow_dir = SCREENSHOTS_DIR / _flow_folder_name(node)
        self._counter = 0

    def capture(self, driver: WebDriver, step_name: str, label: str | None = None) -> Path:
        self._counter += 1
        self._flow_dir.mkdir(parents=True, exist_ok=True)

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        step_slug = _slugify(step_name)
        file_name = f"{timestamp}_{self._counter:02d}_{step_slug}.png"
        file_path = self._flow_dir / file_name

        png_bytes = driver.get_screenshot_as_png()
        file_path.write_bytes(png_bytes)

        b64_img = base64.b64encode(png_bytes).decode("ascii")
        display_title = label or f"[{self._counter:02d}] {step_name}"

        extras_list: list = getattr(self._node, "_evidence_extras", [])
        extras_list.append(html_extras.png(b64_img, name=display_title))
        setattr(self._node, "_evidence_extras", extras_list)
        return file_path


@pytest.fixture
def evidence(request: pytest.FixtureRequest) -> EvidenceRecorder:
    """Fixture chụp ảnh bằng chứng trong từng bước kiểm thử."""
    setattr(request.node, "_evidence_extras", [])
    return EvidenceRecorder(request.node)


@pytest.fixture
def browser_factory(
    request: pytest.FixtureRequest,
    evidence: EvidenceRecorder,
) -> Generator[Callable[[str], WebDriver], None, None]:
    """
    Factory cho phép mở 1 hoặc nhiều phiên trình duyệt hoàn toàn độc lập trong cùng một kịch bản test
    (ví dụ: Session 'user_a' + Session 'user_b' cho Chat 1-1 / Group / Notification / Admin).
    """
    active_drivers: list[tuple[str, WebDriver]] = []
    setattr(request.node, "_active_drivers", active_drivers)
    setattr(request.node, "_evidence_recorder", evidence)

    def _spawn(role_name: str = "main") -> WebDriver:
        drv = create_driver(settings)
        active_drivers.append((role_name, drv))
        return drv

    yield _spawn

    for _, drv in reversed(active_drivers):
        try:
            drv.quit()
        except Exception:
            pass


@pytest.fixture
def driver(browser_factory: Callable[[str], WebDriver]) -> WebDriver:
    """Fixture trình duyệt đơn mặc định cho các luồng 1 người dùng."""
    return browser_factory("main")


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo):
    """
    Tự động chụp ảnh màn hình cuối mỗi luồng (cả khi PASS lẫn khi FAIL) cho mọi trình duyệt đang mở,
    lưu file PNG vào tests/e2e/reports/screenshots/<luồng>/ và nhúng trực tiếp vào báo cáo HTML.
    """
    outcome = yield
    report = outcome.get_result()

    should_capture = report.when == "call" or (report.when == "setup" and report.failed)
    if not should_capture:
        return

    active_drivers: list[tuple[str, WebDriver]] = getattr(item, "_active_drivers", [])
    recorder: EvidenceRecorder | None = getattr(item, "_evidence_recorder", None)
    if recorder is None:
        recorder = EvidenceRecorder(item)

    status_tag = "PASSED" if report.passed else "FAILED"
    for role_name, drv in active_drivers:
        try:
            recorder.capture(
                drv,
                step_name=f"final_{status_tag.lower()}_{role_name}",
                label=f"[Bằng chứng cuối luồng - {status_tag}] Phiên: {role_name}",
            )
        except Exception:
            pass

    collected_extras: list = getattr(item, "_evidence_extras", [])
    if collected_extras:
        existing_extras = list(getattr(report, "extras", []))
        report.extras = existing_extras + collected_extras
