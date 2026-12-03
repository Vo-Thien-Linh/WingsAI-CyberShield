-- ========================================================
-- Migration 025: Đồng bộ cấu trúc (schema-only) từ wings-pg-dev
-- Bao gồm các bảng/cột/ràng buộc/index mà FastAPI runtime và
-- image moderation bổ sung, giúp database/schema.sql + migrations/*
-- khớp hoàn toàn với DB dev mà không mang theo dữ liệu thật.
-- ========================================================

-- 1. Bổ sung cột còn thiếu trên các bảng hiện có
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ;

ALTER TABLE ai_override_logs ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE moderation_logs ADD COLUMN IF NOT EXISTS image_url TEXT;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS blocked_by UUID;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS type VARCHAR(20) DEFAULT 'direct';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS name VARCHAR(100);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS avatar_url TEXT;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_url TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_type VARCHAR(20) DEFAULT 'text';

-- 2. Đồng bộ nullability & constraints cho group chat và image override logs
ALTER TABLE conversations ALTER COLUMN user1_id DROP NOT NULL;
ALTER TABLE conversations ALTER COLUMN user2_id DROP NOT NULL;
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS chk_conv_not_self;
ALTER TABLE conversations ADD CONSTRAINT chk_conv_not_self CHECK (
    type = 'group'
    OR (user1_id IS NOT NULL AND user2_id IS NOT NULL AND user1_id <> user2_id)
);

DROP INDEX IF EXISTS idx_unique_conversation_pair;
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_conversation_pair
    ON conversations (LEAST(user1_id, user2_id), GREATEST(user1_id, user2_id))
    WHERE (type = 'direct' OR type IS NULL);

ALTER TABLE messages ALTER COLUMN receiver_id DROP NOT NULL;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS chk_not_self_message;
ALTER TABLE messages ADD CONSTRAINT chk_not_self_message CHECK (
    receiver_id IS NULL OR sender_id <> receiver_id
);

ALTER TABLE ai_override_logs DROP CONSTRAINT IF EXISTS chk_override_content_type;
ALTER TABLE ai_override_logs ADD CONSTRAINT chk_override_content_type CHECK (
    content_type IN ('post', 'comment', 'message', 'image', 'post_image', 'comment_image')
);

-- 3. Bảng thành viên nhóm trò chuyện (FastAPI group chat)
CREATE TABLE IF NOT EXISTS conversation_members (
    id BIGSERIAL PRIMARY KEY,
    conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    role VARCHAR(20) DEFAULT 'member' NOT NULL,
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 4. Các bảng Livestream & kiểm duyệt thời gian thực (FastAPI livestream)
CREATE TABLE IF NOT EXISTS live_sessions (
    id BIGSERIAL PRIMARY KEY,
    streamer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description VARCHAR(500),
    category VARCHAR(50),
    status VARCHAR(30),
    viewer_count INTEGER,
    violation_count INTEGER,
    termination_reason VARCHAR(255),
    created_at TIMESTAMP WITHOUT TIME ZONE,
    ended_at TIMESTAMP WITHOUT TIME ZONE
);

CREATE INDEX IF NOT EXISTS ix_live_sessions_id ON live_sessions (id);
CREATE INDEX IF NOT EXISTS ix_live_sessions_status ON live_sessions (status);
CREATE INDEX IF NOT EXISTS ix_live_sessions_streamer_id ON live_sessions (streamer_id);

CREATE TABLE IF NOT EXISTS live_comments (
    id BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_blocked BOOLEAN,
    toxic_score DOUBLE PRECISION,
    violation_reason VARCHAR(255),
    created_at TIMESTAMP WITHOUT TIME ZONE
);

CREATE INDEX IF NOT EXISTS ix_live_comments_id ON live_comments (id);
CREATE INDEX IF NOT EXISTS ix_live_comments_session_id ON live_comments (session_id);
CREATE INDEX IF NOT EXISTS ix_live_comments_user_id ON live_comments (user_id);

CREATE TABLE IF NOT EXISTS live_sanctions (
    id BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action VARCHAR(50) NOT NULL,
    reason VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE
);

CREATE INDEX IF NOT EXISTS ix_live_sanctions_id ON live_sanctions (id);
CREATE INDEX IF NOT EXISTS ix_live_sanctions_session_id ON live_sanctions (session_id);
CREATE INDEX IF NOT EXISTS ix_live_sanctions_user_id ON live_sanctions (user_id);

-- 5. Các index bổ sung khớp với wings-pg-dev
CREATE INDEX IF NOT EXISTS ix_user_settings_id ON user_settings (id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_user_settings_user_id ON user_settings (user_id);
CREATE INDEX IF NOT EXISTS ix_verification_codes_email ON verification_codes (email);
