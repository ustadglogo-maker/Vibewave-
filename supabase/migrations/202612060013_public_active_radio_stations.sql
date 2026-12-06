-- Only active radio stations with real stream URLs are exposed to listeners.
create or replace function public.vw_public_stations(search_text text default null)
returns setof jsonb
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select jsonb_build_object('id',s.id,'name',s.name,'country',s.country,'stream_url',s.stream_url,'tier',s.tier)
  from public.stations s
  where s.is_active=true and s.stream_url is not null and length(trim(s.stream_url))>0
    and (search_text is null or search_text='' or s.name ilike '%'||search_text||'%' or coalesce(s.country,'') ilike '%'||search_text||'%')
  order by case when s.country='Nigeria' then 0 else 1 end,s.name
  limit 100;
$$;
revoke all on function public.vw_public_stations(text) from public;
grant execute on function public.vw_public_stations(text) to anon,authenticated;
