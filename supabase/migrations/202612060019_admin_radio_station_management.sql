-- Radio catalogue management is limited to administrators with verified MFA.
create or replace function public.vw_admin_list_stations()
returns setof jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Administrator access denied';
  end if;
  return query select jsonb_build_object('id',s.id,'name',s.name,'country',s.country,'stream_url',s.stream_url,'tier',s.tier,'is_active',s.is_active)
  from public.stations s order by coalesce(s.country,''),s.name limit 1000;
end; $$;

create or replace function public.vw_admin_save_station(station_id uuid, station_name text, country_name text, stream text, plan_tier text, active boolean, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); affected uuid; action_label text;
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Administrator access denied';
  end if;
  if station_name is null or length(trim(station_name))<2 or length(station_name)>120 then raise exception 'Enter a station name between 2 and 120 characters'; end if;
  if stream is null or stream !~* '^https?://' then raise exception 'Enter a valid HTTP or HTTPS stream URL'; end if;
  if plan_tier not in ('free','premium') then raise exception 'Invalid station tier'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A reason of at least five characters is required'; end if;

  if station_id is null then
    insert into public.stations(name,country,stream_url,tier,is_active)
    values(trim(station_name),nullif(trim(country_name),''),trim(stream),plan_tier,coalesce(active,false))
    returning id into affected;
    action_label:='station_created';
  else
    update public.stations set name=trim(station_name),country=nullif(trim(country_name),''),stream_url=trim(stream),tier=plan_tier,is_active=coalesce(active,false)
    where id=station_id returning id into affected;
    if affected is null then raise exception 'Station not found'; end if;
    action_label:='station_updated';
  end if;
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin',action_label,'station',affected::text,trim(reason_text),jsonb_build_object('source','vibewave_admin_panel'));
  return jsonb_build_object('success',true,'station_id',affected,'action',action_label);
end; $$;

revoke all on function public.vw_admin_list_stations() from public,anon;
revoke all on function public.vw_admin_save_station(uuid,text,text,text,text,boolean,text) from public,anon;
grant execute on function public.vw_admin_list_stations() to authenticated;
grant execute on function public.vw_admin_save_station(uuid,text,text,text,text,boolean,text) to authenticated;
