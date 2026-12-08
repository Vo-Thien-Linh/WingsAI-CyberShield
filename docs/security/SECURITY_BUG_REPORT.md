# Security Bug Reports

## BUG-SEC-01 — Story endpoint nhận group ID

- Severity: Medium; status: Fixed in branch.
- Root cause: frontend có thể truyền định danh hội thoại nhóm vào route chỉ dành cho user.
- Fix: validate UUID tại frontend và controller; trả 400, không truy vấn repository.
- Retest: controller unit PASS.

## BUG-SEC-04 — Story UUID validation không tương thích seed user

- Severity: Medium; status: Fixed in branch.
- Root cause: validation chỉ nhận UUID version/variant RFC 4122, trong khi seed development dùng UUID-shaped IDs không có các bit đó.
- Fix: dùng UUID-shape validation đồng nhất với auth middleware; vẫn loại ID số/group.
- Retest: Newman Story request 5.5 PASS.

## BUG-SEC-02 — Online status nhận group ID

- Severity: Medium; status: Fixed in branch.
- Root cause: danh sách online status không lọc loại conversation.
- Fix: frontend lọc UUID; FastAPI validate toàn bộ danh sách và loại duplicate; trả 400 cho dữ liệu sai.
- Retest: PostgreSQL integration PASS.

## BUG-SEC-03 — Notification ID sai định dạng

- Severity: Low; status: Fixed in branch.
- Fix: controller trả 400 trước repository.

## Dependency findings — theo dõi

- `xlsx` còn cảnh báo High ở frontend/backend nhưng npm audit không cung cấp bản sửa; cần thay thế hoặc chờ upstream, không tự đổi thư viện trong task này.
- Cloudinary SDK và `multer-storage-cloudinary` còn cảnh báo High; bản sửa được npm đề xuất là major và phải kiểm thử luồng upload trước khi áp dụng.

## ZAP connectivity retest

- Root cause của 502: tại thời điểm kiểm tra, WINGS Staging không còn lắng nghe các port upstream; ZAP báo `connection refused`.
- Fix: khởi động lại staging bằng credential container hiện có; giữ ZAP Main Proxy `127.0.0.1:8090`.

## Video policy regression after fix

Video Post và Story hiện dùng cùng `videoModerationService` với sampling 2 FPS. Auto-approval yêu cầu mọi frame hợp lệ đồng thời có Violence dưới 0.80 và NSFW dưới 0.75. Biên 0.80/0.75 không được auto-approve; Violence chuyển `rejected_hold`, NSFW chuyển `hidden`. Frame thiếu, score thiếu/không hữu hạn/ngoài `[0,1]` hoặc inference thất bại chuyển `pending_review`. `VIDEO-SEC-01..20` và Story boundary test PASS (50/50); không thay đổi các chính sách moderation ngoài video.
- IPv4/IPv6: Vite nghe `::` và nhận cả hai; Gateway/services nghe `0.0.0.0`, nên Gateway IPv6 trực tiếp không phải mục tiêu hỗ trợ.
