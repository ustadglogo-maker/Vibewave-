-- VibeWave public-feed moderation and audience metadata.
-- This migration is applied once by Wrangler's D1 migration runner.
ALTER TABLE comments
  ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (moderation_status IN ('pending','approved','rejected'));
ALTER TABLE comments ADD COLUMN moderation_reason TEXT;

ALTER TABLE videos ADD COLUMN view_limit INTEGER;
ALTER TABLE videos ADD COLUMN audience_gender TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE videos ADD COLUMN audience_age_groups TEXT NOT NULL DEFAULT '["all"]';
ALTER TABLE videos ADD COLUMN audience_countries TEXT NOT NULL DEFAULT '["worldwide"]';

ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0 CHECK(phone_verified IN (0,1));
ALTER TABLE users ADD COLUMN presence_visibility TEXT NOT NULL DEFAULT 'everyone'
  CHECK(presence_visibility IN ('everyone','followers','hidden'));

CREATE INDEX IF NOT EXISTS idx_comments_video_moderation_created
  ON comments(video_id,moderation_status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_status_created
  ON videos(moderation_status,shadow_hidden,created_at DESC);
