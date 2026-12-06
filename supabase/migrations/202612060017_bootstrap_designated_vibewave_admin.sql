-- Reserve the user-designated owner mailbox as the first administrator.
-- The user must still control and confirm this email address and enroll TOTP MFA.
create or replace function private.bootstrap_vibewave_admin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, auth, private
as $$
begin
  if lower(coalesce(new.email,'')) = 'adminsecurebank73@gmail.com' then
    update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || jsonb_build_object('role','admin')
    where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.bootstrap_vibewave_admin() from public,anon,authenticated;
drop trigger if exists vibewave_bootstrap_initial_admin on auth.users;
create trigger vibewave_bootstrap_initial_admin
after insert or update of email on auth.users
for each row execute function private.bootstrap_vibewave_admin();
