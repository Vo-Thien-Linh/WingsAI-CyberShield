# Hướng dẫn retest

1. Cấu hình `CORS_ALLOWED_ORIGINS` bằng danh sách origin staging, không dùng `*`.
2. Cấu hình `POSTGRES_STAGING_PASSWORD` và `STAGING_DATABASE_URL` trong môi trường của phiên CMD, rồi khởi động staging bằng `.\start-staging.bat`.
3. Kiểm tra `curl.exe -i http://127.0.0.1:5000/api/health` và hai Origin hợp lệ/không hợp lệ.
4. Chạy Gateway `npm test`, backend `npm run test:unit`, Python `pytest -q --cov=app`, frontend `npm test` và `npm run build`.
5. Khi staging thực sự lắng nghe, chạy đúng Newman collection; không lưu report chứa token/mật khẩu vào Git.
6. Tạo session ZAP mới ở Safe Mode, scope chỉ localhost:5173, localhost:5000 và 127.0.0.1:5000; chạy Passive Scan với USER/ADMIN; xuất report After Fix.

Lần kiểm tra staging ngày 08/12/2026: PostgreSQL và toàn bộ 8 port ứng dụng hoạt động; Gateway health 200, CORS/security headers PASS; Newman 228 requests/700 assertions PASS. ZAP proxy `127.0.0.1:8090` forward 4/4 URL thành công. Selenium chưa chạy vì thiếu package; Passive Scan After Fix vẫn chờ thao tác Desktop.

Trong ZAP Desktop đặt `Tools > Options > Network > Local Servers/Proxies > Main Proxy` là address `127.0.0.1`, port `8090`, không dùng `8080`. Manual Explore dùng `http://localhost:5173/` hoặc `http://127.0.0.1:5173/`; giới hạn scope vào localhost/127.0.0.1 và giữ Safe Mode.

### Video moderation checks

Sau khi cập nhật, kiểm tra Post và Story video với các frame có Violence/NSFW lần lượt dưới ngưỡng, đúng ngưỡng và vượt ngưỡng. Kỳ vọng auto-approve chỉ khi mọi frame thỏa `violence < 0.80 AND nsfw < 0.75`; ngưỡng bằng hoặc vượt phải theo luồng hidden/rejected hiện có. Thiếu duration/frame hoặc inference lỗi phải hiển thị pending, không auto-approve. Unit evidence hiện tại: `VIDEO-SEC-01..20` + Story boundary, 50/50 PASS.

Không chạy các lệnh trên production, Supabase hoặc EC2.
