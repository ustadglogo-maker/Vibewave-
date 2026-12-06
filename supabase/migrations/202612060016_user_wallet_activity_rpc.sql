-- Authenticated users can read only their own wallet ledger entries.
create or replace function public.vw_my_wallet_activity()
returns setof jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid();
begin
  if viewer is null then raise exception 'Sign in required'; end if;
  return query
  select jsonb_build_object('id',w.id,'amount',w.amount,'currency',w.currency,'kind',w.kind,'status',w.status,'reference',w.reference,'created_at',w.created_at)
  from public.wallet_transactions w
  where w.user_id=viewer
  order by w.created_at desc limit 100;
end; $$;
revoke all on function public.vw_my_wallet_activity() from public,anon;
grant execute on function public.vw_my_wallet_activity() to authenticated;
