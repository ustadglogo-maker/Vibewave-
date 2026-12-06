revoke update on table public.users from authenticated;
grant update (username, full_name, city, bio, avatar_url, cover_url, presence_visibility)
  on public.users to authenticated;
