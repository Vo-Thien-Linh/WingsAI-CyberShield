# Security Retest Report

## Đã chạy

- Gateway tests: 7/7 PASS.
- Backend Node unit: 427/427 PASS (bao gồm VIDEO-SEC-01..20 và Story boundary).
- Python/FastAPI: 86/86 PASS trên PostgreSQL test `wings-ci-pg17`/`wings_ci_test`, coverage `app/` 95.43%.
- Frontend Vitest: 54 files, 286/286 PASS; production build PASS.
- `npm audit --omit=dev`: frontend 1 High (`xlsx`); backend 3 High (`cloudinary`, `multer-storage-cloudinary`, `xlsx`); gateway ENOLOCK vì chưa có lockfile.
- `pip-audit -r backend/requirements.txt`: PASS, không có lỗ hổng đã biết.
- Staging startup: PASS; PostgreSQL container healthy và ports 5000, 5001, 5002, 5003, 5004, 8000, 8001, 5173 mở.
- Gateway health: 200; 6/6 service `UP`.
- CORS: allowed preflight 204 với `http://localhost:5173`; untrusted preflight 403.
- Security headers: `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` hiện diện.
- Newman: 228 requests, 700 assertions, 0 failed; average response 32ms.
- ZAP proxy: `127.0.0.1:8090` đang do Java/ZAP sở hữu; 8080 không lắng nghe. Qua ZAP, Gateway `localhost`/`127.0.0.1` và Frontend `localhost`/`127.0.0.1` đều HTTP 200.
- Socket binding: Gateway/services `0.0.0.0`; Vite `::` (dual-stack trên máy này). Gateway IPv6 trực tiếp không trả lời, nhưng không ảnh hưởng proxy URL IPv4.
- Lần chạy đầu có 5 lỗi: 2 lỗi tạm thời khi User Service vừa khởi động, 1 assertion Story UUID quá chặt và 1 assertion notification còn kỳ vọng 500. Sau khi service ổn định và cập nhật contract/validation, lần chạy lại đạt 0 lỗi.
- Startup script đã sửa ba dòng `title/echo` có dấu `&` chưa escape; lần khởi động hiện tại vẫn giữ nguyên và các service không bị restart sau sửa.

## Chưa chạy

Selenium chưa chạy vì `selenium` không được cài trong environment hiện tại. OWASP ZAP Passive Scan After Fix chưa chạy; không có số liệu ZAP giả lập.

## Video moderation regression

- Chính sách trước: safe minimum 0.70 có thể đưa video an toàn theo Violence/NSFW vào pending; Story còn có fallback snapshot khác Post.
- Chính sách sau: shared 2 FPS, auto-approve khi mọi frame hợp lệ có `violence < 0.80 AND nsfw < 0.75`; `violence >= 0.80` là `rejected_hold`, `nsfw >= 0.75` là `hidden`; dữ liệu thiếu hoặc inference lỗi fail-closed về `pending_review`.
- Kết quả hiện tại: `VIDEO-SEC-01..20` và Story boundary tests PASS (50/50); backend Node unit PASS 427/427; Python 86/86 với coverage 95.43%; Frontend 286/286 và build PASS; Newman 228/228 requests, 700/700 assertions PASS. Selenium chưa chạy vì thiếu package.
