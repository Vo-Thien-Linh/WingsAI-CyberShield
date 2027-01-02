-- ========================================================
-- DATABASE SCHEMA: MẠNG XÃ HỘI NEXUSSOCIAL & KIỂM DUYỆT AI
-- Hệ quản trị CSDL: PostgreSQL 14+
-- ========================================================

-- Kích hoạt tiện ích tạo UUID ngẫu nhiên
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ========================================================
-- 1. BẢNG USERS (Người dùng & Trang cá nhân)
-- ========================================================
CREATE TABLE IF NOT EXISTS users (
    -- 1. Bắt buộc để xác thực & định danh tài khoản
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (LOWER(role) IN ('user', 'admin', 'moderator')), -- Phân quyền hệ thống

    -- 2. Ảnh mặc định hiển thị giao diện (để tránh lỗi ảnh vỡ khi chưa tải lên)
    avatar_url TEXT DEFAULT 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
    cover_url TEXT DEFAULT 'https://images.unsplash.com/photo-1707343843437-caacff5cfa74?w=1200&auto=format&fit=crop&q=80',

    -- 3. Thông tin cá nhân / Profile (Hoàn toàn NULL khi tạo tài khoản)
    bio TEXT,
    workplace VARCHAR(150),
    job_title VARCHAR(150),
    location VARCHAR(100),
    hometown VARCHAR(100),
    education VARCHAR(150),
    high_school VARCHAR(150),
    relationship_status VARCHAR(50),

    -- 4. Trạng thái & Kiểm duyệt hệ thống
    phone VARCHAR(20) UNIQUE,   -- Số điện thoại (dùng để đăng nhập hoặc khôi phục)
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cooldown', 'banned')), -- Trạng thái tài khoản: active, cooldown, banned (bị khóa)
    is_verified BOOLEAN DEFAULT FALSE,
    cooldown_until TIMESTAMPTZ, -- Hạn xử phạt kiểm duyệt AI (NULL nếu không bị phạt)
    cooldown_reason TEXT,       -- Lý do xử phạt (Ví dụ: "Vi phạm ngôn từ thù địch / bạo lực")
    cooldown_violation_text TEXT, -- Trích dẫn câu nói / bài viết khiến tài khoản bị phạt
    banned_until TIMESTAMPTZ,
    ban_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    edited_at TIMESTAMPTZ,
    trust_score INT NOT NULL DEFAULT 100 CHECK (trust_score BETWEEN 0 AND 100),
    last_trust_recovery_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
ALTER TABLE users ADD COLUMN IF NOT EXISTS trust_score INT NOT NULL DEFAULT 100;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_trust_recovery_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;


-- ========================================================
-- 2. BẢNG POSTS (Bài viết)
-- ========================================================
CREATE TABLE IF NOT EXISTS posts (
    id BIGSERIAL PRIMARY KEY,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(200),
    content TEXT NOT NULL,
    image_url TEXT,
    media_type VARCHAR(20),
    video_url TEXT,
    video_thumbnail_url TEXT,
    video_duration_seconds NUMERIC(10, 3),
    video_width INTEGER,
    video_height INTEGER,
    video_processing_status VARCHAR(30),
    video_moderation_status VARCHAR(30),
    video_moderation_label VARCHAR(30),
    video_moderation_safe NUMERIC(8, 7),
    video_moderation_nsfw NUMERIC(8, 7),
    video_moderation_violence NUMERIC(8, 7),
    video_moderation_thresholds JSONB,
    video_moderation_summary JSONB,
    image_moderation_status VARCHAR(20) DEFAULT NULL,
    image_moderation_label VARCHAR(20) DEFAULT NULL,
    image_moderation_safe NUMERIC(8, 7) DEFAULT NULL,
    image_moderation_nsfw NUMERIC(8, 7) DEFAULT NULL,
    image_moderation_violence NUMERIC(8, 7) DEFAULT NULL,
    image_moderation_thresholds JSONB DEFAULT NULL,
    image_moderation_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    image_moderation_reviewed_at TIMESTAMPTZ DEFAULT NULL,
    image_moderation_appealed_at TIMESTAMPTZ DEFAULT NULL,
    moderation_expires_at TIMESTAMPTZ DEFAULT NULL,
    privacy VARCHAR(20) DEFAULT 'public', -- 'public', 'friends', 'private'
    
    -- Kiểm duyệt nội dung AI
    ai_label VARCHAR(50) DEFAULT 'Normal', -- 'Normal', 'Toxic', 'Violence', 'Hate Speech'
    ai_confidence NUMERIC(5, 4) DEFAULT 0.9900,
    ai_status VARCHAR(20) DEFAULT 'approved', -- 'approved' (hiển thị), 'warned' (cảnh báo), 'hidden' (ẩn cứng: xóa mềm hoặc vi phạm, giữ lại trong DB nhưng ẩn hoàn toàn trên frontend)
    
    -- Bộ đếm cache để truy vấn News Feed tốc độ cao
    likes_count INT DEFAULT 0,
    comments_count INT DEFAULT 0,
    shares_count INT DEFAULT 0,
    reports_count INT DEFAULT 0, -- Số lượt bị người dùng báo cáo vi phạm
    
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    pinned_at TIMESTAMPTZ DEFAULT NULL,
    feeling VARCHAR(80) DEFAULT NULL,
    location VARCHAR(120) DEFAULT NULL,
    mentions JSONB DEFAULT NULL,
    poll JSONB DEFAULT NULL,
    link_preview JSONB DEFAULT NULL,
    scheduled_at TIMESTAMPTZ DEFAULT NULL,
    publish_status VARCHAR(20) NOT NULL DEFAULT 'published',
    comment_permission VARCHAR(20) NOT NULL DEFAULT 'everyone',
    image_alt_texts JSONB DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_feed_cursor ON posts(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_posts_scheduled_publish ON posts(publish_status, scheduled_at) WHERE publish_status = 'scheduled';

CREATE TABLE IF NOT EXISTS post_idempotency_keys (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(128) NOT NULL,
    post_id BIGINT REFERENCES posts(id) ON DELETE SET NULL,
    response_payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_post_idempotency_created ON post_idempotency_keys(created_at DESC);

-- Hashtags are free-form tags extracted from post content.
CREATE TABLE IF NOT EXISTS post_hashtags (
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    tag VARCHAR(50) NOT NULL,
    display_tag VARCHAR(50) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, tag)
);

CREATE INDEX IF NOT EXISTS idx_post_hashtags_tag ON post_hashtags(tag);


-- ========================================================
-- 3. BẢNG COMMENTS (Bình luận bài viết)
-- ========================================================
CREATE TABLE IF NOT EXISTS comments (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id BIGINT REFERENCES comments(id) ON DELETE CASCADE, -- Hỗ trợ trả lời bình luận
    content TEXT NOT NULL,
    image_url TEXT,
    image_label VARCHAR(50) DEFAULT 'Safe',
    image_moderation_status VARCHAR(20) DEFAULT NULL,
    image_moderation_label VARCHAR(20) DEFAULT NULL,
    image_moderation_safe NUMERIC(8, 7) DEFAULT NULL,
    image_moderation_nsfw NUMERIC(8, 7) DEFAULT NULL,
    image_moderation_violence NUMERIC(8, 7) DEFAULT NULL,
    image_moderation_thresholds JSONB DEFAULT NULL,
    image_moderation_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    image_moderation_reviewed_at TIMESTAMPTZ DEFAULT NULL,
    image_moderation_appealed_at TIMESTAMPTZ DEFAULT NULL,
    moderation_expires_at TIMESTAMPTZ DEFAULT NULL,
    
    -- Kiểm duyệt AI cho bình luận
    ai_label VARCHAR(50) DEFAULT 'Normal',
    ai_confidence NUMERIC(5, 4) DEFAULT 0.9900,
    is_hidden BOOLEAN DEFAULT FALSE,
    is_soft_hidden BOOLEAN DEFAULT FALSE,
    ai_status VARCHAR(20) DEFAULT 'approved',
    mentions JSONB DEFAULT NULL,
    link_preview JSONB DEFAULT NULL,
    edited_at TIMESTAMPTZ DEFAULT NULL,
    
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS post_edit_history (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    editor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    previous_content TEXT NOT NULL,
    previous_image_url TEXT DEFAULT NULL,
    previous_image_attachments JSONB DEFAULT NULL,
    previous_privacy VARCHAR(20) DEFAULT NULL,
    version_number INT NOT NULL DEFAULT 1,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_post_edit_history_post ON post_edit_history(post_id, edited_at DESC);

CREATE TABLE IF NOT EXISTS comment_edit_history (
    id BIGSERIAL PRIMARY KEY,
    comment_id BIGINT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    editor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    previous_content TEXT NOT NULL,
    version_number INT NOT NULL DEFAULT 1,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_comment_edit_history_comment ON comment_edit_history(comment_id, edited_at DESC);


-- ========================================================
-- 4. BẢNG POST_REACTIONS (Bày tỏ 6 loại cảm xúc: Thích, Tim, Haha, Ngạc nhiên, Buồn, Phẫn nộ)
-- ========================================================
CREATE TABLE IF NOT EXISTS post_reactions (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL, -- 'like', 'love', 'haha', 'wow', 'sad', 'angry'
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, post_id), -- Mỗi người dùng chỉ có 1 cảm xúc trên 1 bài viết
    CONSTRAINT check_valid_reaction CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'))
);

CREATE INDEX IF NOT EXISTS idx_reactions_post ON post_reactions(post_id, reaction_type);

CREATE TABLE IF NOT EXISTS comment_reactions (
    id BIGSERIAL PRIMARY KEY,
    comment_id BIGINT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL DEFAULT 'like',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_comment_reaction_user UNIQUE (comment_id, user_id),
    CONSTRAINT check_valid_comment_reaction CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'))
);

CREATE INDEX IF NOT EXISTS idx_comment_reactions_comment ON comment_reactions(comment_id, reaction_type);


-- ========================================================
-- 5. BẢNG FRIENDSHIPS (Quan hệ bạn bè)
-- ========================================================
CREATE TABLE IF NOT EXISTS friendships (
    id BIGSERIAL PRIMARY KEY,
    requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

    -- 1. Bắt buộc status chỉ được nhận các giá trị hợp lệ
    CONSTRAINT check_friendship_status CHECK (status IN ('pending', 'accepted', 'declined', 'blocked')),

    -- 2. Chặn tự gửi lời mời kết bạn cho chính mình
    CONSTRAINT check_not_self_friend CHECK (requester_id <> addressee_id)
);

-- 3. Chặn trùng lặp 2 chiều (Cặp A-B và B-A là duy nhất)
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_friendship_pair 
ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS idx_friendships_status ON friendships(status);

-- Quan hệ theo dõi có hướng. Gửi lời mời kết bạn tạo follow một chiều;
-- chấp nhận lời mời tạo follow hai chiều.
CREATE TABLE IF NOT EXISTS user_follows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followed_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_follows_pair UNIQUE (follower_id, followed_id),
    CONSTRAINT chk_user_follows_not_self CHECK (follower_id <> followed_id)
);

CREATE INDEX IF NOT EXISTS idx_user_follows_follower ON user_follows (follower_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_follows_followed ON user_follows (followed_id, created_at DESC);


-- ========================================================
-- 6. BẢNG NOTIFICATIONS (Thông báo)
-- ========================================================
CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    type VARCHAR(30) NOT NULL, -- 'like', 'comment', 'friend_request', 'friend_accept', 'system'
    content TEXT NOT NULL,
    payload JSONB,
    target_post_id BIGINT REFERENCES posts(id) ON DELETE CASCADE,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notif_recipient ON notifications(recipient_id, created_at DESC);


-- ========================================================
-- 7. BẢNG MODERATION_LOGS (Nhật ký phân tích kiểm duyệt AI)
-- ========================================================
CREATE TABLE IF NOT EXISTS moderation_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    content_type VARCHAR(20) NOT NULL, -- 'post' hoặc 'comment'
    content_id BIGINT,
    raw_text TEXT NOT NULL,
    predicted_label VARCHAR(50) NOT NULL, -- 'Normal', 'Toxic', 'Hate Speech', 'Violence'
    confidence NUMERIC(5, 4) NOT NULL,
    action_taken VARCHAR(50) NOT NULL,    -- 'allow', 'warn_user', 'cooldown_30s', 'auto_hide'
    image_review_stage VARCHAR(20),
    image_review_previous_status VARCHAR(20),
    image_review_new_status VARCHAR(20),
    image_review_scores JSONB,
    latency_ms NUMERIC(6, 2),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_posts_image_appeal_queue
    ON posts(image_moderation_status, image_moderation_appealed_at)
    WHERE image_moderation_status = 'appeal_pending';
CREATE INDEX IF NOT EXISTS idx_comments_image_appeal_queue
    ON comments(image_moderation_status, image_moderation_appealed_at)
    WHERE image_moderation_status = 'appeal_pending';

-- ========================================================
-- 8. BẢNG CONVERSATIONS (Cuộc trò chuyện & Hộp thư chờ người lạ)
-- ========================================================
CREATE TABLE IF NOT EXISTS conversations (
    id BIGSERIAL PRIMARY KEY,
    user1_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user2_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'accepted', -- 'accepted' (Hộp thư chính), 'pending' (Tin nhắn chờ từ người lạ), 'blocked'
    initiated_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- Người bắt đầu nhắn
    last_message_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_conv_not_self CHECK (user1_id <> user2_id)
);

-- Đảm bảo chỉ có 1 cuộc trò chuyện duy nhất giữa 2 người (2 chiều)
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_conversation_pair 
ON conversations (LEAST(user1_id, user2_id), GREATEST(user1_id, user2_id));

CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations(status);


-- ========================================================
-- 9. BẢNG MESSAGES (Tin nhắn chi tiết)
-- ========================================================
CREATE TABLE IF NOT EXISTS messages (
    id BIGSERIAL PRIMARY KEY,
    conversation_id BIGINT REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'sent', -- 'sent' (Đã gửi), 'delivered' (Đã nhận), 'read' (Đã xem), 'recalled' (Đã thu hồi)
    is_read BOOLEAN DEFAULT FALSE,
    is_recalled BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_not_self_message CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, receiver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_receiver_unread ON messages(receiver_id, is_read);

-- Trả lời và thả cảm xúc tin nhắn (migration 034)
-- Tin gốc bị xóa thì tin trả lời vẫn được giữ lại, chỉ mất phần trích dẫn.
ALTER TABLE messages
    ADD COLUMN IF NOT EXISTS reply_to_id BIGINT REFERENCES messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to
    ON messages(reply_to_id)
    WHERE reply_to_id IS NOT NULL;

-- Mỗi người chỉ có một cảm xúc trên mỗi tin nhắn.
CREATE TABLE IF NOT EXISTS message_reactions (
    id BIGSERIAL PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_message_reaction_user UNIQUE (message_id, user_id),
    CONSTRAINT check_valid_message_reaction
        CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'))
);


-- ========================================================
-- 10. BẢNG REPORTS (Người dùng báo cáo vi phạm: Bài viết, Bình luận, Tin nhắn)
-- ========================================================
CREATE TABLE IF NOT EXISTS reports (
    id BIGSERIAL PRIMARY KEY,
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type VARCHAR(20) NOT NULL, -- 'post', 'comment', 'message'
    target_id BIGINT NOT NULL,        -- id của post, comment, hoặc message
    content_excerpt TEXT,             -- Trích đoạn nội dung bị báo cáo (đã làm mờ PII nếu là tin nhắn)
    reason VARCHAR(50) NOT NULL,      -- 'toxic', 'hate_speech', 'violence', 'harassment', 'spam', 'misinformation', 'other'
    details TEXT,                     -- Mô tả chi tiết lý do báo cáo
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending' (chờ duyệt), 'resolved_violation' (xác nhận vi phạm), 'dismissed' (bác bỏ báo cáo)
    admin_notes TEXT,                 -- Ghi chú xử lý của Quản trị viên
    action_taken VARCHAR(50),         -- Biện pháp xử lý: 'hidden_content', 'warned_user', 'cooldown_24h', 'ban_account', 'dismissed'
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL, -- Admin tiếp nhận xử lý
    reviewed_at TIMESTAMPTZ,          -- Thời điểm xử lý xong
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_report_target_type CHECK (target_type IN ('post', 'comment', 'message')),
    CONSTRAINT chk_report_status CHECK (status IN ('pending', 'resolved_violation', 'dismissed')),
    CONSTRAINT unique_user_report UNIQUE (reporter_id, target_type, target_id) -- Chống spam: 1 người chỉ báo cáo 1 đối tượng 1 lần
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON reports(reporter_id);


-- ========================================================
-- 11. BẢNG APPEALS (Khiếu nại / Kháng nghị khi bị AI gắn nhãn vi phạm sai)
-- ========================================================
CREATE TABLE IF NOT EXISTS appeals (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- Người dùng khiếu nại
    content_type VARCHAR(20) NOT NULL, -- 'post', 'comment', 'message'
    content_id BIGINT NOT NULL,        -- id nội dung bị AI gắn nhãn
    original_text TEXT NOT NULL,       -- Nội dung nguyên văn bị phạt
    ai_predicted_label VARCHAR(50) NOT NULL, -- 'Toxic', 'Hate Speech', 'Violence'
    ai_confidence NUMERIC(5, 4),    -- Độ tin cậy AI đã gán
    ai_action_taken VARCHAR(50) NOT NULL,    -- 'auto_hide', 'warn_user', 'cooldown_30s'
    appeal_reason TEXT NOT NULL,       -- Lời giải trình của người dùng (Ví dụ: Trích dẫn văn học, ngữ cảnh hiểu lầm)
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending' (chờ duyệt), 'approved' (minh oan thành công), 'rejected' (bác bỏ khiếu nại)
    admin_notes TEXT,                  -- Lời giải thích/phản hồi từ Admin
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL, -- Admin xem xét
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_appeal_content_type CHECK (content_type IN ('post', 'comment', 'message')),
    CONSTRAINT chk_appeal_status CHECK (status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_appeals_status ON appeals(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_appeals_user ON appeals(user_id);
-- Chống spam khiếu nại: 1 người chỉ có tối đa 1 đơn khiếu nại đang chờ duyệt (pending) cho cùng 1 nội dung
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_appeal 
ON appeals(user_id, content_type, content_id) WHERE status = 'pending';


-- ========================================================
-- 12. BẢNG AI_OVERRIDE_LOGS (Nhật ký Admin hiệu chỉnh nhãn AI sai & Tái huấn luyện mô hình)
-- ========================================================
CREATE TABLE IF NOT EXISTS ai_override_logs (
    id BIGSERIAL PRIMARY KEY,
    admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
    content_type VARCHAR(20) NOT NULL, -- 'post', 'comment', 'message'
    content_id BIGINT NOT NULL,
    raw_text TEXT NOT NULL,
    override_source VARCHAR(16),
    original_ai_label VARCHAR(50) NOT NULL,  -- Nhãn AI dự đoán ban đầu (Ví dụ: Toxic)
    original_confidence NUMERIC(5, 4),
    corrected_label VARCHAR(50) NOT NULL,    -- Nhãn đúng do Admin chỉnh lại (Ví dụ: Normal)
    override_reason TEXT NOT NULL,           -- Lý do sửa nhãn (Ví dụ: 'False Positive - Từ lóng địa phương vô hại')
    is_exported_for_retraining BOOLEAN DEFAULT FALSE, -- Đã kết xuất cho tập dataset train lại chưa
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_override_content_type CHECK (content_type IN ('post', 'comment', 'message', 'image', 'post_image', 'comment_image', 'group_post'))
);

CREATE INDEX IF NOT EXISTS idx_ai_override_created ON ai_override_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_override_retrain ON ai_override_logs(is_exported_for_retraining);


-- ========================================================
-- 13. CẬP NHẬT SCHEMA (chạy lặp lại an toàn)
--     - posts.title: tiêu đề bài viết (cho phép NULL để không ảnh hưởng bài cũ)
--     - post_reactions: cho phép 6 loại cảm xúc (thêm 'haha')
--     Lý do cần khối này: CREATE TABLE IF NOT EXISTS ở trên không sửa bảng đã tồn tại.
-- ========================================================
ALTER TABLE posts ADD COLUMN IF NOT EXISTS title VARCHAR(200);

ALTER TABLE post_reactions DROP CONSTRAINT IF EXISTS check_valid_reaction;
ALTER TABLE post_reactions
    ADD CONSTRAINT check_valid_reaction
    CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'));

ALTER TABLE messages ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'sent';

ALTER TABLE posts ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;


-- ========================================================
-- 14. BẢNG USER_SETTINGS (Cài đặt người dùng & Khiên bảo vệ AI)
-- ========================================================
CREATE TABLE IF NOT EXISTS user_settings (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
    ai_shield_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ai_sensitivity VARCHAR(20) NOT NULL DEFAULT 'high',
    auto_hide_toxic_comments BOOLEAN NOT NULL DEFAULT TRUE,
    filter_keywords TEXT NOT NULL DEFAULT 'chó, ngu, rác rưởi, đồ khốn, mất dạy, óc chó, cút, giết, chém, đập',
    block_strangers_messages BOOLEAN NOT NULL DEFAULT FALSE,
    take_a_break_mode BOOLEAN NOT NULL DEFAULT FALSE,
    post_default_privacy VARCHAR(20) NOT NULL DEFAULT 'public',
    who_can_send_friend_requests VARCHAR(20) NOT NULL DEFAULT 'everyone',
    who_can_message VARCHAR(20) NOT NULL DEFAULT 'everyone',
    show_email BOOLEAN NOT NULL DEFAULT FALSE,
    show_phone BOOLEAN NOT NULL DEFAULT FALSE,
    notify_likes BOOLEAN NOT NULL DEFAULT TRUE,
    notify_comments BOOLEAN NOT NULL DEFAULT TRUE,
    notify_friend_requests BOOLEAN NOT NULL DEFAULT TRUE,
    notify_ai_warnings BOOLEAN NOT NULL DEFAULT TRUE,
    notify_messages BOOLEAN NOT NULL DEFAULT TRUE,
    notify_calls BOOLEAN NOT NULL DEFAULT TRUE,
    sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    theme VARCHAR(20) NOT NULL DEFAULT 'light',
    language VARCHAR(10) NOT NULL DEFAULT 'vi',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_settings_user_id ON user_settings(user_id);

-- ========================================================
-- 9. BẢNG VERIFICATION_CODES (Mã OTP xác nhận Email & Quên mật khẩu)
-- ========================================================
CREATE TABLE IF NOT EXISTS verification_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    code VARCHAR(10) NOT NULL,
    type VARCHAR(30) NOT NULL, -- 'email_verification', 'password_reset'
    is_used BOOLEAN DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_verification_codes_email ON verification_codes(email);
CREATE INDEX IF NOT EXISTS idx_verification_codes_code ON verification_codes(code);



-- 15. BẢNG USER_TRUST_LOGS (Nhật ký Điểm uy tín người dùng)
CREATE TABLE IF NOT EXISTS user_trust_logs (
    id SERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    change_amount INT NOT NULL,
    new_score INT NOT NULL,
    reason TEXT NOT NULL,
    action_type VARCHAR(50) NOT NULL,
    content_id INT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_trust_logs_user_id ON user_trust_logs(user_id, created_at DESC);

-- Final schema additions that were previously introduced by migrations.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS original_post_id BIGINT REFERENCES posts(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS moderation_expires_at TIMESTAMPTZ;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_soft_hidden BOOLEAN DEFAULT FALSE;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS ai_status VARCHAR(20) DEFAULT 'approved';
ALTER TABLE comments ADD COLUMN IF NOT EXISTS moderation_expires_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS payload JSONB;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS target_modality VARCHAR(20) DEFAULT 'both';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS content_excerpt TEXT;

CREATE INDEX IF NOT EXISTS idx_posts_original_post ON posts(original_post_id);
CREATE INDEX IF NOT EXISTS idx_posts_moderation_expiry ON posts(moderation_expires_at) WHERE image_moderation_status = 'rejected_hold';
CREATE INDEX IF NOT EXISTS idx_comments_moderation_expiry ON comments(moderation_expires_at) WHERE image_moderation_status = 'rejected_hold';

CREATE TABLE IF NOT EXISTS role_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    old_role VARCHAR(20) NOT NULL,
    new_role VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_role_audit_logs_actor ON role_audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_role_audit_logs_target ON role_audit_logs(target_user_id);
CREATE INDEX IF NOT EXISTS idx_role_audit_logs_created_at ON role_audit_logs(created_at DESC);

-- ========================================================
-- 15. BẢNG STORIES & TƯƠNG TÁC TIN (24H EPHEMERAL STATUS)
-- ========================================================
CREATE TABLE IF NOT EXISTS stories (
    id BIGSERIAL PRIMARY KEY,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    story_type VARCHAR(20) NOT NULL DEFAULT 'image', -- 'text', 'image', 'video'
    media_url TEXT DEFAULT NULL,
    media_thumbnail_url TEXT DEFAULT NULL,
    media_duration_seconds NUMERIC(10, 3) DEFAULT NULL,
    media_width INTEGER DEFAULT NULL,
    media_height INTEGER DEFAULT NULL,
    media_processing_status VARCHAR(30) DEFAULT NULL,
    media_moderation_summary JSONB DEFAULT NULL,
    text_content TEXT DEFAULT NULL,
    background_style JSONB DEFAULT NULL,
    privacy VARCHAR(20) NOT NULL DEFAULT 'public', -- 'public', 'friends', 'private'
    expires_at TIMESTAMPTZ NOT NULL,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,

    -- Kiểm duyệt nội dung AI
    ai_status VARCHAR(20) NOT NULL DEFAULT 'approved', -- 'approved', 'warned', 'hidden'
    ai_label VARCHAR(50) DEFAULT 'Normal',
    ai_confidence NUMERIC(5, 4) DEFAULT 0.9900,
    media_moderation_status VARCHAR(20) DEFAULT NULL, -- 'safe', 'sensitive', 'rejected_hold', 'rejected_admin'
    media_moderation_label VARCHAR(20) DEFAULT NULL,
    media_moderation_safe NUMERIC(8, 7) DEFAULT NULL,
    media_moderation_nsfw NUMERIC(8, 7) DEFAULT NULL,
    media_moderation_violence NUMERIC(8, 7) DEFAULT NULL,
    media_moderation_thresholds JSONB DEFAULT NULL,
    media_moderation_reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    media_moderation_reviewed_at TIMESTAMPTZ DEFAULT NULL,
    media_moderation_appealed_at TIMESTAMPTZ DEFAULT NULL,

    views_count INT NOT NULL DEFAULT 0,
    reactions_count INT NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stories_author ON stories(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_active_feed ON stories(created_at DESC) 
    WHERE is_deleted = FALSE AND is_archived = FALSE;
CREATE INDEX IF NOT EXISTS idx_stories_expires_at ON stories(expires_at) 
    WHERE is_archived = FALSE;

CREATE TABLE IF NOT EXISTS story_views (
    id BIGSERIAL PRIMARY KEY,
    story_id BIGINT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    viewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_story_viewer UNIQUE (story_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS idx_story_views_story_id ON story_views(story_id, viewed_at DESC);

CREATE TABLE IF NOT EXISTS story_reactions (
    id BIGSERIAL PRIMARY KEY,
    story_id BIGINT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL DEFAULT 'like',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_story_reactions_story_id ON story_reactions(story_id);

-- Moderation read models, including image_moderation_label used by review queues.
CREATE OR REPLACE VIEW moderation_content_read_model AS
SELECT 'post'::TEXT AS content_type, p.id::BIGINT AS content_id, NULL::BIGINT AS parent_post_id,
       p.author_id, u.full_name AS author_name, p.content, COALESCE(p.image_url, p.video_thumbnail_url, p.video_url) AS image_url,
       COALESCE(p.image_moderation_status, p.video_moderation_status)::VARCHAR(20) AS image_moderation_status,
       COALESCE(p.image_moderation_safe, p.video_moderation_safe) AS image_moderation_safe,
       COALESCE(p.image_moderation_nsfw, p.video_moderation_nsfw) AS image_moderation_nsfw,
       COALESCE(p.image_moderation_violence, p.video_moderation_violence) AS image_moderation_violence,
       COALESCE(p.image_moderation_thresholds, p.video_moderation_thresholds) AS image_moderation_thresholds,
       p.image_moderation_appealed_at, p.image_moderation_reviewed_by,
       p.image_moderation_reviewed_at, p.ai_label, p.ai_confidence, p.ai_status,
       (p.ai_status = 'hidden') AS is_hidden, p.created_at,
       COALESCE(p.image_moderation_label, p.video_moderation_label)::VARCHAR(20) AS image_moderation_label
FROM posts p JOIN users u ON u.id = p.author_id
UNION ALL
SELECT 'comment'::TEXT AS content_type, c.id::BIGINT AS content_id, c.post_id AS parent_post_id,
       c.author_id, u.full_name AS author_name, c.content, c.image_url,
       c.image_moderation_status::VARCHAR(20) AS image_moderation_status,
       c.image_moderation_safe, c.image_moderation_nsfw,
       c.image_moderation_violence, c.image_moderation_thresholds,
       c.image_moderation_appealed_at, c.image_moderation_reviewed_by,
       c.image_moderation_reviewed_at, c.ai_label, c.ai_confidence, c.ai_status,
       c.is_hidden, c.created_at, c.image_moderation_label::VARCHAR(20) AS image_moderation_label
FROM comments c JOIN users u ON u.id = c.author_id
UNION ALL
SELECT 'story'::TEXT AS content_type, s.id::BIGINT AS content_id, NULL::BIGINT AS parent_post_id,
       s.author_id, u.full_name AS author_name, COALESCE(s.text_content, '[Tin đa phương tiện]') AS content,
       COALESCE(s.media_thumbnail_url, s.media_url) AS image_url,
       COALESCE(s.media_moderation_status, s.media_processing_status)::VARCHAR(20) AS image_moderation_status,
       s.media_moderation_safe AS image_moderation_safe, s.media_moderation_nsfw AS image_moderation_nsfw,
       s.media_moderation_violence AS image_moderation_violence, s.media_moderation_thresholds AS image_moderation_thresholds,
       s.media_moderation_appealed_at AS image_moderation_appealed_at, s.media_moderation_reviewed_by AS image_moderation_reviewed_by,
       s.media_moderation_reviewed_at AS image_moderation_reviewed_at, s.ai_label, s.ai_confidence, s.ai_status,
       (s.ai_status = 'hidden' OR s.is_deleted = TRUE) AS is_hidden, s.created_at,
       s.media_moderation_label::VARCHAR(20) AS image_moderation_label
FROM stories s JOIN users u ON u.id = s.author_id;

CREATE OR REPLACE VIEW moderation_report_read_model AS
SELECT r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.details, r.status,
       r.admin_notes, r.action_taken, r.created_at, r.target_modality,
       reporter.full_name AS reporter_name, reporter.avatar_url AS reporter_avatar,
       p.content AS post_content, p.image_url AS post_image, p.ai_label AS post_ai_label,
       p.ai_status AS post_ai_status, parent_post.id AS parent_post_id,
       parent_post.content AS parent_post_content, parent_post.image_url AS parent_post_image,
       parent_post.ai_status AS parent_post_ai_status, parent_post.ai_label AS parent_post_ai_label,
       p.image_moderation_label AS post_image_label,
       p.image_moderation_status AS post_image_status,
       parent_post.image_moderation_status AS parent_post_image_status,
       c.content AS comment_content, c.image_url AS comment_image,
       c.ai_label AS comment_ai_label, c.image_moderation_label AS comment_image_label,
       c.image_moderation_status AS comment_image_status,
       COALESCE(author.full_name, msg_author.full_name) AS target_author_name, 
       COALESCE(author.username, msg_author.username) AS target_author_username,
       m.content AS message_content,
       r.content_excerpt
FROM reports r
LEFT JOIN users reporter ON reporter.id = r.reporter_id
LEFT JOIN posts p ON r.target_type = 'post' AND r.target_id = p.id
LEFT JOIN comments c ON r.target_type = 'comment' AND r.target_id = c.id
LEFT JOIN messages m ON r.target_type = 'message' AND r.target_id = m.id
LEFT JOIN posts parent_post ON r.target_type = 'comment' AND c.post_id = parent_post.id
LEFT JOIN users author ON ((r.target_type = 'post' AND p.author_id = author.id) OR
                           (r.target_type = 'comment' AND c.author_id = author.id))
LEFT JOIN users msg_author ON (r.target_type = 'message' AND m.sender_id = msg_author.id);

CREATE OR REPLACE VIEW moderation_appeal_read_model AS
SELECT a.id, a.user_id, a.content_type, a.content_id, a.original_text,
       a.ai_predicted_label, a.ai_confidence, a.ai_action_taken, a.appeal_reason,
       a.status, a.admin_notes, a.created_at, u.full_name AS user_name,
       u.avatar_url AS user_avatar, u.username,
       COALESCE(p.image_url, c.image_url) AS image_url,
       COALESCE(p.id, parent_post.id) AS target_post_id,
       COALESCE(p.content, parent_post.content) AS target_post_content,
       COALESCE(p.image_url, parent_post.image_url) AS target_post_image,
       COALESCE(p.ai_status, parent_post.ai_status) AS target_post_ai_status,
       COALESCE(p.ai_label, parent_post.ai_label) AS target_post_ai_label,
       COALESCE(p.image_moderation_status, parent_post.image_moderation_status) AS target_post_image_status
FROM appeals a
LEFT JOIN users u ON u.id = a.user_id
LEFT JOIN posts p ON a.content_type = 'post' AND a.content_id = p.id
LEFT JOIN comments c ON a.content_type = 'comment' AND a.content_id = c.id
LEFT JOIN posts parent_post ON a.content_type = 'comment' AND c.post_id = parent_post.id;

-- ========================================================
-- 15. BẢNG BÀI VIẾT ĐÃ LƯU (SAVED POSTS / BOOKMARKS)
-- ========================================================
CREATE TABLE IF NOT EXISTS saved_posts (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_saved_post UNIQUE (user_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_posts_user_id ON saved_posts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_posts_post_id ON saved_posts(post_id);

-- COMMUNITY GROUPS (Nhóm cộng đồng và kiểm duyệt bài đăng)
-- ========================================================
CREATE TABLE IF NOT EXISTS community_groups (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    rules TEXT NOT NULL DEFAULT '',
    privacy VARCHAR(20) NOT NULL DEFAULT 'public',
    is_discoverable BOOLEAN NOT NULL DEFAULT TRUE,
    post_approval_mode VARCHAR(20) NOT NULL DEFAULT 'manual',
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT community_groups_privacy_check CHECK (privacy IN ('public', 'private')),
    CONSTRAINT community_groups_post_approval_mode_check CHECK (post_approval_mode IN ('manual', 'automatic'))
);

CREATE TABLE IF NOT EXISTS community_group_members (
    group_id BIGINT NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'member',
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    moderation_score INT NOT NULL DEFAULT 100,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    PRIMARY KEY (group_id, user_id),
    CONSTRAINT community_group_members_role_check CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
    CONSTRAINT community_group_members_status_check CHECK (status IN ('active', 'pending', 'rejected', 'banned', 'left')),
    CONSTRAINT community_group_members_moderation_score_check CHECK (moderation_score BETWEEN 0 AND 100)
);

CREATE TABLE IF NOT EXISTS community_group_posts (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    image_url TEXT,
    image_moderation JSONB,
    review_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    ai_label VARCHAR(50) NOT NULL DEFAULT 'Review needed',
    ai_confidence NUMERIC(5, 4),
    ai_action VARCHAR(20) NOT NULL DEFAULT 'review',
    ai_source VARCHAR(20) NOT NULL DEFAULT 'legacy',
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    review_note TEXT,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    pinned_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT community_group_posts_status_check CHECK (review_status IN ('pending', 'approved', 'rejected')),
    CONSTRAINT community_group_posts_ai_action_check CHECK (ai_action IN ('allow', 'warn', 'hide', 'review'))
);

CREATE TABLE IF NOT EXISTS community_group_post_reactions (
    post_id BIGINT NOT NULL REFERENCES community_group_posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL DEFAULT 'like',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id),
    CONSTRAINT community_group_post_reactions_type_check
        CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'))
);

CREATE TABLE IF NOT EXISTS community_group_post_comments (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL REFERENCES community_group_posts(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT community_group_post_comments_content_check CHECK (length(btrim(content)) > 0)
);

CREATE TABLE IF NOT EXISTS community_group_comment_reactions (
    id BIGSERIAL PRIMARY KEY,
    comment_id BIGINT NOT NULL REFERENCES community_group_post_comments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type VARCHAR(20) NOT NULL DEFAULT 'like',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_group_comment_reaction_user UNIQUE (comment_id, user_id),
    CONSTRAINT community_group_comment_reactions_type_check CHECK (reaction_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry'))
);

CREATE INDEX IF NOT EXISTS idx_group_comment_reactions_comment ON community_group_comment_reactions(comment_id, reaction_type);

CREATE TABLE IF NOT EXISTS community_group_post_shares (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL REFERENCES community_group_posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS community_group_moderation_logs (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type VARCHAR(20) NOT NULL,
    target_post_id BIGINT REFERENCES community_group_posts(id) ON DELETE SET NULL,
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(30) NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    ai_label VARCHAR(50),
    ai_confidence NUMERIC(5, 4),
    author_trust_score_change INT NOT NULL DEFAULT 0,
    moderator_trust_score_change INT NOT NULL DEFAULT 0,
    moderator_trust_score_after INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT community_group_moderation_logs_target_check CHECK (target_type IN ('post', 'member'))
);

ALTER TABLE community_group_members
    ADD COLUMN IF NOT EXISTS moderation_score INT NOT NULL DEFAULT 100;
ALTER TABLE community_group_moderation_logs
    ADD COLUMN IF NOT EXISTS author_trust_score_change INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS moderator_trust_score_change INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS moderator_trust_score_after INT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'community_group_members_moderation_score_check'
          AND conrelid = 'community_group_members'::regclass
    ) THEN
        ALTER TABLE community_group_members
            ADD CONSTRAINT community_group_members_moderation_score_check
            CHECK (moderation_score BETWEEN 0 AND 100);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_community_groups_discover
    ON community_groups (privacy, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_group_members_user
    ON community_group_members (user_id, status, group_id);
CREATE INDEX IF NOT EXISTS idx_community_group_members_requests
    ON community_group_members (group_id, requested_at ASC)
    WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_community_group_posts_feed
    ON community_group_posts (group_id, created_at DESC)
    WHERE review_status = 'approved';
CREATE INDEX IF NOT EXISTS idx_community_group_posts_queue
    ON community_group_posts (group_id, created_at ASC)
    WHERE review_status = 'pending';
CREATE INDEX IF NOT EXISTS idx_community_group_post_comments_post
    ON community_group_post_comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_community_group_post_shares_post
    ON community_group_post_shares (post_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_group_moderation_logs_group
    ON community_group_moderation_logs (group_id, created_at DESC);

ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_attachments JSONB DEFAULT NULL;
