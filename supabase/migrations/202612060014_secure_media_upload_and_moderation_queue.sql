-- User uploads enter pending moderation. Only approved media appears in public feed.
alter table public.videos add column if not exists media_type text not null default 'video';
alter table public.videos add constraint videos_media_type_check check (media_type in ('video','image')) not valid;
alter table public.videos validate constraint videos_media_type_check;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('vibewave-media','vibewave-media',true,209715200,array['video/mp4','video/webm','video/quicktime','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=209715200,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "VibeWave users upload own media" on storage.objects;
create policy "VibeWave users upload own media" on storage.objects
for insert to authenticated
with check (bucket_id='vibewave-media' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists "VibeWave users read own media" on storage.objects;
create policy "VibeWave users read own media" on storage.objects
for select to authenticated
using (bucket_id='vibewave-media' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists "VibeWave users create pending videos" on public.videos;
create policy "VibeWave users create pending videos" on public.videos
for insert to authenticated
with check (user_id=(select auth.uid()) and moderation_status='pending');

drop policy if exists "VibeWave users read own videos" on public.videos;
create policy "VibeWave users read own videos" on public.videos
for select to authenticated
using (user_id=(select auth.uid()));

create or replace function public.vw_public_feed(limit_rows integer default 10, feed_mode text default 'for_you')
returns setof jsonb language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select jsonb_build_object(
    'id',v.id,'media_url',v.media_url,'media_type',v.media_type,'caption',v.caption,'created_at',v.created_at,
    'view_count',v.view_count,'creator_id',u.id,'creator_name',coalesce(u.full_name,u.username,'VibeWave creator'),
    'username',u.username,'avatar_url',u.avatar_url,
    'like_count',(select count(*) from public.likes l where l.video_id=v.id),
    'comment_count',(select count(*) from public.comments c where c.video_id=v.id),
    'liked_by_me',exists(select 1 from public.likes l where l.video_id=v.id and l.user_id=auth.uid())
  ) from public.videos v join public.users u on u.id=v.user_id
  where v.moderation_status='approved' and coalesce(v.shadow_hidden,false)=false and u.account_status='active'
    and (feed_mode <> 'following' or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=u.id))
  order by v.created_at desc limit greatest(1,least(coalesce(limit_rows,10),30));
$$;

create or replace function public.vw_admin_pending_videos()
returns setof jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrator access denied';
  end if;
  return query select jsonb_build_object('id',v.id,'media_url',v.media_url,'media_type',v.media_type,'caption',v.caption,
    'created_at',v.created_at,'creator_name',coalesce(u.full_name,u.username,'VibeWave user'),'username',u.username)
  from public.videos v left join public.users u on u.id=v.user_id
  where v.moderation_status='pending' order by v.created_at asc limit 200;
end; $$;

create or replace function public.vw_admin_moderate_video(video_id uuid,decision text,reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); affected uuid;
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrator access denied';
  end if;
  if decision not in ('approved','rejected') then raise exception 'Invalid moderation decision'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A moderation reason is required'; end if;
  update public.videos set moderation_status=decision where id=video_id and moderation_status='pending' returning id into affected;
  if affected is null then raise exception 'Pending video not found'; end if;
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin','video_'||decision,'video',video_id::text,trim(reason_text),jsonb_build_object('source','vibewave_admin_panel'));
  return jsonb_build_object('success',true,'video_id',affected,'decision',decision);
end; $$;

revoke all on function public.vw_admin_pending_videos() from public,anon;
revoke all on function public.vw_admin_moderate_video(uuid,text,text) from public,anon;
grant execute on function public.vw_admin_pending_videos() to authenticated;
grant execute on function public.vw_admin_moderate_video(uuid,text,text) to authenticated;
