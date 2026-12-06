# Bộ Kiểm Thử Tự Động E2E Selenium — WINGS CyberShield

Bộ test End-to-End (E2E) phủ đầy đủ 6 luồng nghiệp vụ trọng tâm của hệ thống **WINGS** trên môi trường **Staging**, áp dụng **Page Object Model (Locator / Page / Test)**, **Explicit Wait (`WebDriverWait`)**, **0 `time.sleep`**, tự động chụp ảnh bằng chứng theo từng luồng và xuất **HTML Report** tự chứa (`tests/e2e/reports/e2e_report.html`).

---

## 1. Danh sách 6 luồng E2E

| Mã luồng | File test | Marker | Nội dung kiểm chứng |
|---|---|---|---|
| **E2E-01** | `tests/test_e2e_01_auth.py` | `auth` | Đăng nhập sai mật khẩu (kiểm tra lỗi) → Đăng ký user mới + xác thực OTP 6 số → Đăng nhập user mới → Kiểm tra dropdown thông tin → Đăng xuất → Đăng nhập lại tài khoản seed. |
| **E2E-02** | `tests/test_e2e_02_post_ai_moderation.py` | `post_ai` | Đăng bài viết sạch → Thả cảm xúc (`Yêu thích`, kiểm tra `1 cảm xúc`) & Bình luận (`1 bình luận`) → Đăng bài vi phạm → Kiểm tra `FriendlyNudgeModal` AI → Bấm `Vẫn tiếp tục đăng` → Xác nhận ẩn khỏi Feed công khai và gắn nhãn vi phạm trên Trang cá nhân. |
| **E2E-03** | `tests/test_e2e_03_community_group.py` | `group` | 2 phiên trình duyệt song song: Chủ nhóm tạo nhóm Riêng tư (duyệt thủ công) → Thành viên xin tham gia → Chủ nhóm duyệt thành viên → Thành viên gửi bài chờ duyệt → Chủ nhóm duyệt bài → Bài hiển thị ở cả 2 bên. |
| **E2E-04** | `tests/test_e2e_04_direct_message_recall.py` | `message` | 2 phiên trình duyệt song song: Nhắn tin 1-1 hai chiều realtime (A ↔ B) → A thu hồi tin nhắn → Xác nhận tin gốc biến mất và tăng số bong bóng `"Tin nhắn đã được thu hồi"` ở cả A và B. |
| **E2E-05** | `tests/test_e2e_05_story_and_notification.py` | `story_notif` | 2 phiên trình duyệt song song: A đăng Story văn bản → B mở xem Story của A trên `StoryViewerModal` & thả cảm xúc `Yêu thích` → A nhận thông báo tương tác Story trên tab Thông báo UI. |
| **E2E-06** | `tests/test_e2e_06_report_appeal_admin.py` | `moderation` | 2 phiên trình duyệt song song: User gửi Report bài viết & gửi Appeal cho bài bị AI ẩn → Admin mở `Khu vực kiểm duyệt` (`ModeratorView`) chấp thuận Appeal (`"Đã chấp nhận"`) và xử lý Report (`"Báo cáo SAI"`). |

---

## 2. Cấu trúc thư mục

```text
tests/e2e/
├── .env.example              # Mẫu biến môi trường (URL, trình duyệt, tài khoản, timeout)
├── config.py                 # Đọc cấu hình & tài khoản từ .env / biến môi trường
├── conftest.py               # Pre-flight health check (Retry), hygiene reset, EvidenceRecorder
├── pytest.ini                # Cấu hình pytest, marker, xuất HTML report tự mở
├── requirements.txt          # Pin cứng phiên bản thư viện kiểm thử
├── utils/
│   └── driver_factory.py     # Multi-browser factory (Chrome / Edge / Firefox) qua Selenium Manager
├── locators/                 # Tách riêng toàn bộ locator theo chuẩn POM
│   ├── auth_locators.py
│   ├── feed_locators.py
│   ├── group_locators.py
│   ├── message_locators.py
│   ├── story_notif_locators.py
│   └── moderation_locators.py
├── pages/                    # Page Objects (kế thừa BasePage & Locators)
│   ├── base_page.py
│   ├── auth_page.py
│   ├── feed_page.py
│   ├── group_page.py
│   ├── message_page.py
│   ├── story_notif_page.py
│   └── moderation_page.py
├── tests/                    # 6 kịch bản test độc lập (E2E-01 -> E2E-06)
└── reports/                  # (gitignored) Báo cáo HTML & ảnh bằng chứng
    ├── e2e_report.html
    └── screenshots/<luồng>/<YYYYMMDD_HHMMSS>_<bước>.png
```

---

## 3. Yêu cầu & Khởi động Staging

1. **Python 3.10+** và ít nhất 1 trình duyệt (**Google Chrome** mặc định, hoặc Edge / Firefox). Không cần tự tải `chromedriver` — **Selenium Manager** tự động quản lý driver trên Windows / macOS / Linux.
2. Mở **Docker Desktop** và khởi động toàn bộ môi trường Staging từ thư mục gốc dự án:
   - Windows: `.\start-staging.bat`
   - macOS / Linux: `./start-staging.sh`
3. (Tùy chọn) Nếu muốn tùy biến URL, trình duyệt hoặc tài khoản, copy `tests/e2e/.env.example` thành `tests/e2e/.env` rồi chỉnh giá trị (không commit `tests/e2e/.env`).

---

## 4. Cách chạy kiểm thử

### 4.1. Windows (CMD hoặc PowerShell) — dùng `run-e2e.bat`

```powershell
# Chạy toàn bộ 6 luồng (có mở cửa sổ trình duyệt)
.\run-e2e.bat

# Chạy toàn bộ 6 luồng ở chế độ ẩn (Headless)
.\run-e2e.bat --headless

# Reset Staging DB về sạch trước khi chạy toàn bộ 6 luồng
.\run-e2e.bat --reset-db --headless

# Chạy riêng 1 luồng bất kỳ (theo tên hoặc marker)
.\run-e2e.bat --headless -k e2e_01
.\run-e2e.bat --headless -m group

# Đổi trình duyệt (chrome | edge | firefox)
.\run-e2e.bat --headless --browser edge -k e2e_01
```

### 4.2. macOS / Linux — dùng `run-e2e.sh`

```bash
chmod +x ./run-e2e.sh

# Chạy toàn bộ 6 luồng (Headless)
./run-e2e.sh --headless

# Reset Staging DB + chạy toàn bộ
./run-e2e.sh --reset-db --headless

# Chạy riêng 1 luồng
./run-e2e.sh --headless -k e2e_03
./run-e2e.sh --headless --browser firefox -k e2e_01
```

### 4.3. Chạy trực tiếp bằng `pytest` (nếu đã tự tạo virtualenv)

```powershell
# PowerShell
$env:HEADLESS="true"; .\tests\e2e\.venv\Scripts\pytest.exe tests/e2e
$env:HEADLESS="true"; .\tests\e2e\.venv\Scripts\pytest.exe tests/e2e -k e2e_04
```

```bash
# macOS / Linux
HEADLESS=true ./tests/e2e/.venv/bin/pytest tests/e2e
HEADLESS=true ./tests/e2e/.venv/bin/pytest tests/e2e -m moderation
```

---

## 5. Xem báo cáo & Ảnh bằng chứng

- **Báo cáo HTML (tự nhúng toàn bộ ảnh base64, mở được offline trên mọi máy):**
  `tests/e2e/reports/e2e_report.html`
- **Thư mục ảnh chụp từng bước theo luồng:**
  `tests/e2e/reports/screenshots/<luồng>/<YYYYMMDD_HHMMSS>_<bước>.png`
