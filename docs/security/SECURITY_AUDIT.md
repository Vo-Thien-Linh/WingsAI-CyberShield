# WINGS Security Audit

## Phạm vi

Đánh giá dựa trên báo cáo OWASP ZAP Passive Scan ngày 08/12/2026 và mã nguồn tại commit `e3239763`. Báo cáo ZAP ghi nhận 17 nhóm cảnh báo (0 High, 5 Medium, 6 Low, 6 Informational). Không chạy Active Scan và không kiểm thử production.

## Phân tích

- CORS wildcard tại Gateway và các Express services là cấu hình cần sửa; đã thay bằng allowlist từ `CORS_ALLOWED_ORIGINS`. Staging retest: origin localhost được 204/ACAO đúng, origin lạ bị 403.
- Thiếu CSP, anti-clickjacking, `nosniff`, Referrer/Permissions Policy và `X-Powered-By` đã được xử lý ở Gateway, services, FastAPI và Nginx.
- Story API và Online Status từng nhận group ID; backend nay từ chối định dạng sai bằng 400 trước khi truy vấn. UUID-shaped seed users vẫn được chấp nhận để tương thích dữ liệu development.
- Notification ID không phải số nay trả 400.
- JWT/localStorage, Google Fonts/SRI, timestamp và các cảnh báo informational cần retest thủ công; chưa khẳng định đã loại bỏ khi chưa chạy ZAP lại.
- Rà soát mã nguồn không thấy access token/JWT được nối vào query string; token chỉ đi trong `Authorization` header. Trạng thái này là mitigated theo source review, vẫn cần ZAP xác nhận.
- Dependency đã được vá ở mức tương thích: frontend nâng Vite lên 8.3.3 và khóa `source-map-js` 1.3.0; backend khóa `body-parser` 1.20.9 và `qs` 6.17.1. `xlsx` vẫn còn cảnh báo High vì upstream chưa phát hành bản có bản vá. Backend còn cảnh báo Cloudinary do bản vá yêu cầu major upgrade và cần kiểm thử API upload riêng.
- Compose/startup hiện yêu cầu `POSTGRES_DEV_PASSWORD`, `POSTGRES_STAGING_PASSWORD` và `STAGING_DATABASE_URL` từ môi trường; không còn giá trị mật khẩu trong các file runtime đang theo dõi. Credential cũ có thể vẫn tồn tại trong lịch sử hoặc bản sao tài liệu chưa theo dõi, nên vẫn cần rotate ngoài Git trước staging/production.
- Gateway không còn trả `err.message`/URL nội bộ trong phản hồi 503; chi tiết chỉ ghi log phía server.

## Kết luận

Các thay đổi có bằng chứng unit/syntax và regression staging. Gateway health 200, 6/6 service UP; Newman đạt 228/228 requests và 700/700 assertions. ZAP Main Proxy `127.0.0.1:8090` đã forward thành công Gateway và Frontend qua cả hostname `localhost` lẫn `127.0.0.1`. `pip-audit` cho `backend/requirements.txt` báo không có lỗ hổng đã biết. Passive Scan After Fix chưa chạy; không chạy Active Scan.

## Chính sách kiểm duyệt video sau cập nhật

- Trước: video có thể bị chuyển `pending_review` chỉ vì `safe` thấp và các ngưỡng dùng không thống nhất giữa Post/Story; biên được xử lý theo phép `>`.
- Sau: Post và Story dùng chung EfficientNet frame pipeline ở 2 FPS. Chỉ tự duyệt khi **mọi frame** hợp lệ có `violence < 0.80` **AND** `nsfw < 0.75`; không dùng điểm safe tối thiểu hoặc điểm trung bình.
- `violence >= 0.80` giữ luồng `rejected_hold`; `nsfw >= 0.75` giữ luồng ẩn `hidden`. Thiếu frame, thiếu score, score ngoài `[0,1]`, không hữu hạn hoặc inference lỗi đều `pending_review` (fail-closed).
- Bằng chứng: `VIDEO-SEC-01..20` và kiểm thử Story policy đạt 50/50; toàn bộ Node unit đạt 427/427 ở lần chạy hiện tại. Không có thay đổi đối với chính sách ảnh, text, comment, message hoặc livestream.
