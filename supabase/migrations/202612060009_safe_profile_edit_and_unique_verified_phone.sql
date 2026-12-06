create unique index if not exists users_verified_phone_unique
  on public.users (phone)
  where phone_verified = true and phone is not null;

grant update (username, full_name, city, bio, avatar_url, cover_url, presence_visibility)
  on public.users to authenticated;

drop policy if exists users_update_own_profile on public.users;
create policy users_update_own_profile
  on public.users
  for update
  to authenticated
  using (id = (select auth.uid()) and account_status = 'active')
  with check (id = (select auth.uid()) and account_status = 'active');
