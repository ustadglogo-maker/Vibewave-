-- Comments are private pending review; only approved comments are returned publicly.
alter table public.comments add column if not exists moderation_status text not null default 'pending';
alter table public.comments drop constraint if exists comments_moderation_status_check;
alter table public.comments add constraint comments_moderation_status_check check (moderation_status in ('pending','approved','rejected'));

create or replace function public.vw_list_video_comments(video_id uuid, limit_rows integer default 50)
returns setof jsonb language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select jsonb_build_object('id',c.id,'body',c.body,'created_at',c.created_at,
    'author_name',coalesce(u.full_name,u.username,'VibeWave user'),'username',u.username,'avatar_url',u.avatar_url)
  from public.comments c join public.users u on u.id=c.user_id
  where c.video_id=vw_list_video_comments.video_id and c.moderation_status='approved'
    and u.account_status='active'
    and exists(select 1 from public.videos v where v.id=c.video_id and v.moderation_status='approved' and coalesce(v.shadow_hidden,false)=false)
  order by c.created_at desc limit greatest(1,least(coalesce(limit_rows,50),100));
$$;

create or replace function public.vw_add_video_comment(video_id uuid, comment_body text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); new_id uuid;
begin
  if viewer is null then raise exception 'Sign in to comment'; end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then raise exception 'Active account required'; end if;
  if comment_body is null or length(trim(comment_body))<1 or length(comment_body)>1000 then raise exception 'Comment must be between 1 and 1000 characters'; end if;
  if not exists(select 1 from public.videos where id=vw_add_video_comment.video_id and moderation_status='approved' and coalesce(shadow_hidden,false)=false) then raise exception 'Post is unavailable'; end if;
  insert into public.comments(video_id,user_id,body,moderation_status)
  values(vw_add_video_comment.video_id,viewer,trim(comment_body),'pending') returning id into new_id;
  return jsonb_build_object('id',new_id,'moderation_status','pending');
end; $$;

create or replace function public.vw_toggle_follow(target_user uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); existing uuid;
begin
  if viewer is null then raise exception 'Sign in to follow creators'; end if;
  if target_user is null or target_user=viewer then raise exception 'You cannot follow yourself'; end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then raise exception 'Active account required'; end if;
  if not exists(select 1 from public.users where id=target_user and account_status='active') then raise exception 'Creator is unavailable'; end if;
  select id into existing from public.follows where follower_id=viewer and followed_id=target_user;
  if existing is null then
    insert into public.follows(follower_id,followed_id) values(viewer,target_user);
    return jsonb_build_object('following',true);
  else
    delete from public.follows where id=existing;
    return jsonb_build_object('following',false);
  end if;
end; $$;

create or replace function public.vw_admin_pending_comments()
returns setof jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Administrator access denied';
  end if;
  return query select jsonb_build_object('id',c.id,'body',c.body,'created_at',c.created_at,
    'author_name',coalesce(u.full_name,u.username,'VibeWave user'),'username',u.username,
    'video_id',v.id,'video_caption',v.caption)
  from public.comments c join public.users u on u.id=c.user_id join public.videos v on v.id=c.video_id
  where c.moderation_status='pending' order by c.created_at asc limit 200;
end; $$;

create or replace function public.vw_admin_moderate_comment(comment_id uuid, decision text, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); affected uuid;
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Administrator access denied';
  end if;
  if decision not in ('approved','rejected') then raise exception 'Invalid moderation decision'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A moderation reason is required'; end if;
  update public.comments set moderation_status=decision
  where id=vw_admin_moderate_comment.comment_id and moderation_status='pending'
  returning id into affected;
  if affected is null then raise exception 'Pending comment not found'; end if;
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin','comment_'||decision,'comment',comment_id::text,trim(reason_text),jsonb_build_object('source','vibewave_admin_panel'));
  return jsonb_build_object('success',true,'comment_id',affected,'decision',decision);
end; $$;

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
  where v.moderation_status='approved' and coalesce(v.shadow_hidden,false)=false and u.account_status='active'
    and (feed_mode <> 'following' or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followed_id=u.id))
  order by v.created_at desc limit greatest(1,least(coalesce(limit_rows,10),30));
$$;

revoke all on function public.vw_list_video_comments(uuid,integer) from public;
revoke all on function public.vw_add_video_comment(uuid,text) from public,anon;
revoke all on function public.vw_toggle_follow(uuid) from public,anon;
revoke all on function public.vw_admin_pending_comments() from public,anon;
revoke all on function public.vw_admin_moderate_comment(uuid,text,text) from public,anon;
grant execute on function public.vw_list_video_comments(uuid,integer) to anon,authenticated;
grant execute on function public.vw_add_video_comment(uuid,text) to authenticated;
grant execute on function public.vw_toggle_follow(uuid) to authenticated;
grant execute on function public.vw_admin_pending_comments() to authenticated;
grant execute on function public.vw_admin_moderate_comment(uuid,text,text) to authenticated;
