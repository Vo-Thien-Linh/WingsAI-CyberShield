-- Video media metadata and fail-closed moderation state for posts and stories.
ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS media_type VARCHAR(20),
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS video_thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS video_duration_seconds NUMERIC(10, 3),
  ADD COLUMN IF NOT EXISTS video_width INTEGER,
  ADD COLUMN IF NOT EXISTS video_height INTEGER,
  ADD COLUMN IF NOT EXISTS video_processing_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS video_moderation_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS video_moderation_label VARCHAR(30),
  ADD COLUMN IF NOT EXISTS video_moderation_safe NUMERIC(8, 7),
  ADD COLUMN IF NOT EXISTS video_moderation_nsfw NUMERIC(8, 7),
  ADD COLUMN IF NOT EXISTS video_moderation_violence NUMERIC(8, 7),
  ADD COLUMN IF NOT EXISTS video_moderation_thresholds JSONB,
  ADD COLUMN IF NOT EXISTS video_moderation_summary JSONB;

ALTER TABLE stories
  ADD COLUMN IF NOT EXISTS media_thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS media_duration_seconds NUMERIC(10, 3),
  ADD COLUMN IF NOT EXISTS media_width INTEGER,
  ADD COLUMN IF NOT EXISTS media_height INTEGER,
  ADD COLUMN IF NOT EXISTS media_processing_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS media_moderation_summary JSONB;

CREATE INDEX IF NOT EXISTS idx_posts_video_processing_status
  ON posts(video_processing_status) WHERE video_url IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stories_media_processing_status
  ON stories(media_processing_status) WHERE story_type = 'video';
