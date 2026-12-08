# Security Fix Report

- Nhánh: `fix/security-hardening`
- Commit gốc: `e32397636d35abf6a9ae2232c8a8762d6a9b4022`
- Trạng thái: chưa commit/push.

## Đã sửa

1. CORS allowlist, preflight 403 cho origin không được phép, `Vary: Origin`; Gateway loại header CORS wildcard từ service nội bộ.
2. Security headers và `X-Powered-By` trên Gateway/Express/FastAPI/Nginx.
3. Validate UUID Story và online-status; validate numeric notification ID.
4. Frontend loại group ID khi gọi online-status và không tạo URL Story với user ID sai định dạng.

## Chưa hoàn tất

JWT vẫn dùng cơ chế storage hiện tại để bảo toàn contract; migration sang HttpOnly cookie cần thiết kế riêng. Google Fonts chưa self-host/SRI. ZAP After Fix chưa chạy.

Source review không tìm thấy JWT/access token trong URL query; các request API dùng `Authorization` header. Timestamp/debug/informational warnings vẫn cần ZAP xác nhận.

Compose/startup đã chuyển sang yêu cầu biến môi trường (`POSTGRES_DEV_PASSWORD`, `POSTGRES_STAGING_PASSWORD`, `STAGING_DATABASE_URL`); không sửa lịch sử Git và không tự rotate credential cũ. Cần rotate ngoài Git trước staging/production, kể cả các bản sao tài liệu chưa theo dõi.

Gateway 503 hiện trả thông báo tổng quát, không đưa URL nội bộ hoặc `err.message` cho client.

## Kiểm thử sau khi khôi phục dependency

- Gateway: 7/7 PASS; backend Node unit: 427/427 PASS.
- Python/FastAPI: 86/86 PASS trên PostgreSQL test riêng `wings-ci-pg17` (`127.0.0.1:5544/wings_ci_test`), coverage `app/` 95%.
- Frontend: 286/286 PASS; production build PASS với Vite 8.3.3.
- `pip-audit`: PASS, không có lỗ hổng đã biết.
- Staging: PostgreSQL healthy; ports 5000, 5001, 5002, 5003, 5004, 8000, 8001, 5173 đều mở; Gateway health 200 và 6/6 service UP.
- CORS/security headers: PASS qua Gateway staging (allowed preflight 204; untrusted preflight 403).
- Newman: 228/228 requests, 700/700 assertions PASS; average response 32ms.
- Startup batch đã escape các dấu `&` trong `title/echo`, loại bỏ lỗi shell giả khi khởi động.
- Selenium: chưa chạy vì `selenium` không có trong Python environment hiện tại.
- OWASP ZAP After Fix: Pending Retest; không chạy Active Scan.
- ZAP connectivity: proxy chính thức `127.0.0.1:8090`; Gateway `localhost`/`127.0.0.1` và Frontend `localhost`/`127.0.0.1` đều HTTP 200 qua proxy.

## Video moderation policy update

Chính sách cũ dùng safe threshold 0.70 và các nhánh Post/Story không đồng nhất. Chính sách mới chỉ auto-approve khi tất cả frame được lấy ở 2 FPS có `violence < 0.80` và `nsfw < 0.75` (AND, không làm tròn, không dùng trung bình). Giá trị bằng ngưỡng bị loại khỏi auto-approval: Violence `>=0.80` đi `rejected_hold`, NSFW `>=0.75` đi `hidden`. Kết quả không đầy đủ hoặc AI lỗi đi `pending_review`; Post và Story dùng chung service. Test `VIDEO-SEC-01..20` cùng Story boundary đạt 50/50.
