create table if not exists public.phone_otp_challenges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null,
  pin_id text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table public.phone_otp_challenges enable row level security;
revoke all on table public.phone_otp_challenges from public, anon, authenticated;
grant all on table public.phone_otp_challenges to service_role;
