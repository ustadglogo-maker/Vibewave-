-- Creator links and transparent AI-content/fact-check metadata.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS website_url text,
  ADD COLUMN IF NOT EXISTS app_url text;

ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS ai_generated_status text NOT NULL DEFAULT 'not_checked'
    CHECK (ai_generated_status IN ('not_checked','likely_ai','likely_human','uncertain','unavailable')),
  ADD COLUMN IF NOT EXISTS fact_check_status text NOT NULL DEFAULT 'not_checked'
    CHECK (fact_check_status IN ('not_checked','potential_misinformation','likely_false','supported','mixed','unverified','unavailable')),
  ADD COLUMN IF NOT EXISTS fact_check_reason text,
  ADD COLUMN IF NOT EXISTS fact_check_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ai_content_checked_at timestamptz;

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS ai_generated_status text NOT NULL DEFAULT 'not_checked'
    CHECK (ai_generated_status IN ('not_checked','likely_ai','likely_human','uncertain','unavailable')),
  ADD COLUMN IF NOT EXISTS fact_check_status text NOT NULL DEFAULT 'not_checked'
    CHECK (fact_check_status IN ('not_checked','potential_misinformation','likely_false','supported','mixed','unverified','unavailable')),
  ADD COLUMN IF NOT EXISTS fact_check_reason text,
  ADD COLUMN IF NOT EXISTS fact_check_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ai_content_checked_at timestamptz;

CREATE INDEX IF NOT EXISTS videos_fact_check_status_idx ON public.videos(fact_check_status, created_at DESC);
CREATE INDEX IF NOT EXISTS comments_fact_check_status_idx ON public.comments(fact_check_status, created_at DESC);
