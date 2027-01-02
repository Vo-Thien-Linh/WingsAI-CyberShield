-- Migration 035: Bật/tắt riêng thông báo tin nhắn và cuộc gọi
-- Safe idempotent migration

ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS notify_messages BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS notify_calls BOOLEAN NOT NULL DEFAULT TRUE;
