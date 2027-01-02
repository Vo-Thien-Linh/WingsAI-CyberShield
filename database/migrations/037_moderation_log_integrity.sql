ALTER TABLE appeals ALTER COLUMN ai_confidence DROP NOT NULL;
ALTER TABLE ai_override_logs DROP CONSTRAINT IF EXISTS chk_override_content_type;
ALTER TABLE ai_override_logs ADD CONSTRAINT chk_override_content_type CHECK (
  content_type IN ('post', 'comment', 'message', 'image', 'post_image', 'comment_image', 'group_post')
);
