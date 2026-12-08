# Security Before / After

| Cảnh báo | Before | After | Evidence |
|---|---|---|---|
| CORS wildcard | 5 Medium tổng theo ZAP | Staging PASS: origin hợp lệ 204, origin lạ 403 | curl Gateway |
| Security headers | Medium/Low | Staging PASS: CSP, nosniff, frame, referrer, permissions | curl Gateway |
| Story/online-status 500 | Low | Fixed, 400 validation; seed UUID compatibility restored | Newman 228 requests |
| Notification invalid ID | Low | Fixed, 400 validation | Newman 9.3c |
| JWT/localStorage | Medium/Low | Open / design required | source review |
| Sensitive token in URL | Medium | Mitigated in source; ZAP retest pending | no token query parameters found |
| SRI Google Fonts | Medium | Open / self-host pending | source review |
| Application error disclosure | Gateway có thể trả chi tiết lỗi proxy | Fixed; 503 chỉ trả thông báo tổng quát | source + Gateway path |
| Development credentials | Literal trong Compose/startup | Runtime bắt buộc biến môi trường; lịch sử cần rotate | compose/startup diff |
| Dependency audit | Frontend 3 High; backend 5 (4 High, 1 Moderate) | Frontend 1 High (`xlsx`); backend 3 High (`cloudinary`, `multer-storage-cloudinary`, `xlsx`) | `npm audit --omit=dev`; không có bản sửa an toàn cho các gói còn lại |
| Python dependency audit | Chưa kiểm tra | PASS, không có lỗ hổng đã biết | `pip-audit -r backend/requirements.txt` |
| Newman regression | Chưa chạy After Fix | 228 requests / 700 assertions, 0 failed | Newman staging |
| ZAP proxy connectivity | Frontend/Gateway qua proxy timeout/502 | PASS trên `127.0.0.1:8090`: 4/4 URL HTTP 200 | curl through ZAP |
| Tổng ZAP | 17 nhóm | Pending Retest | chưa chạy ZAP |
