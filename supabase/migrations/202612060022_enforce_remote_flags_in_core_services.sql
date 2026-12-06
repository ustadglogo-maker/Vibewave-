-- Enforce admin feature switches at the database and storage layer, not only in the UI.
create or replace function public.vw_public_feed(limit_rows integer default 10, feed_mode text default 'for_you')
returns setof jsonb language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select jsonb_build_object(
    'id',v.id,'media_url',v.media_url,'media_type',v.media_type,'caption',v.caption,'created_at',v.created_at,
    'view_count',v.view_count,'creator_id',u.id,'creator_name',coalesce(u.full_name,u.username,'VibeWave creator'),
    'username',u.username,'avatar_url',u.avatar_url,
    'like_count',(select count(*) from public.likes l where l.video_id=v.id),
    'comment_count',(select count(*) from public.comments c where c.video_id=v.id and c.moderation_status='approved'),
    'liked_by_me',exists(select 1 from public.likes l where l.video_id=v.id and l.user_id=auth.uid()),
    'followed_by_me',exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=u.id)
  ) from public.videos v join public.users u on u.id=v.user_id
  where exists(select 1 from public.platform_feature_flags f where f.feature_key='feed_enabled' and f.enabled
    and (f.country_codes @> array['*']::text[]) and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()))
    and v.moderation_status='approved' and coalesce(v.shadow_hidden,false)=false and u.account_status='active'
    and (feed_mode <> 'following' or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=u.id))
  order by v.created_at desc limit greatest(1,least(coalesce(limit_rows,10),30));
$$;

create or replace function public.vw_public_stations(search_text text default null)
returns setof jsonb language sql stable security definer
set search_path = pg_catalog, public
as $$
  select jsonb_build_object('id',s.id,'name',s.name,'country',s.country,'stream_url',s.stream_url,'tier',s.tier)
  from public.stations s
  where exists(select 1 from public.platform_feature_flags f where f.feature_key='radio_enabled' and f.enabled
    and (f.country_codes @> array['*']::text[]) and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()))
    and s.is_active=true and s.stream_url is not null and length(trim(s.stream_url))>0
    and (search_text is null or search_text='' or s.name ilike '%'||search_text||'%' or coalesce(s.country,'') ilike '%'||search_text||'%')
  order by case when s.country='Nigeria' then 0 else 1 end,s.name
  limit 100;
$$;

create or replace function public.vw_toggle_video_like(video_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); existing uuid;
begin
  if viewer is null then raise exception 'Sign in to like videos'; end if;
  if not exists(select 1 from public.platform_feature_flags f where f.feature_key='feed_enabled' and f.enabled and f.country_codes @> array['*']::text[]) then
    raise exception 'The VibeWave feed is temporarily unavailable';
  end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then raise exception 'Active account required'; end if;
  if not exists(select 1 from public.videos where id=vw_toggle_video_like.video_id and moderation_status='approved' and coalesce(shadow_hidden,false)=false) then raise exception 'Video is unavailable'; end if;
  select id into existing from public.likes where likes.video_id=vw_toggle_video_like.video_id and user_id=viewer;
  if existing is null then
    insert into public.likes(video_id,user_id) values(vw_toggle_video_like.video_id,viewer);
    return jsonb_build_object('liked',true);
  else
    delete from public.likes where id=existing;
    return jsonb_build_object('liked',false);
  end if;
end; $$;

create or replace function public.vw_add_video_comment(video_id uuid, comment_body text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); new_id uuid;
begin
  if viewer is null then raise exception 'Sign in to comment'; end if;
  if not exists(select 1 from public.platform_feature_flags f where f.feature_key='comments_enabled' and f.enabled and f.country_codes @> array['*']::text[]) then raise exception 'Comments are currently disabled'; end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then raise exception 'Active account required'; end if;
  if comment_body is null or length(trim(comment_body))<1 or length(comment_body)>1000 then raise exception 'Comment must be between 1 and 1000 characters'; end if;
  if not exists(select 1 from public.videos where id=vw_add_video_comment.video_id and moderation_status='approved' and coalesce(shadow_hidden,false)=false) then raise exception 'Post is unavailable'; end if;
  insert into public.comments(video_id,user_id,body,moderation_status) values(vw_add_video_comment.video_id,viewer,trim(comment_body),'pending') returning id into new_id;
  return jsonb_build_object('id',new_id,'moderation_status','pending');
end; $$;

create or replace function public.vw_toggle_follow(target_user uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); existing uuid;
begin
  if viewer is null then raise exception 'Sign in to follow creators'; end if;
  if not exists(select 1 from public.platform_feature_flags f where f.feature_key='following_enabled' and f.enabled and f.country_codes @> array['*']::text[]) then raise exception 'Following is currently disabled'; end if;
  if target_user is null or target_user=viewer then raise exception 'You cannot follow yourself'; end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then raise exception 'Active account required'; end if;
  if not exists(select 1 from public.users where id=target_user and account_status='active') then raise exception 'Creator is unavailable'; end if;
  select id into existing from public.follows where follower_id=viewer and followed_id=target_user;
  if existing is null then insert into public.follows(follower_id,followed_id) values(viewer,target_user);return jsonb_build_object('following',true);
  else delete from public.follows where id=existing;return jsonb_build_object('following',false);end if;
end; $$;

drop policy if exists "VibeWave users upload own media" on storage.objects;
create policy "VibeWave users upload own media" on storage.objects
for insert to authenticated
with check (
  bucket_id='vibewave-media'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.platform_feature_flags f where f.feature_key='media_uploads_enabled' and f.enabled
    and f.country_codes @> array['*']::text[] and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()))
);

drop policy if exists "VibeWave users create pending videos" on public.videos;
create policy "VibeWave users create pending videos" on public.videos
for insert to authenticated
with check (
  user_id=(select auth.uid()) and moderation_status='pending'
  and exists(select 1 from public.platform_feature_flags f where f.feature_key='media_uploads_enabled' and f.enabled
    and f.country_codes @> array['*']::text[] and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()))
);
