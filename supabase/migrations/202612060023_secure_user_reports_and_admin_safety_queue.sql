-- Users can report posts, users and comments; admins resolve reports with MFA and audit records.
create or replace function public.vw_submit_report(target_type text, target_id uuid, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare viewer uuid := auth.uid(); new_id uuid;
begin
  if viewer is null then raise exception 'Sign in to submit a report'; end if;
  if not exists(select 1 from public.users where id=viewer and account_status='active') then raise exception 'Active account required'; end if;
  if target_type not in ('video','user','comment') or target_id is null then raise exception 'Invalid report target'; end if;
  if reason_text is null or length(trim(reason_text))<10 or length(reason_text)>1000 then raise exception 'Explain the concern in 10 to 1000 characters'; end if;
  if target_type='video' and not exists(select 1 from public.videos where id=target_id) then raise exception 'Video not found'; end if;
  if target_type='user' and not exists(select 1 from public.users where id=target_id and account_status<>'deleted') then raise exception 'User not found'; end if;
  if target_type='comment' and not exists(select 1 from public.comments where id=target_id) then raise exception 'Comment not found'; end if;
  insert into public.reports(reporter_id,target_type,target_id,reason,status)
  values(viewer,target_type,target_id,trim(reason_text),'open') returning id into new_id;
  return jsonb_build_object('success',true,'report_id',new_id,'status','open');
end; $$;

create or replace function public.vw_admin_list_reports(status_filter text default 'open')
returns setof jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Administrator access denied'; end if;
  return query select jsonb_build_object('id',r.id,'reporter_name',coalesce(u.full_name,u.username,'VibeWave user'),
    'target_type',r.target_type,'target_id',r.target_id,'reason',r.reason,'status',r.status,'created_at',r.created_at,
    'target_caption',case when r.target_type='video' then (select v.caption from public.videos v where v.id=r.target_id)
      when r.target_type='comment' then (select c.body from public.comments c where c.id=r.target_id) else null end)
  from public.reports r left join public.users u on u.id=r.reporter_id
  where status_filter='All' or r.status=status_filter
  order by r.created_at desc limit 300;
end; $$;

create or replace function public.vw_admin_resolve_report(report_id uuid, decision text, reason_text text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare actor uuid := auth.uid(); affected uuid;
begin
  if actor is null or coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin' or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Administrator access denied'; end if;
  if decision not in ('resolved','dismissed') then raise exception 'Invalid report decision'; end if;
  if reason_text is null or length(trim(reason_text))<5 then raise exception 'A reason is required'; end if;
  update public.reports set status=decision where id=vw_admin_resolve_report.report_id and status in ('open','pending') returning id into affected;
  if affected is null then raise exception 'Open report not found'; end if;
  insert into public.admin_action_audit(actor_id,actor_type,action,target_type,target_id,reason,metadata)
  values(actor,'admin','report_'||decision,'report',report_id::text,trim(reason_text),jsonb_build_object('source','vibewave_admin_panel'));
  return jsonb_build_object('success',true,'report_id',affected,'status',decision);
end; $$;

revoke all on function public.vw_submit_report(text,uuid,text) from public,anon;
revoke all on function public.vw_admin_list_reports(text) from public,anon;
revoke all on function public.vw_admin_resolve_report(uuid,text,text) from public,anon;
grant execute on function public.vw_submit_report(text,uuid,text) to authenticated;
grant execute on function public.vw_admin_list_reports(text) to authenticated;
grant execute on function public.vw_admin_resolve_report(uuid,text,text) to authenticated;
