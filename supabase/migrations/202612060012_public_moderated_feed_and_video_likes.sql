-- Public feed only exposes approved posts from active accounts.
-- Like changes are authenticated and validated in a database function.
create or replace function public.vw_public_feed(limit_rows integer default 10, feed_mode text default 'for_you')
returns setof jsonb
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select jsonb_build_object(
    'id',v.id,'media_url',v.media_url,'caption',v.caption,'created_at',v.created_at,
    'view_count',v.view_count,'creator_id',u.id,'creator_name',coalesce(u.full_name,u.username,'VibeWave creator'),
    'username',u.username,'avatar_url',u.avatar_url,
    'like_count',(select count(*) from public.likes l where l.video_id=v.id),
    'comment_count',(select count(*) from public.comments c where c.video_id=v.id),
    'liked_by_me',exists(select 1 from public.likes l where l.video_id=v.id and l.user_id=auth.uid())
  )
  from public.videos v join public.users u on u.id=v.user_id
  where v.moderation_status='approved' and coalesce(v.shadow_hidden,false)=false and u.account_status='active'
    and (feed_mode <> 'following' or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=u.id))
  order by v.created_at desc
  limit greatest(1,least(coalesce(limit_rows,10),30));
$$;

create or replace function public.vw_toggle_video_like(video_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); existing uuid;
begin
  if viewer is null then raise exception 'Sign in to like videos'; end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then
    raise exception 'Active account required';
  end if;
  if not exists(select 1 from public.videos where id=video_id and moderation_status='approved' and coalesce(shadow_hidden,false)=false) then
    raise exception 'Video is unavailable';
  end if;
  select id into existing from public.likes where likes.video_id=vw_toggle_video_like.video_id and user_id=viewer;
  if existing is null then
    insert into public.likes(video_id,user_id) values(vw_toggle_video_like.video_id,viewer);
    return jsonb_build_object('liked',true);
  else
    delete from public.likes where id=existing;
    return jsonb_build_object('liked',false);
  end if;
end;
$$;

revoke all on function public.vw_public_feed(integer,text) from public;
grant execute on function public.vw_public_feed(integer,text) to anon,authenticated;
revoke all on function public.vw_toggle_video_like(uuid) from public,anon;
grant execute on function public.vw_toggle_video_like(uuid) to authenticated;
