alter table public.users
  add column if not exists phone_verified boolean not null default false;

create or replace function private.sync_vibewave_phone_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users
  set phone = coalesce(new.phone, phone),
      phone_verified = (new.phone_confirmed_at is not null)
  where id = new.id;
  return new;
end;
$$;

revoke all on function private.sync_vibewave_phone_verification()
  from public, anon, authenticated;

drop trigger if exists on_auth_user_phone_verification_sync on auth.users;
create trigger on_auth_user_phone_verification_sync
after update of phone, phone_confirmed_at on auth.users
for each row execute function private.sync_vibewave_phone_verification();
