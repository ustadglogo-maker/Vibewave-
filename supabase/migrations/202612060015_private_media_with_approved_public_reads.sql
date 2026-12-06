-- Private media bucket. Owners, verified admins and approved public posts can read objects.
update storage.buckets set public=false where id='vibewave-media';
create schema if not exists private;
revoke all on schema private from public,anon,authenticated;
grant usage on schema private to anon,authenticated;

create or replace function private.can_read_vibewave_media(object_name text)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select
    (auth.uid() is not null and (storage.foldername(object_name))[1]=(select auth.uid())::text)
    or (coalesce(auth.jwt()->'app_metadata'->>'role','')='admin' and coalesce(auth.jwt()->>'aal','')='aal2')
    or exists(
      select 1 from public.videos v join public.users u on u.id=v.user_id
      where v.media_url=object_name and v.moderation_status='approved'
        and coalesce(v.shadow_hidden,false)=false and u.account_status='active'
    );
$$;
revoke all on function private.can_read_vibewave_media(text) from public;
grant execute on function private.can_read_vibewave_media(text) to anon,authenticated;

drop policy if exists "VibeWave users read own media" on storage.objects;
drop policy if exists "VibeWave controlled media reads" on storage.objects;
create policy "VibeWave controlled media reads" on storage.objects
for select to anon,authenticated
using (bucket_id='vibewave-media' and private.can_read_vibewave_media(name));
