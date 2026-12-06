-- Company settings are versioned and editable only by authenticated MFA administrators.
create or replace function public.vw_admin_get_platform_settings()
returns setof jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Administrator access denied'; end if;
  return query select jsonb_build_object('setting_key',s.setting_key,'setting_value',s.setting_value,'version',s.version,'updated_at',s.updated_at)
  from public.platform_settings s order by s.setting_key;
end; $$;

create or replace function public.vw_admin_save_platform_setting(setting_key text, setting_value jsonb, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); next_version bigint;
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Administrator access denied'; end if;
  if setting_key not in ('brand','support_email','website','about_text','privacy_policy','terms_of_service','community_guidelines','theme','pricing','company_details') then
    raise exception 'Unsupported platform setting';
  end if;
  if setting_value is null or pg_column_size(setting_value)>65536 then raise exception 'Setting value is empty or too large'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A reason of at least five characters is required'; end if;
  insert into public.platform_settings(setting_key,setting_value,version,updated_by,updated_at)
  values(setting_key,setting_value,1,actor,now())
  on conflict(setting_key) do update set setting_value=excluded.setting_value,
    version=public.platform_settings.version+1,updated_by=actor,updated_at=now()
  returning version into next_version;
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin','platform_setting_updated','platform_setting',setting_key,trim(reason_text),
    jsonb_build_object('version',next_version));
  return jsonb_build_object('success',true,'setting_key',setting_key,'version',next_version);
end; $$;

create or replace function public.vw_public_platform_settings()
returns jsonb language sql stable security definer
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_object_agg(s.setting_key,s.setting_value),'{}'::jsonb)
  from public.platform_settings s
  where s.setting_key in ('brand','support_email','website','about_text','privacy_policy','terms_of_service','community_guidelines','theme');
$$;

revoke all on function public.vw_admin_get_platform_settings() from public,anon;
revoke all on function public.vw_admin_save_platform_setting(text,jsonb,text) from public,anon;
revoke all on function public.vw_public_platform_settings() from public;
grant execute on function public.vw_admin_get_platform_settings() to authenticated;
grant execute on function public.vw_admin_save_platform_setting(text,jsonb,text) to authenticated;
grant execute on function public.vw_public_platform_settings() to anon,authenticated;
