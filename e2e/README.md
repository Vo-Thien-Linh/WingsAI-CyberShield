# WINGS CyberShield — Bộ Kiểm Thử E2E Tự Động Bằng Selenium

Bộ kiểm thử End-to-End (E2E) viết theo kiến trúc **Page Object Model (POM)** bằng **Python + Pytest + Selenium 4 + pytest-html**, tự động chụp ảnh bằng chứng sau mỗi mốc/luồng và xuất báo cáo HTML tự chứa ảnh (`--self-contained-html`), chạy được trên mọi máy (Windows / macOS / Linux) mà không cần tải thủ công `chromedriver.exe`.

---

## 1. Danh sách 6 luồng kiểm thử E2E

| Mã luồng | File test | Nội dung kiểm thử |
| :--- | :--- | :--- |
| **E2E-01** | `tests/test_e2e_01_auth.py` | Đăng nhập sai mật khẩu báo lỗi → Đăng ký tài khoản mới + xác thực OTP 6 số → Đăng nhập tài khoản mới → Đăng xuất & đăng nhập tài khoản Seed |
| **E2E-02** | `tests/test_e2e_02_post_ai_moderation.py` | Đăng bài sạch lên Bảng tin → Thả cảm xúc & Bình luận → Đăng bài vi phạm kích hoạt cảnh báo AI (`FriendlyNudgeModal`) và bị giữ/ẩn khỏi Bảng tin công khai |
| **E2E-03** | `tests/test_e2e_03_community_group.py` | Chủ nhóm tạo Community Group riêng tư (duyệt bài thủ công) → Thành viên xin tham gia → Chủ nhóm duyệt thành viên → Thành viên gửi bài chờ duyệt → Chủ nhóm duyệt bài lên bảng tin nhóm |
| **E2E-04** | `tests/test_e2e_04_direct_message_recall.py` | Nhắn tin 1-1 realtime hai chiều giữa 2 tài khoản → Thu hồi tin nhắn & kiểm chứng đồng bộ trạng thái `Tin nhắn đã được thu hồi` ở cả 2 phía |
| **E2E-05** | `tests/test_e2e_05_story_and_notification.py` | Đăng Story văn bản → Người khác xem Story và thả cảm xúc Yêu thích → Chủ Story nhận Notification tương tác trên giao diện Thông báo |
| **E2E-06** | `tests/test_e2e_06_report_appeal_admin.py` | User gửi Báo cáo bài viết (`ReportModal`) + gửi Đơn khiếu nại phán quyết AI (`AppealModal`) → Admin đăng nhập Khu vực kiểm duyệt (`ModeratorView`) xử lý cả Khiếu nại lẫn Báo cáo |

---

## 2. Yêu cầu môi trường trên máy bất kỳ

1. **Docker Desktop** (để chạy PostgreSQL Staging)
2. **Google Chrome** phiên bản mới (Selenium Manager 4.x tự tải ChromeDriver tương thích, **không cần cài tay**)
3. **Python 3.10+** (có trong `PATH`)
4. Môi trường **Staging** đang chạy bằng script ở thư mục gốc:
   ```powershell
   .\start-staging.bat
   ```
   *(Chờ đến khi hiện `WINGS STAGING SAN SANG!` — Frontend `:5173` và API Gateway `:5000` đã bật).*

---

## 3. Cách chạy nhanh

### Trên Windows (Khuyên dùng — 1 lệnh duy nhất)
Đứng tại thư mục gốc dự án (`WingsAI-CyberShield`):

```powershell
# Chạy trọn bộ 6 luồng (mở cửa sổ Chrome quan sát trực tiếp)
.\run-e2e.bat

# Chạy chế độ ẩn trình duyệt (Headless — nhanh hơn, phù hợp CI)
.\run-e2e.bat --headless

# (Tùy chọn) Reset Staging DB về dữ liệu seed sạch trước khi chạy
.\run-e2e.bat --reset-db --headless

# Chạy riêng 1 luồng bất kỳ (ví dụ E2E-03)
.\run-e2e.bat -k e2e_03
```

### Trên macOS / Linux (hoặc chạy trực tiếp bằng Pytest)
```bash
python3 -m venv e2e/.venv
e2e/.venv/bin/pip install -r e2e/requirements.txt
e2e/.venv/bin/pytest e2e
# Hoặc chạy ẩn trình duyệt:
HEADLESS=true e2e/.venv/bin/pytest e2e
```

---

## 4. Xem HTML Report & Ảnh chụp màn hình bằng chứng

Sau mỗi lần chạy, kết quả tự động sinh ra trong thư mục `e2e/reports/` (đã được ignore khỏi Git):
- **Báo cáo HTML tổng hợp (tự nhúng sẵn toàn bộ ảnh, gửi file `.html` đi đâu cũng xem được):**
  `e2e/reports/e2e_report.html`
- **Thư mục ảnh gốc PNG chụp từng mốc & cuối mỗi luồng:**
  `e2e/reports/screenshots/`

Mở nhanh báo cáo trên Windows PowerShell:
```powershell
Invoke-Item e2e\reports\e2e_report.html
```

---

## 5. Tùy chỉnh cấu hình (Tùy chọn)

Mặc định bộ test tự trỏ vào `http://localhost:5173` và `http://127.0.0.1:5000` của `start-staging.bat`. Nếu cần đổi cổng/URL hoặc timeout, copy `e2e/.env.example` thành `e2e/.env` và chỉnh giá trị tương ứng.
