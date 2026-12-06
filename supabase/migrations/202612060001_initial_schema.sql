-- VibeWave foundation schema. Review policies and add server-side authorization before production.
create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  full_name text,
  email text,
  phone text,
  country text,
  city text,
  date_of_birth date,
  gender text,
  avatar_url text,
  cover_url text,
  bio text,
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id) on delete cascade,
  media_url text not null, caption text, audience jsonb not null default '{}'::jsonb,
  moderation_status text not null default 'pending', created_at timestamptz not null default now()
);
create table if not exists public.lives (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), title text, room_name text, status text default 'scheduled', created_at timestamptz default now());
create table if not exists public.replays (id uuid primary key default gen_random_uuid(), live_id uuid references public.lives(id), media_url text, created_at timestamptz default now());
create table if not exists public.comments (id uuid primary key default gen_random_uuid(), video_id uuid references public.videos(id) on delete cascade, user_id uuid references public.users(id), body text not null, created_at timestamptz default now());
create table if not exists public.likes (id uuid primary key default gen_random_uuid(), video_id uuid references public.videos(id) on delete cascade, user_id uuid references public.users(id), created_at timestamptz default now(), unique(video_id,user_id));
create table if not exists public.follows (id uuid primary key default gen_random_uuid(), follower_id uuid references public.users(id), followed_id uuid references public.users(id), created_at timestamptz default now(), unique(follower_id,followed_id));
create table if not exists public.support_payments (id uuid primary key default gen_random_uuid(), from_user uuid references public.users(id), to_user uuid references public.users(id), amount numeric(14,2) not null, currency text not null, status text default 'pending', provider text, created_at timestamptz default now());
create table if not exists public.wallet_transactions (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), amount numeric(14,2) not null, currency text not null, kind text not null, status text default 'pending', reference text unique, created_at timestamptz default now());
create table if not exists public.withdrawals (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), amount numeric(14,2) not null, fee numeric(14,2) default 0, net_amount numeric(14,2), currency text not null, method text, status text default 'pending', created_at timestamptz default now());
create table if not exists public.stations (id uuid primary key default gen_random_uuid(), name text not null, country text, stream_url text, tier text default 'free', is_active boolean default false);
create table if not exists public.ads (id uuid primary key default gen_random_uuid(), owner_id uuid references public.users(id), title text, creative_url text, status text default 'pending', budget numeric(14,2), created_at timestamptz default now());
create table if not exists public.reports (id uuid primary key default gen_random_uuid(), reporter_id uuid references public.users(id), target_type text not null, target_id uuid, reason text not null, status text default 'open', created_at timestamptz default now());
create table if not exists public.strikes (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), reason text not null, strike_number integer not null, created_at timestamptz default now());
create table if not exists public.bans (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), reason text, starts_at timestamptz default now(), ends_at timestamptz, permanent boolean default false);
create table if not exists public.admin_wallet (id uuid primary key default gen_random_uuid(), amount numeric(14,2) not null, currency text not null, source text not null, reference text, created_at timestamptz default now());
create table if not exists public.subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), plan text not null, status text default 'pending', provider text, starts_at timestamptz, ends_at timestamptz);
create table if not exists public.integrations (id uuid primary key default gen_random_uuid(), name text unique not null, status text default 'not_configured', public_config jsonb default '{}'::jsonb, updated_at timestamptz default now());
create table if not exists public.workers (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), permissions jsonb not null default '[]'::jsonb, active boolean default true);
create table if not exists public.referrals (id uuid primary key default gen_random_uuid(), referrer_id uuid references public.users(id), referred_id uuid references public.users(id), code text, status text default 'pending', created_at timestamptz default now());
create table if not exists public.chats (id uuid primary key default gen_random_uuid(), title text, is_group boolean default false, created_by uuid references public.users(id), created_at timestamptz default now());
create table if not exists public.chat_messages (id uuid primary key default gen_random_uuid(), chat_id uuid references public.chats(id) on delete cascade, sender_id uuid references public.users(id), body text, media_url text, message_type text default 'text', created_at timestamptz default now());
create table if not exists public.data_usage (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), bytes_used bigint default 0, source text, created_at timestamptz default now());
create table if not exists public.data_sales (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), network text not null, plan text not null, amount numeric(14,2) not null, status text default 'pending', provider_reference text, created_at timestamptz default now());
create table if not exists public.data_plans (id uuid primary key default gen_random_uuid(), network text not null, label text not null, size_mb integer not null, price numeric(14,2) not null, currency text default 'NGN', active boolean default false);
create table if not exists public.templates (id uuid primary key default gen_random_uuid(), owner_id uuid references public.users(id), title text not null, config jsonb default '{}'::jsonb, status text default 'pending');
create table if not exists public.effects (id uuid primary key default gen_random_uuid(), owner_id uuid references public.users(id), title text not null, config jsonb default '{}'::jsonb, status text default 'pending');
create table if not exists public.music_library (id uuid primary key default gen_random_uuid(), title text not null, artist text, asset_url text, license_reference text, status text default 'pending');
create table if not exists public.monetization_requests (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), status text default 'pending', submitted_at timestamptz default now());
create table if not exists public.verification_requests (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), id_document_path text, status text default 'pending', submitted_at timestamptz default now());
create table if not exists public.stories (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), media_url text not null, expires_at timestamptz);
create table if not exists public.events (id uuid primary key default gen_random_uuid(), owner_id uuid references public.users(id), title text not null, starts_at timestamptz, details jsonb default '{}'::jsonb);
create table if not exists public.ai_logs (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), event_type text not null, outcome text, details jsonb default '{}'::jsonb, created_at timestamptz default now());
create table if not exists public.ai_detections (id uuid primary key default gen_random_uuid(), target_type text not null, target_id uuid, detector text not null, score numeric(5,4), label text, action text, created_at timestamptz default now());
create table if not exists public.fake_news_reports (id uuid primary key default gen_random_uuid(), content_url text, claim text not null, sources jsonb default '[]'::jsonb, assessment text, created_at timestamptz default now());
create table if not exists public.stickers (id uuid primary key default gen_random_uuid(), owner_id uuid references public.users(id), asset_url text not null, moderation_status text default 'pending');
create table if not exists public.calls (id uuid primary key default gen_random_uuid(), chat_id uuid references public.chats(id), caller_id uuid references public.users(id), call_type text not null, status text default 'created', created_at timestamptz default now());
create table if not exists public.coins (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), balance bigint not null default 0, updated_at timestamptz default now());
create table if not exists public.boosts (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), video_id uuid references public.videos(id), amount numeric(14,2) not null, status text default 'pending', created_at timestamptz default now());
create table if not exists public.marketplace_products (id uuid primary key default gen_random_uuid(), seller_id uuid references public.users(id), title text not null, description text, price numeric(14,2), currency text, status text default 'pending');

-- RLS is enabled by default for all application tables. Add explicit least-privilege policies
-- for each feature before exposing the Supabase project to clients.
do $$
declare t text;
begin
  foreach t in array array[
    'users','videos','lives','replays','comments','likes','follows','support_payments',
    'wallet_transactions','withdrawals','stations','ads','reports','strikes','bans',
    'admin_wallet','subscriptions','integrations','workers','referrals','chats','chat_messages',
    'data_usage','data_sales','data_plans','templates','effects','music_library',
    'monetization_requests','verification_requests','stories','events','ai_logs',
    'ai_detections','fake_news_reports','stickers','calls','coins','boosts','marketplace_products'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
