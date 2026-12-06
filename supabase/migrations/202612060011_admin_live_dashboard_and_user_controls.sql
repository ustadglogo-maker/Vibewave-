-- Live VibeWave administrator dashboard and user-management RPCs.
-- All privileged operations require server-managed app_metadata.role=admin and aal2.
create or replace function public.vw_admin_dashboard()
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare result jsonb;
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin'
     or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrator access denied';
  end if;
  select jsonb_build_object(
    'total_users',(select count(*) from public.users),
    'active_users',(select count(*) from public.users where account_status='active'),
    'banned_users',(select count(*) from public.users where account_status='banned'),
    'suspended_users',(select count(*) from public.users where account_status='suspended'),
    'verified_users',(select count(*) from public.users where is_verified),
    'videos',(select count(*) from public.videos),
    'pending_videos',(select count(*) from public.videos where moderation_status='pending'),
    'live_now',(select count(*) from public.lives where status='live'),
    'open_reports',(select count(*) from public.reports where status in ('open','pending')),
    'pending_withdrawals',(select count(*) from public.withdrawals where status='pending'),
    'subscribers',(select count(*) from public.subscriptions where status='active'),
    'wallet_funded',coalesce((select sum(amount) from public.wallet_transactions where status='completed' and kind in ('funding','deposit')),0),
    'wallet_currency','NGN','updated_at',now()
  ) into result;
  return result;
end; $$;

create or replace function public.vw_admin_list_users(search_text text default null,status_filter text default null,limit_rows integer default 100)
returns setof jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin'
     or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrator access denied';
  end if;
  return query select jsonb_build_object(
    'id',u.id,'name',coalesce(u.full_name,u.username,'VibeWave user'),
    'username',u.username,'email',u.email,'country',u.country,'avatar_url',u.avatar_url,
    'created_at',u.created_at,'status',u.account_status,'verified',u.is_verified,
    'monetization_enabled',u.monetization_enabled,'wallet_frozen',u.wallet_frozen,
    'followers',(select count(*) from public.follows f where f.followed_id=u.id),
    'strikes',(select count(*) from public.strikes s where s.user_id=u.id)
  ) from public.users u
  where (search_text is null or search_text='' or coalesce(u.full_name,'') ilike '%'||search_text||'%'
    or coalesce(u.username,'') ilike '%'||search_text||'%' or coalesce(u.email,'') ilike '%'||search_text||'%')
    and (status_filter is null or status_filter='All' or u.account_status=lower(status_filter))
  order by u.created_at desc limit greatest(1,least(coalesce(limit_rows,100),250));
end; $$;

create or replace function public.vw_admin_user_action(target_user uuid,action_name text,reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); affected uuid;
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin'
     or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrator access denied';
  end if;
  if target_user is null or target_user=actor then raise exception 'Invalid target user'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A reason of at least five characters is required'; end if;
  if action_name not in ('ban','suspend','unban','verify','unverify','enable_monetization','disable_monetization','freeze_wallet','unfreeze_wallet') then
    raise exception 'Unsupported administrator action';
  end if;
  update public.users set
    account_status=case when action_name='ban' then 'banned' when action_name='suspend' then 'suspended' when action_name='unban' then 'active' else account_status end,
    is_verified=case when action_name='verify' then true when action_name='unverify' then false else is_verified end,
    monetization_enabled=case when action_name='enable_monetization' then true when action_name='disable_monetization' then false else monetization_enabled end,
    wallet_frozen=case when action_name='freeze_wallet' then true when action_name='unfreeze_wallet' then false else wallet_frozen end
  where id=target_user returning id into affected;
  if affected is null then raise exception 'User not found'; end if;
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin',action_name,'user',target_user::text,trim(reason_text),jsonb_build_object('source','vibewave_admin_panel'));
  return jsonb_build_object('success',true,'user_id',affected,'action',action_name);
end; $$;

revoke all on function public.vw_admin_dashboard() from public,anon;
revoke all on function public.vw_admin_list_users(text,text,integer) from public,anon;
revoke all on function public.vw_admin_user_action(uuid,text,text) from public,anon;
grant execute on function public.vw_admin_dashboard() to authenticated;
grant execute on function public.vw_admin_list_users(text,text,integer) to authenticated;
grant execute on function public.vw_admin_user_action(uuid,text,text) to authenticated;
