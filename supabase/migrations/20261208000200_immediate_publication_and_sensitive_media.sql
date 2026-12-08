-- Publish creator posts and comments immediately; run automated checks separately.
-- Sensitive media metadata is private moderation state, not a publication gate.

ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS is_sensitive boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS "VibeWave users create pending videos" ON public.videos;
DROP POLICY IF EXISTS "VibeWave users publish videos immediately" ON public.videos;
CREATE POLICY "VibeWave users publish videos immediately" ON public.videos
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND moderation_status = 'approved'
    AND COALESCE(shadow_hidden, false) = false
  );

CREATE OR REPLACE FUNCTION public.vw_add_video_comment(video_id uuid, comment_body text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  viewer uuid := auth.uid();
  new_id uuid;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'Sign in to comment'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = viewer AND account_status = 'active') THEN
    RAISE EXCEPTION 'Active account required';
  END IF;
  IF comment_body IS NULL OR length(trim(comment_body)) < 1 OR length(comment_body) > 1000 THEN
    RAISE EXCEPTION 'Comment must be between 1 and 1000 characters';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.videos
    WHERE id = vw_add_video_comment.video_id
      AND moderation_status = 'approved'
      AND COALESCE(shadow_hidden, false) = false
  ) THEN
    RAISE EXCEPTION 'Post is unavailable';
  END IF;

  INSERT INTO public.comments(video_id, user_id, body, moderation_status)
  VALUES (vw_add_video_comment.video_id, viewer, trim(comment_body), 'approved')
  RETURNING id INTO new_id;

  RETURN jsonb_build_object('id', new_id, 'moderation_status', 'approved', 'published', true);
END;
$$;

-- Let an administrator remove content that is already public.
CREATE OR REPLACE FUNCTION public.vw_admin_moderate_video(video_id uuid, decision text, reason_text text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  actor uuid := auth.uid();
  affected uuid;
BEGIN
  IF actor IS NULL
    OR COALESCE(auth.jwt()->'app_metadata'->>'role', '') <> 'admin'
    OR COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Administrator access denied';
  END IF;
  IF decision NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Invalid moderation decision'; END IF;
  IF reason_text IS NULL OR length(trim(reason_text)) < 5 THEN RAISE EXCEPTION 'A moderation reason is required'; END IF;

  UPDATE public.videos
  SET moderation_status = decision
  WHERE id = vw_admin_moderate_video.video_id
    AND (
      moderation_status = 'pending'
      OR (moderation_status = 'approved' AND decision = 'rejected')
    )
  RETURNING id INTO affected;
  IF affected IS NULL THEN RAISE EXCEPTION 'Reviewable post not found'; END IF;

  INSERT INTO public.admin_action_audit(actor_id, actor_type, action, target_type, target_id, reason, metadata)
  VALUES (actor, 'admin', 'video_' || decision, 'video', affected::text, trim(reason_text),
    jsonb_build_object('source', 'vibewave_admin_panel', 'published_post_can_be_removed', true));
  RETURN jsonb_build_object('success', true, 'video_id', affected, 'decision', decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.vw_admin_moderate_comment(comment_id uuid, decision text, reason_text text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  actor uuid := auth.uid();
  affected uuid;
BEGIN
  IF actor IS NULL
    OR COALESCE(auth.jwt()->'app_metadata'->>'role', '') <> 'admin'
    OR COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Administrator access denied';
  END IF;
  IF decision NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Invalid moderation decision'; END IF;
  IF reason_text IS NULL OR length(trim(reason_text)) < 5 THEN RAISE EXCEPTION 'A moderation reason is required'; END IF;

  UPDATE public.comments
  SET moderation_status = decision
  WHERE id = vw_admin_moderate_comment.comment_id
    AND (
      moderation_status = 'pending'
      OR (moderation_status = 'approved' AND decision = 'rejected')
    )
  RETURNING id INTO affected;
  IF affected IS NULL THEN RAISE EXCEPTION 'Reviewable comment not found'; END IF;

  INSERT INTO public.admin_action_audit(actor_id, actor_type, action, target_type, target_id, reason, metadata)
  VALUES (actor, 'admin', 'comment_' || decision, 'comment', affected::text, trim(reason_text),
    jsonb_build_object('source', 'vibewave_admin_panel', 'published_comment_can_be_removed', true));
  RETURN jsonb_build_object('success', true, 'comment_id', affected, 'decision', decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.vw_admin_pending_videos()
RETURNS SETOF jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF COALESCE(auth.jwt()->'app_metadata'->>'role', '') <> 'admin'
    OR COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'Administrator access denied';
  END IF;

  RETURN QUERY
  SELECT jsonb_build_object(
    'id', v.id,
    'media_url', v.media_url,
    'media_type', v.media_type,
    'title', v.title,
    'caption', v.caption,
    'created_at', v.created_at,
    'moderation_status', v.moderation_status,
    'is_sensitive', v.is_sensitive,
    'ai_generated_status', v.ai_generated_status,
    'fact_check_status', v.fact_check_status,
    'fact_check_reason', v.fact_check_reason,
    'creator_name', COALESCE(u.full_name, u.username, 'VibeWave user'),
    'username', u.username
  )
  FROM public.videos v
  LEFT JOIN public.users u ON u.id = v.user_id
  WHERE v.moderation_status = 'pending'
     OR (
       v.moderation_status = 'approved'
       AND (
         v.is_sensitive = true
         OR v.fact_check_status = 'likely_false'
         OR v.ai_generated_status = 'likely_ai'
       )
     )
  ORDER BY v.created_at ASC
  LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.vw_add_video_comment(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vw_add_video_comment(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.vw_admin_pending_videos() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vw_admin_pending_videos() TO authenticated;
REVOKE ALL ON FUNCTION public.vw_admin_moderate_video(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vw_admin_moderate_video(uuid, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.vw_admin_moderate_comment(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.vw_admin_moderate_comment(uuid, text, text) TO authenticated;
