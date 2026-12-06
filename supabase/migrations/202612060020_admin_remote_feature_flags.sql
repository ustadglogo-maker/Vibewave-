-- Admin-managed feature switches with country targeting, schedules and audit history.
create or replace function public.vw_admin_list_feature_flags()
returns setof jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Administrator access denied';
  end if;
  return query select jsonb_build_object('feature_key',f.feature_key,'enabled',f.enabled,'country_codes',f.country_codes,
    'starts_at',f.starts_at,'ends_at',f.ends_at,'updated_at',f.updated_at)
  from public.platform_feature_flags f order by f.feature_key;
end; $$;

create or replace function public.vw_admin_set_feature_flag(feature_key text, enabled boolean, country_codes text[], starts_at timestamptz, ends_at timestamptz, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid();
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Administrator access denied';
  end if;
  if feature_key is null or feature_key !~ '^[a-z][a-z0-9_]{1,63}$' then raise exception 'Invalid feature key'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A reason of at least five characters is required'; end if;
  if starts_at is not null and ends_at is not null and ends_at<=starts_at then raise exception 'End time must be after start time'; end if;
  insert into public.platform_feature_flags(feature_key,enabled,country_codes,starts_at,ends_at,updated_by,updated_at)
  values(feature_key,coalesce(enabled,false),coalesce(country_codes,array['*']::text[]),starts_at,ends_at,actor,now())
  on conflict(feature_key) do update set enabled=excluded.enabled,country_codes=excluded.country_codes,
    starts_at=excluded.starts_at,ends_at=excluded.ends_at,updated_by=actor,updated_at=now();
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin','feature_flag_updated','feature_flag',feature_key,trim(reason_text),
    jsonb_build_object('enabled',coalesce(enabled,false),'country_codes',coalesce(country_codes,array['*']::text[])));
  return jsonb_build_object('success',true,'feature_key',feature_key,'enabled',coalesce(enabled,false));
end; $$;

create or replace function public.vw_public_feature_flags(country_code text default null)
returns jsonb language sql stable security definer
set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_object_agg(f.feature_key,f.enabled),'{}'::jsonb)
  from public.platform_feature_flags f
  where (f.country_codes @> array['*']::text[] or (country_code is not null and f.country_codes @> array[upper(country_code)]::text[]))
    and (f.starts_at is null or f.starts_at<=now())
    and (f.ends_at is null or f.ends_at>now());
$$;

revoke all on function public.vw_admin_list_feature_flags() from public,anon;
revoke all on function public.vw_admin_set_feature_flag(text,boolean,text[],timestamptz,timestamptz,text) from public,anon;
revoke all on function public.vw_public_feature_flags(text) from public;
grant execute on function public.vw_admin_list_feature_flags() to authenticated;
grant execute on function public.vw_admin_set_feature_flag(text,boolean,text[],timestamptz,timestamptz,text) to authenticated;
grant execute on function public.vw_public_feature_flags(text) to anon,authenticated;
