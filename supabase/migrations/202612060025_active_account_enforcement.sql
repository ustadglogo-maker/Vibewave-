-- Enforce active account state for session checks and uploads.
create or replace function public.vw_my_account_status()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); status_value text;
begin
  if viewer is null then raise exception 'Sign in required'; end if;
  select account_status into status_value from public.users where id=viewer;
  if status_value is null then raise exception 'VibeWave account profile not found'; end if;
  return jsonb_build_object('status',status_value);
end; $$;
revoke all on function public.vw_my_account_status() from public,anon;
grant execute on function public.vw_my_account_status() to authenticated;

drop policy if exists "VibeWave users upload own media" on storage.objects;
create policy "VibeWave users upload own media" on storage.objects
for insert to authenticated
with check (
  bucket_id='vibewave-media'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.users u where u.id=auth.uid() and u.account_status='active')
  and exists(select 1 from public.platform_feature_flags f where f.feature_key='media_uploads_enabled' and f.enabled
    and f.country_codes @> array['*']::text[] and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()))
);

drop policy if exists "VibeWave users create pending videos" on public.videos;
create policy "VibeWave users create pending videos" on public.videos
for insert to authenticated
with check (
  user_id=(select auth.uid()) and moderation_status='pending'
  and exists(select 1 from public.users u where u.id=auth.uid() and u.account_status='active')
  and exists(select 1 from public.platform_feature_flags f where f.feature_key='media_uploads_enabled' and f.enabled
    and f.country_codes @> array['*']::text[] and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()))
);
