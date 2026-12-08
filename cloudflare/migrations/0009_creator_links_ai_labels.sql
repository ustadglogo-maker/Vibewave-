-- Public creator links and transparent AI-content/fact-check labels.
ALTER TABLE users ADD COLUMN website_url TEXT;
ALTER TABLE users ADD COLUMN app_url TEXT;

ALTER TABLE videos ADD COLUMN ai_generated_status TEXT NOT NULL DEFAULT 'not_checked'
  CHECK (ai_generated_status IN ('not_checked','likely_ai','likely_human','uncertain','unavailable'));
ALTER TABLE videos ADD COLUMN fact_check_status TEXT NOT NULL DEFAULT 'not_checked'
  CHECK (fact_check_status IN ('not_checked','potential_misinformation','likely_false','supported','mixed','unverified','unavailable'));
ALTER TABLE videos ADD COLUMN fact_check_reason TEXT;
ALTER TABLE videos ADD COLUMN fact_check_sources TEXT NOT NULL DEFAULT '[]';
ALTER TABLE videos ADD COLUMN ai_content_checked_at TEXT;

ALTER TABLE comments ADD COLUMN ai_generated_status TEXT NOT NULL DEFAULT 'not_checked'
  CHECK (ai_generated_status IN ('not_checked','likely_ai','likely_human','uncertain','unavailable'));
ALTER TABLE comments ADD COLUMN fact_check_status TEXT NOT NULL DEFAULT 'not_checked'
  CHECK (fact_check_status IN ('not_checked','potential_misinformation','likely_false','supported','mixed','unverified','unavailable'));
ALTER TABLE comments ADD COLUMN fact_check_reason TEXT;
ALTER TABLE comments ADD COLUMN fact_check_sources TEXT NOT NULL DEFAULT '[]';
ALTER TABLE comments ADD COLUMN ai_content_checked_at TEXT;

CREATE INDEX IF NOT EXISTS idx_videos_fact_check ON videos(fact_check_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_fact_check ON comments(fact_check_status, created_at DESC);
