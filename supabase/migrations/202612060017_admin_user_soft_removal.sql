-- Admin remove is a reversible-record-preserving soft removal: profile PII is cleared and account is marked deleted.
create or replace function public.vw_admin_user_action(target_user uuid, action_name text, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); affected uuid; prior_status text;
begin
  if actor is null
     or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin'
     or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'Administrator access denied';
  end if;
  if target_user is null or target_user = actor then
    raise exception 'Invalid target user';
  end if;
  if reason_text is null or length(trim(reason_text)) < 5 then
    raise exception 'A reason of at least five characters is required';
  end if;
  if action_name not in ('ban','suspend','unban','remove','verify','unverify','enable_monetization','disable_monetization','freeze_wallet','unfreeze_wallet') then
    raise exception 'Unsupported administrator action';
  end if;

  select account_status into prior_status from public.users where id=target_user for update;
  if prior_status is null then raise exception 'User not found'; end if;
  if prior_status='deleted' and action_name<>'remove' then
    raise exception 'Removed accounts cannot be modified through this action';
  end if;
  if action_name='unban' and prior_status not in ('banned','suspended') then
    raise exception 'Only banned or suspended accounts can be restored';
  end if;

  update public.users
  set account_status = case
        when action_name = 'ban' then 'banned'
        when action_name = 'suspend' then 'suspended'
        when action_name = 'unban' then 'active'
        when action_name = 'remove' then 'deleted'
        else account_status end,
      is_verified = case when action_name in ('verify','unverify','remove') then action_name='verify' else is_verified end,
      monetization_enabled = case when action_name in ('enable_monetization','disable_monetization','remove') then action_name='enable_monetization' else monetization_enabled end,
      wallet_frozen = case when action_name in ('freeze_wallet','unfreeze_wallet','remove') then action_name<>'unfreeze_wallet' else wallet_frozen end,
      full_name = case when action_name='remove' then null else full_name end,
      username = case when action_name='remove' then null else username end,
      email = case when action_name='remove' then null else email end,
      phone = case when action_name='remove' then null else phone end,
      avatar_url = case when action_name='remove' then null else avatar_url end,
      cover_url = case when action_name='remove' then null else cover_url end,
      bio = case when action_name='remove' then null else bio end
  where id=target_user returning id into affected;

  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin',action_name,'user',target_user::text,trim(reason_text),
         jsonb_build_object('source','vibewave_admin_panel','previous_status',prior_status));
  return jsonb_build_object('success',true,'user_id',affected,'action',action_name,
    'account_status',case when action_name='remove' then 'deleted' else null end);
end; $$;
revoke all on function public.vw_admin_user_action(uuid,text,text) from public,anon;
grant execute on function public.vw_admin_user_action(uuid,text,text) to authenticated;
