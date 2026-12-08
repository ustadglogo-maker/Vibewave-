-- AI-assisted safety screening and administrator approval metadata.
-- All user-submitted comments/videos remain pending until a human administrator approves.
ALTER TABLE comments ADD COLUMN ai_moderation_status TEXT NOT NULL DEFAULT 'not_run'
  CHECK (ai_moderation_status IN ('not_run','passed','flagged','unavailable'));
ALTER TABLE comments ADD COLUMN ai_moderation_reason TEXT;
ALTER TABLE comments ADD COLUMN ai_moderation_labels TEXT NOT NULL DEFAULT '[]';
ALTER TABLE comments ADD COLUMN ai_moderated_at TEXT;

ALTER TABLE videos ADD COLUMN ai_moderation_status TEXT NOT NULL DEFAULT 'not_run'
  CHECK (ai_moderation_status IN ('not_run','passed','flagged','unavailable'));
ALTER TABLE videos ADD COLUMN ai_moderation_reason TEXT;
ALTER TABLE videos ADD COLUMN ai_moderation_labels TEXT NOT NULL DEFAULT '[]';
ALTER TABLE videos ADD COLUMN ai_moderated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_comments_ai_moderation
  ON comments(ai_moderation_status, moderation_status, created_at);
CREATE INDEX IF NOT EXISTS idx_videos_ai_moderation
  ON videos(ai_moderation_status, moderation_status, created_at);
