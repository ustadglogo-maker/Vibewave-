# VibeWave Cloudflare D1 live schema baseline

Observed: 2026-12-06
Database: `vibewave-production` (WEUR)
Inspection method: Cloudflare D1 read-only `sqlite_master` query.
Writes performed: **0**. Schema changes performed: **0**.

This file records the deployed D1 schema as inspected. It is not a migration. Do not execute this file as SQL.

## Application tables

The following 12 application tables exist:

- `admin_action_audit`
- `auth_attempts`
- `auth_sessions`
- `comments`
- `email_verification_tokens`
- `follows`
- `likes`
- `password_reset_tokens`
- `platform_settings`
- `radio_stations`
- `users`
- `videos`

Cloudflare's internal `_cf_KV` table was also returned by sqlite_master; it is infrastructure-managed and is not counted as an application table.

## Exact deployed CREATE TABLE statements

```sql
CREATE TABLE admin_action_audit (id TEXT PRIMARY KEY,actor_id TEXT,action TEXT NOT NULL,target_type TEXT,target_id TEXT,reason TEXT,metadata TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE auth_attempts (id TEXT PRIMARY KEY,email TEXT,ip_hash TEXT,succeeded INTEGER NOT NULL DEFAULT 0 CHECK(succeeded IN (0,1)),created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE auth_sessions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),last_seen_at TEXT);

CREATE TABLE comments (id TEXT PRIMARY KEY,video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE email_verification_tokens (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL,consumed_at TEXT,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE follows (id TEXT PRIMARY KEY,follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),UNIQUE(follower_id,followed_id),CHECK(follower_id <> followed_id));

CREATE TABLE likes (id TEXT PRIMARY KEY,video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),UNIQUE(video_id,user_id));

CREATE TABLE password_reset_tokens (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL,consumed_at TEXT,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE platform_settings (setting_key TEXT PRIMARY KEY,setting_value TEXT NOT NULL DEFAULT '{}',version INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE radio_stations (id TEXT PRIMARY KEY,name TEXT NOT NULL,country TEXT,stream_url TEXT,tier TEXT NOT NULL DEFAULT 'free',is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0,1)),created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,username TEXT UNIQUE COLLATE NOCASE,password_hash TEXT,full_name TEXT,phone TEXT,country TEXT,city TEXT,date_of_birth TEXT,gender TEXT,avatar_url TEXT,cover_url TEXT,bio TEXT,role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),account_status TEXT NOT NULL DEFAULT 'active' CHECK(account_status IN ('active','banned','suspended','deleted')),is_verified INTEGER NOT NULL DEFAULT 0 CHECK(is_verified IN (0,1)),monetization_enabled INTEGER NOT NULL DEFAULT 0 CHECK(monetization_enabled IN (0,1)),wallet_frozen INTEGER NOT NULL DEFAULT 0 CHECK(wallet_frozen IN (0,1)),created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

CREATE TABLE videos (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,media_key TEXT NOT NULL,media_type TEXT NOT NULL DEFAULT 'video' CHECK(media_type IN ('video','image')),thumbnail_key TEXT,caption TEXT,moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK(moderation_status IN ('pending','approved','rejected')),moderation_reason TEXT,shadow_hidden INTEGER NOT NULL DEFAULT 0 CHECK(shadow_hidden IN (0,1)),view_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
```

## Exact explicit indexes observed

```sql
CREATE INDEX admin_audit_time_idx ON admin_action_audit(created_at DESC);
CREATE INDEX auth_attempts_email_time_idx ON auth_attempts(email,created_at);
CREATE INDEX auth_sessions_expiry_idx ON auth_sessions(expires_at);
CREATE INDEX auth_sessions_user_idx ON auth_sessions(user_id);
CREATE INDEX videos_feed_idx ON videos(moderation_status,shadow_hidden,created_at DESC);
CREATE INDEX videos_user_idx ON videos(user_id,created_at DESC);
```

Primary-key and unique constraints also create SQLite autoindexes. They are part of the table definitions above.

## Migration-history status

The inspected application schema did not include a `d1_migrations` or `schema_migrations` application table. Before enabling automated Wrangler migrations against this existing database, establish a baseline that records the already-existing schema without re-running its original CREATE statements. A baseline must be tested on a disposable D1 database first.

## Known parity gaps against Supabase source

- The Supabase source defines 40 core tables and 14 control-center tables; this D1 target has 12 application tables.
- The source table is named `stations`; D1 uses `radio_stations`.
- Source comments moderation fields are not present in D1 comments.
- Source profile `presence_visibility` is not present in D1 users.
- Source video audience targeting and view-limit fields are not present in D1 videos.
- D1 has Cloudflare-specific authentication/session/token tables. Their presence alone does not establish that the complete authentication lifecycle is implemented or secure.
- The current D1 baseline includes password_hash but this inspection does not establish which hashing algorithm existing values use. Do not enable login or migrate password hashes until the algorithm and parameters are identified and validated.

## Safe next steps

1. Preserve this baseline in version control.
2. Read and compare the exact Supabase migration definitions, constraints, indexes, triggers and RLS policies.
3. Create a tested migration-history baseline on disposable D1; do not mark an unverified migration as applied.
4. Create additive, versioned migrations that fill only verified gaps and preserve existing data.
5. Build endpoint behavior and tests before switching the frontend.
6. Back up and obtain explicit approval before any production D1 schema or data change.

The production Worker and Render/Supabase frontend were not modified during this inspection.
