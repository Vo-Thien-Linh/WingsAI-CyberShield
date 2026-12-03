-- Migration 024: Đồng bộ cột is_recalled cho bảng messages (thu hồi tin nhắn & xử lý báo cáo vi phạm tin nhắn)
ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS is_recalled BOOLEAN DEFAULT FALSE;
