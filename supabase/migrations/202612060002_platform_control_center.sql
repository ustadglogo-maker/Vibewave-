-- VibeWave final platform-control foundation.
-- All privileged writes must go through trusted Edge Functions/server services using service_role.
-- Do not expose service_role credentials to the browser.
create extension if not exists pgcrypto;

alter table public.users
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active','banned','suspended','deleted')),
  add column if not exists monetization_enabled boolean not null default false,
  add column if not exists wallet_frozen boolean not null default false,
  add column if not exists presence_visibility text not null default 'everyone'
    check (presence_visibility in ('everyone','followers','hidden'));

alter table public.videos
  add column if not exists view_limit bigint,
  add column if not exists view_count bigint not null default 0,
  add column if not exists audience_gender text not null default 'everyone',
  add column if not exists audience_age_groups text[] not null default array['all'],
  add column if not exists audience_countries text[] not null default array['worldwide'],
  add column if not exists shadow_hidden boolean not null default false;

create table if not exists public.admin_action_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_type text not null check (actor_type in ('admin','worker','system')),
  action text not null,
  target_type text,
  target_id text,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_feature_flags (
  feature_key text primary key,
  enabled boolean not null default true,
  country_codes text[] not null default array['*'],
  starts_at timestamptz,
  ends_at timestamptz,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  setting_key text primary key,
  setting_value jsonb not null default '{}'::jsonb,
  version bigint not null default 1,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.approval_queue (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('users','verification','monetization','ads','lives','withdrawals','workers','videos','templates','appeals','group_chats','data_vendors')),
  subject_user_id uuid references public.users(id),
  subject_id uuid,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decision_reason text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.worker_applications (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text not null,
  country text,
  position text not null,
  cv_path text,
  id_document_path text,
  motivation text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.worker_compensation (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id) on delete cascade,
  compensation_type text not null check (compensation_type in ('admin_total_percent','source_percent','fixed_salary')),
  source_key text,
  rate numeric(14,4) not null check (rate >= 0),
  currency text not null default 'NGN',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.worker_payout_requests (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null,
  payout_method text not null,
  payout_details jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','paid','rejected')),
  reviewed_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.integration_configs (
  id uuid primary key default gen_random_uuid(),
  platform text not null unique,
  enabled boolean not null default false,
  public_config jsonb not null default '{}'::jsonb,
  secret_reference text,
  show_in_share_menu boolean not null default false,
  show_in_login boolean not null default false,
  show_in_editor boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.blocked_identifiers (
  id uuid primary key default gen_random_uuid(),
  identifier_type text not null check (identifier_type in ('email','phone','device','ip')),
  identifier_hash text not null,
  reason text,
  permanent boolean not null default true,
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique(identifier_type, identifier_hash)
);

create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  event_type text not null,
  ip_address inet,
  country_code text,
  device_fingerprint_hash text,
  success boolean not null default false,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  minimum_version text,
  update_mode text not null default 'optional' check (update_mode in ('optional','forced')),
  release_notes text,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.account_appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  ban_id uuid references public.bans(id),
  appeal_reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decision_reason text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.marketplace_orders (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.marketplace_products(id),
  buyer_id uuid references public.users(id),
  seller_id uuid references public.users(id),
  amount numeric(14,2) not null check (amount > 0),
  platform_fee numeric(14,2) not null default 0,
  currency text not null,
  status text not null default 'pending' check (status in ('pending','paid','shipped','delivered','disputed','refunded','cancelled')),
  payment_reference text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.coin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  coin_amount bigint not null check (coin_amount > 0),
  money_amount numeric(14,2) not null check (money_amount >= 0),
  currency text not null,
  transaction_type text not null check (transaction_type in ('purchase','support','sticker','boost','data','refund')),
  provider text,
  provider_reference text unique,
  status text not null default 'pending' check (status in ('pending','verified','failed','refunded')),
  created_at timestamptz not null default now()
);

-- Force RLS on all privileged control tables. No anon/authenticated policies are granted here:
-- access is intentionally restricted to trusted server-side functions until explicit role policies exist.
do $$
declare t text;
begin
  foreach t in array array[
    'admin_action_audit','platform_feature_flags','platform_settings','approval_queue',
    'worker_applications','worker_compensation','worker_payout_requests','integration_configs',
    'blocked_identifiers','security_events','app_releases','account_appeals',
    'marketplace_orders','coin_transactions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create or replace function public.prevent_admin_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Admin audit records are append-only';
end;
$$;

drop trigger if exists admin_action_audit_no_update on public.admin_action_audit;
create trigger admin_action_audit_no_update
before update or delete on public.admin_action_audit
for each row execute function public.prevent_admin_audit_mutation();

create index if not exists admin_audit_created_at_idx on public.admin_action_audit(created_at desc);
create index if not exists security_events_created_at_idx on public.security_events(created_at desc);
create index if not exists approval_queue_pending_idx on public.approval_queue(category, created_at) where status='pending';
create index if not exists blocked_identifiers_lookup_idx on public.blocked_identifiers(identifier_type, identifier_hash);
