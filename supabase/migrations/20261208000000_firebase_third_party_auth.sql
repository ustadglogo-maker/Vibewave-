-- Firebase-only client authentication with a UUID-preserving Supabase data profile map.
-- This migration is staged in GitHub and must be tested against a dedicated
-- staging Supabase project before it is applied to the connected live project.

begin;

-- Preserve existing VibeWave UUIDs and application foreign keys. Supabase Auth
-- records are retained, but new Firebase users no longer need auth.users rows.
alter table public.users drop constraint if exists users_id_fkey;
alter table public.users add column if not exists firebase_uid text;
create unique index if not exists users_firebase_uid_unique
  on public.users(firebase_uid)
  where firebase_uid is not null;

create or replace function public.vw_is_vibewave_firebase_jwt()
returns boolean
language sql
stable
set search_path = pg_catalog, public, auth
as $function$
  select
    coalesce(auth.jwt()->>'iss', '') = 'https://securetoken.google.com/vibewave-b97c1'
    and coalesce(auth.jwt()->>'aud', '') = 'vibewave-b97c1'
    and coalesce(auth.jwt()->>'email_verified', 'false') = 'true'
    and nullif(auth.jwt()->>'sub', '') is not null
    and nullif(auth.jwt()->>'email', '') is not null;
$function$;

-- Returns only the signed-in Firebase user's existing VibeWave profile.
-- The function is SECURITY DEFINER so it can safely look up the legacy profile
-- before its Firebase UID has been linked.
create or replace function public.vw_lookup_firebase_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_email text := lower(coalesce(auth.jwt()->>'email', ''));
  v_count integer;
  v_profile jsonb;
begin
  if not public.vw_is_vibewave_firebase_jwt() then
    raise exception 'A verified VibeWave Firebase identity is required';
  end if;

  select count(*) into v_count
  from public.users u
  where lower(u.email) = v_email;

  if v_count > 1 then
    raise exception 'More than one legacy profile uses this email; support must resolve the duplicate before linking';
  end if;

  select jsonb_build_object(
    'id', u.id,
    'username', u.username,
    'full_name', u.full_name,
    'email', u.email,
    'phone', u.phone,
    'country', u.country,
    'city', u.city,
    'date_of_birth', u.date_of_birth,
    'gender', u.gender,
    'is_verified', u.is_verified,
    'account_status', u.account_status,
    'is_admin', exists (
      select 1 from auth.users au
      where lower(au.email) = v_email
        and coalesce(au.raw_app_meta_data->>'role', '') = 'admin'
    )
  )
  into v_profile
  from public.users u
  where lower(u.email) = v_email
  limit 1;

  return v_profile;
end;
$function$;

-- Username availability is checked against the existing Supabase profile table
-- before a new D1 identity is created, preventing cross-database username conflicts.
create or replace function public.vw_check_firebase_username(p_username text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
  select
    public.vw_is_vibewave_firebase_jwt()
    and p_username is not null
    and length(trim(p_username)) between 3 and 24
    and trim(p_username) !~ '[^a-z0-9_]'
    and not exists (
      select 1
      from public.users u
      where lower(u.username) = lower(trim(p_username))
        and lower(coalesce(u.email, '')) <> lower(auth.jwt()->>'email')
    );
$function$;
-- using the UUID returned by the trusted Cloudflare D1 provisioning endpoint.
create or replace function public.vw_link_firebase_profile(
  p_profile_id uuid,
  p_username text,
  p_full_name text,
  p_phone text default null,
  p_country text default null,
  p_city text default null,
  p_date_of_birth date default null,
  p_gender text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_email text := lower(coalesce(auth.jwt()->>'email', ''));
  v_uid text := coalesce(auth.jwt()->>'sub', '');
  v_existing_id uuid;
  v_existing_uid text;
  v_existing_status text;
  v_result uuid;
begin
  if not public.vw_is_vibewave_firebase_jwt() then
    raise exception 'A verified VibeWave Firebase identity is required';
  end if;
  if p_profile_id is null then
    raise exception 'A VibeWave profile ID is required';
  end if;

  select u.id, u.firebase_uid, u.account_status
    into v_existing_id, v_existing_uid, v_existing_status
  from public.users u
  where lower(u.email) = v_email
  limit 1;

  if v_existing_id is not null then
    if v_existing_status <> 'active' then
      raise exception 'This VibeWave account is not active';
    end if;
    if v_existing_id <> p_profile_id then
      raise exception 'The existing VibeWave profile ID does not match the Cloudflare account';
    end if;
    if v_existing_uid is not null and v_existing_uid <> v_uid then
      raise exception 'This profile is already linked to a different Firebase identity';
    end if;

    update public.users
      set firebase_uid = v_uid,
          is_verified = true,
          username = coalesce(nullif(username, ''), nullif(lower(trim(coalesce(p_username, ''))), '')),
          full_name = coalesce(nullif(full_name, ''), nullif(trim(coalesce(p_full_name, '')), '')),
          phone = coalesce(phone, nullif(trim(coalesce(p_phone, '')), '')),
          country = coalesce(country, nullif(trim(coalesce(p_country, '')), '')),
          city = coalesce(city, nullif(trim(coalesce(p_city, '')), '')),
          date_of_birth = coalesce(date_of_birth, p_date_of_birth),
          gender = coalesce(nullif(gender, ''), nullif(trim(coalesce(p_gender, '')), ''))
    where id = v_existing_id
      and (firebase_uid is null or firebase_uid = v_uid)
    returning id into v_result;

    if v_result is null then
      raise exception 'The existing VibeWave profile could not be linked safely';
    end if;
    return v_result;
  end if;

  if p_username is null or lower(trim(p_username)) !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3-24 letters, numbers or underscores';
  end if;
  if p_full_name is null or length(trim(p_full_name)) = 0 or length(trim(p_full_name)) > 100 then
    raise exception 'A valid full name is required';
  end if;
  if p_phone is not null and length(p_phone) > 32 then
    raise exception 'Phone number is too long';
  end if;
  if p_country is not null and length(p_country) > 80 then
    raise exception 'Country value is too long';
  end if;
  if p_city is not null and length(p_city) > 100 then
    raise exception 'City value is too long';
  end if;
  if p_date_of_birth is null
     or p_date_of_birth > current_date - interval '13 years'
     or p_date_of_birth < current_date - interval '120 years' then
    raise exception 'A valid date of birth for an account holder aged 13-120 is required';
  end if;

  insert into public.users (
    id, username, full_name, email, phone, country, city,
    date_of_birth, gender, is_verified, account_status, firebase_uid
  )
  values (
    p_profile_id, lower(trim(p_username)), trim(p_full_name), v_email,
    nullif(trim(coalesce(p_phone, '')), ''),
    nullif(trim(coalesce(p_country, '')), ''),
    nullif(trim(coalesce(p_city, '')), ''),
    p_date_of_birth, nullif(trim(coalesce(p_gender, '')), ''),
    true, 'active', v_uid
  )
  returning id into v_result;

  return v_result;
end;
$function$;

-- Translate the Firebase UID (a string) to the existing VibeWave UUID used by
-- application tables, RPCs, Storage object paths and ownership foreign keys.
create or replace function public.vw_current_user_id()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
  select u.id
  from public.users u
  where public.vw_is_vibewave_firebase_jwt()
    and u.firebase_uid = auth.jwt()->>'sub'
    and lower(u.email) = lower(auth.jwt()->>'email')
  limit 1;
$function$;

revoke all on function public.vw_is_vibewave_firebase_jwt() from public, anon;
revoke all on function public.vw_lookup_firebase_profile() from public, anon;
revoke all on function public.vw_check_firebase_username(text) from public, anon;
revoke all on function public.vw_link_firebase_profile(uuid,text,text,text,text,text,date,text) from public, anon;
revoke all on function public.vw_current_user_id() from public, anon;
grant execute on function public.vw_is_vibewave_firebase_jwt() to authenticated;
grant execute on function public.vw_lookup_firebase_profile() to authenticated;
grant execute on function public.vw_check_firebase_username(text) to authenticated;
grant execute on function public.vw_link_firebase_profile(uuid,text,text,text,text,text,date,text) to authenticated;
grant execute on function public.vw_current_user_id() to authenticated;

-- Replace auth.uid() in public RPCs and the private media helper. The helper
-- returns the legacy UUID so UUID foreign keys do not need to be converted.
do $migration$
declare
  fn record;
  definition text;
begin
  for fn in
    select p.oid, pg_get_functiondef(p.oid) as definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) like '%auth.uid()%'
  loop
    definition := replace(fn.definition, 'auth.uid()', 'public.vw_current_user_id()');
    execute definition;
  end loop;
end;
$migration$;

-- Rebuild public-table owner policies using the UUID mapping helper.
drop policy if exists "Users manage own saved videos" on public.saved_videos;
create policy "Users manage own saved videos"
  on public.saved_videos
  for all
  to authenticated
  using (user_id = (select public.vw_current_user_id()))
  with check (user_id = (select public.vw_current_user_id()));

drop policy if exists users_select_own_profile on public.users;
create policy users_select_own_profile
  on public.users
  for select
  to authenticated
  using (id = (select public.vw_current_user_id()));

drop policy if exists users_update_own_profile on public.users;
create policy users_update_own_profile
  on public.users
  for update
  to authenticated
  using (id = (select public.vw_current_user_id()) and account_status = 'active')
  with check (id = (select public.vw_current_user_id()) and account_status = 'active');

drop policy if exists "VibeWave users create pending videos" on public.videos;
create policy "VibeWave users create pending videos"
  on public.videos
  for insert
  to authenticated
  with check (
    user_id = (select public.vw_current_user_id())
    and moderation_status = 'pending'
    and exists (
      select 1 from public.users u
      where u.id = (select public.vw_current_user_id())
        and u.account_status = 'active'
    )
    and exists (
      select 1 from public.platform_feature_flags f
      where f.feature_key = 'media_uploads_enabled'
        and f.enabled
        and f.country_codes @> array['*']::text[]
        and (f.starts_at is null or f.starts_at <= now())
        and (f.ends_at is null or f.ends_at > now())
    )
  );

drop policy if exists "VibeWave users read own videos" on public.videos;
create policy "VibeWave users read own videos"
  on public.videos
  for select
  to authenticated
  using (user_id = (select public.vw_current_user_id()));

-- Storage object paths use the stable VibeWave UUID, not Firebase's UID.
-- Administrator media reads require both the trusted admin role and aal2 claim.
drop policy if exists "Users delete own VibeWave videos" on storage.objects;
create policy "Users delete own VibeWave videos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'vibewave-videos'
    and (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
  );

drop policy if exists "Users read own VibeWave videos" on storage.objects;
create policy "Users read own VibeWave videos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'vibewave-videos'
    and (
      (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
      or (
        (auth.jwt()->'app_metadata'->>'role') = 'admin'
        and auth.jwt()->>'aal' = 'aal2'
      )
    )
  );

drop policy if exists "Users upload own VibeWave videos" on storage.objects;
create policy "Users upload own VibeWave videos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'vibewave-videos'
    and (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
  );

drop policy if exists "VibeWave users upload own media" on storage.objects;
create policy "VibeWave users upload own media"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'vibewave-media'
    and (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
    and exists (
      select 1 from public.users u
      where u.id = (select public.vw_current_user_id())
        and u.account_status = 'active'
    )
    and exists (
      select 1 from public.platform_feature_flags f
      where f.feature_key = 'media_uploads_enabled'
        and f.enabled
        and f.country_codes @> array['*']::text[]
        and (f.starts_at is null or f.starts_at <= now())
        and (f.ends_at is null or f.ends_at > now())
    )
  );

-- Restrict authenticated access on the VibeWave tables and Storage to this
-- Firebase project. Anonymous public-read paths remain governed by their policies.
do $issuer_policies$
declare
  table_name text;
begin
  foreach table_name in array array['users', 'saved_videos', 'videos', 'radio_stations', 'storage.objects']
  loop
    if table_name = 'storage.objects' then
      execute 'drop policy if exists "VibeWave Firebase issuer only" on storage.objects';
      execute 'create policy "VibeWave Firebase issuer only" on storage.objects as restrictive for all to authenticated using (public.vw_is_vibewave_firebase_jwt()) with check (public.vw_is_vibewave_firebase_jwt())';
    else
      execute format('drop policy if exists %I on public.%I', 'VibeWave Firebase issuer only', table_name);
      execute format(
        'create policy %I on public.%I as restrictive for all to authenticated using (public.vw_is_vibewave_firebase_jwt()) with check (public.vw_is_vibewave_firebase_jwt())',
        'VibeWave Firebase issuer only', table_name
      );
    end if;
  end loop;
end;
$issuer_policies$;

commit;

    and not exists (
      select 1
      from public.users u
      where lower(u.username) = lower(trim(p_username))
        and lower(coalesce(u.email, '')) <> lower(auth.jwt()->>'email')
    );
$function$;

-- Links an existing profile without changing its UUID, or creates a new profile
-- using the UUID returned by the trusted Cloudflare D1 provisioning endpoint.
create or replace function public.vw_link_firebase_profile(
  p_profile_id uuid,
  p_username text,
  p_full_name text,
  p_phone text default null,
  p_country text default null,
  p_city text default null,
  p_date_of_birth date default null,
  p_gender text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_email text := lower(coalesce(auth.jwt()->>'email', ''));
  v_uid text := coalesce(auth.jwt()->>'sub', '');
  v_existing_id uuid;
  v_existing_uid text;
  v_existing_status text;
  v_result uuid;
begin
  if not public.vw_is_vibewave_firebase_jwt() then
    raise exception 'A verified VibeWave Firebase identity is required';
  end if;
  if p_profile_id is null then
    raise exception 'A VibeWave profile ID is required';
  end if;

  select u.id, u.firebase_uid, u.account_status
    into v_existing_id, v_existing_uid, v_existing_status
  from public.users u
  where lower(u.email) = v_email
  limit 1;

  if v_existing_id is not null then
    if v_existing_status <> 'active' then
      raise exception 'This VibeWave account is not active';
    end if;
    if v_existing_id <> p_profile_id then
      raise exception 'The existing VibeWave profile ID does not match the Cloudflare account';
    end if;
    if v_existing_uid is not null and v_existing_uid <> v_uid then
      raise exception 'This profile is already linked to a different Firebase identity';
    end if;

    update public.users
      set firebase_uid = v_uid,
          is_verified = true,
          username = coalesce(nullif(username, ''), nullif(lower(trim(coalesce(p_username, ''))), '')),
          full_name = coalesce(nullif(full_name, ''), nullif(trim(coalesce(p_full_name, '')), '')),
          phone = coalesce(phone, nullif(trim(coalesce(p_phone, '')), '')),
          country = coalesce(country, nullif(trim(coalesce(p_country, '')), '')),
          city = coalesce(city, nullif(trim(coalesce(p_city, '')), '')),
          date_of_birth = coalesce(date_of_birth, p_date_of_birth),
          gender = coalesce(nullif(gender, ''), nullif(trim(coalesce(p_gender, '')), ''))
    where id = v_existing_id
      and (firebase_uid is null or firebase_uid = v_uid)
    returning id into v_result;

    if v_result is null then
      raise exception 'The existing VibeWave profile could not be linked safely';
    end if;
    return v_result;
  end if;

  if p_username is null or lower(trim(p_username)) !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3-24 letters, numbers or underscores';
  end if;
  if p_full_name is null or length(trim(p_full_name)) = 0 or length(trim(p_full_name)) > 100 then
    raise exception 'A valid full name is required';
  end if;
  if p_phone is not null and length(p_phone) > 32 then
    raise exception 'Phone number is too long';
  end if;
  if p_country is not null and length(p_country) > 80 then
    raise exception 'Country value is too long';
  end if;
  if p_city is not null and length(p_city) > 100 then
    raise exception 'City value is too long';
  end if;
  if p_date_of_birth is null
     or p_date_of_birth > current_date - interval '13 years'
     or p_date_of_birth < current_date - interval '120 years' then
    raise exception 'A valid date of birth for an account holder aged 13-120 is required';
  end if;

  insert into public.users (
    id, username, full_name, email, phone, country, city,
    date_of_birth, gender, is_verified, account_status, firebase_uid
  )
  values (
    p_profile_id, lower(trim(p_username)), trim(p_full_name), v_email,
    nullif(trim(coalesce(p_phone, '')), ''),
    nullif(trim(coalesce(p_country, '')), ''),
    nullif(trim(coalesce(p_city, '')), ''),
    p_date_of_birth, nullif(trim(coalesce(p_gender, '')), ''),
    true, 'active', v_uid
  )
  returning id into v_result;

  return v_result;
end;
$function$;

-- Translate the Firebase UID (a string) to the existing VibeWave UUID used by
-- application tables, RPCs, Storage object paths and ownership foreign keys.
create or replace function public.vw_current_user_id()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
  select u.id
  from public.users u
  where public.vw_is_vibewave_firebase_jwt()
    and u.firebase_uid = auth.jwt()->>'sub'
    and lower(u.email) = lower(auth.jwt()->>'email')
  limit 1;
$function$;

revoke all on function public.vw_is_vibewave_firebase_jwt() from public, anon;
revoke all on function public.vw_lookup_firebase_profile() from public, anon;
revoke all on function public.vw_link_firebase_profile(uuid,text,text,text,text,text,date,text) from public, anon;
revoke all on function public.vw_current_user_id() from public, anon;
grant execute on function public.vw_is_vibewave_firebase_jwt() to authenticated;
grant execute on function public.vw_lookup_firebase_profile() to authenticated;
grant execute on function public.vw_link_firebase_profile(uuid,text,text,text,text,text,date,text) to authenticated;
grant execute on function public.vw_current_user_id() to authenticated;

-- Replace auth.uid() in public RPCs and the private media helper. The helper
-- returns the legacy UUID so UUID foreign keys do not need to be converted.
do $migration$
declare
  fn record;
  definition text;
begin
  for fn in
    select p.oid, pg_get_functiondef(p.oid) as definition
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) like '%auth.uid()%'
  loop
    definition := replace(fn.definition, 'auth.uid()', 'public.vw_current_user_id()');
    execute definition;
  end loop;
end;
$migration$;

-- Rebuild public-table owner policies using the UUID mapping helper.
drop policy if exists "Users manage own saved videos" on public.saved_videos;
create policy "Users manage own saved videos"
  on public.saved_videos
  for all
  to authenticated
  using (user_id = (select public.vw_current_user_id()))
  with check (user_id = (select public.vw_current_user_id()));

drop policy if exists users_select_own_profile on public.users;
create policy users_select_own_profile
  on public.users
  for select
  to authenticated
  using (id = (select public.vw_current_user_id()));

drop policy if exists users_update_own_profile on public.users;
create policy users_update_own_profile
  on public.users
  for update
  to authenticated
  using (id = (select public.vw_current_user_id()) and account_status = 'active')
  with check (id = (select public.vw_current_user_id()) and account_status = 'active');

drop policy if exists "VibeWave users create pending videos" on public.videos;
create policy "VibeWave users create pending videos"
  on public.videos
  for insert
  to authenticated
  with check (
    user_id = (select public.vw_current_user_id())
    and moderation_status = 'pending'
    and exists (
      select 1 from public.users u
      where u.id = (select public.vw_current_user_id())
        and u.account_status = 'active'
    )
    and exists (
      select 1 from public.platform_feature_flags f
      where f.feature_key = 'media_uploads_enabled'
        and f.enabled
        and f.country_codes @> array['*']::text[]
        and (f.starts_at is null or f.starts_at <= now())
        and (f.ends_at is null or f.ends_at > now())
    )
  );

drop policy if exists "VibeWave users read own videos" on public.videos;
create policy "VibeWave users read own videos"
  on public.videos
  for select
  to authenticated
  using (user_id = (select public.vw_current_user_id()));

-- Storage object paths use the stable VibeWave UUID, not Firebase's UID.
-- Administrator media reads require both the trusted admin role and aal2 claim.
drop policy if exists "Users delete own VibeWave videos" on storage.objects;
create policy "Users delete own VibeWave videos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'vibewave-videos'
    and (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
  );

drop policy if exists "Users read own VibeWave videos" on storage.objects;
create policy "Users read own VibeWave videos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'vibewave-videos'
    and (
      (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
      or (
        (auth.jwt()->'app_metadata'->>'role') = 'admin'
        and auth.jwt()->>'aal' = 'aal2'
      )
    )
  );

drop policy if exists "Users upload own VibeWave videos" on storage.objects;
create policy "Users upload own VibeWave videos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'vibewave-videos'
    and (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
  );

drop policy if exists "VibeWave users upload own media" on storage.objects;
create policy "VibeWave users upload own media"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'vibewave-media'
    and (storage.foldername(name))[1] = (select public.vw_current_user_id())::text
    and exists (
      select 1 from public.users u
      where u.id = (select public.vw_current_user_id())
        and u.account_status = 'active'
    )
    and exists (
      select 1 from public.platform_feature_flags f
      where f.feature_key = 'media_uploads_enabled'
        and f.enabled
        and f.country_codes @> array['*']::text[]
        and (f.starts_at is null or f.starts_at <= now())
        and (f.ends_at is null or f.ends_at > now())
    )
  );

-- Restrict authenticated access on the VibeWave tables and Storage to this
-- Firebase project. Anonymous public-read paths remain governed by their policies.
do $issuer_policies$
declare
  table_name text;
begin
  foreach table_name in array array['users', 'saved_videos', 'videos', 'radio_stations', 'storage.objects']
  loop
    if table_name = 'storage.objects' then
      execute 'drop policy if exists "VibeWave Firebase issuer only" on storage.objects';
      execute 'create policy "VibeWave Firebase issuer only" on storage.objects as restrictive for all to authenticated using (public.vw_is_vibewave_firebase_jwt()) with check (public.vw_is_vibewave_firebase_jwt())';
    else
      execute format('drop policy if exists %I on public.%I', 'VibeWave Firebase issuer only', table_name);
      execute format(
        'create policy %I on public.%I as restrictive for all to authenticated using (public.vw_is_vibewave_firebase_jwt()) with check (public.vw_is_vibewave_firebase_jwt())',
        'VibeWave Firebase issuer only', table_name
      );
    end if;
  end loop;
end;
$issuer_policies$;

commit;
