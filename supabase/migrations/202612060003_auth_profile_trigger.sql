-- Create the public profile row when Supabase Auth creates an account.
-- The trigger function is isolated in a non-exposed schema and is not callable by clients.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.handle_new_vibewave_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (
    id, username, full_name, email, phone, country, city, date_of_birth, gender
  ) values (
    new.id,
    nullif(lower(trim(new.raw_user_meta_data ->> 'username')), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    new.email,
    new.phone,
    nullif(trim(new.raw_user_meta_data ->> 'country'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'city'), ''),
    nullif(new.raw_user_meta_data ->> 'date_of_birth', '')::date,
    nullif(trim(new.raw_user_meta_data ->> 'gender'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_vibewave on auth.users;
create trigger on_auth_user_created_vibewave
after insert on auth.users
for each row execute function private.handle_new_vibewave_user();

-- Admin authorization is assigned only by a trusted operator/server through app_metadata.
-- Never derive roles from user-editable raw_user_meta_data.
