# VibeWave schema parity — source-of-truth mapping

**Status: analysis in progress. Do not apply the draft D1 migrations to production yet.**

The Supabase migration files in `supabase/migrations/` are the source of truth for existing feature semantics. This mapping deliberately distinguishes exact source definitions from Cloudflare implementation decisions.

## Verified source schema

### Initial application tables (40)

The initial migration `202612060001_initial_schema.sql` defines:

| Table | Important source fields / relationships |
|---|---|
| users | Auth user UUID PK; username, full_name, email, phone, country, city, date_of_birth, gender, avatar_url, cover_url, bio, is_verified, created_at |
| videos | UUID PK; user_id; media_url; caption; audience JSON; moderation_status; created_at |
| lives | user_id, title, room_name, status |
| replays | live_id, media_url |
| comments | video_id, user_id, body |
| likes | video_id, user_id; unique(video_id,user_id) |
| follows | follower_id, followed_id; unique(follower_id,followed_id) |
| support_payments | from_user, to_user, amount NUMERIC(14,2), currency, status, provider |
| wallet_transactions | user_id, amount NUMERIC(14,2), currency, kind, status, unique reference |
| withdrawals | user_id, amount, fee, net_amount, currency, method, status |
| stations | name, country, stream_url, tier, is_active |
| ads | owner_id, title, creative_url, status, budget |
| reports | reporter_id, target_type, target_id UUID, reason, status |
| strikes | user_id, reason, strike_number |
| bans | user_id, reason, starts_at, ends_at, permanent |
| admin_wallet | amount, currency, source, reference |
| subscriptions | user_id, plan, status, provider, starts_at, ends_at |
| integrations | unique name, status, public_config JSON |
| workers | user_id, permissions JSON, active |
| referrals | referrer_id, referred_id, code, status |
| chats | title, is_group, created_by |
| chat_messages | chat_id, sender_id, body, media_url, message_type |
| data_usage | user_id, bytes_used, source |
| data_sales | user_id, network, plan, amount, status, provider_reference |
| data_plans | network, label, size_mb, price, currency, active |
| templates | owner_id, title, config JSON, status |
| effects | owner_id, title, config JSON, status |
| music_library | title, artist, asset_url, license_reference, status |
| monetization_requests | user_id, status, submitted_at |
| verification_requests | user_id, id_document_path, status, submitted_at |
| stories | user_id, media_url, expires_at |
| events | owner_id, title, starts_at, details JSON |
| ai_logs | user_id, event_type, outcome, details JSON |
| ai_detections | target_type, target_id UUID, detector, score, label, action |
| fake_news_reports | content_url, claim, sources JSON, assessment |
| stickers | owner_id, asset_url, moderation_status |
| calls | chat_id, caller_id, call_type, status |
| coins | id UUID PK, user_id, balance |
| boosts | user_id, video_id, amount, status |
| marketplace_products | seller_id, title, description, price, currency, status |

The initial migration enables RLS on all these tables. The Cloudflare replacement must preserve the intended server-side authorization; it must not expose direct browser access to D1.

### Control-center tables (14)

Migration `202612060002_platform_control_center.sql` adds:
- admin_action_audit (append-only; actor_type, action, target, reason, metadata, IP, timestamp)
- platform_feature_flags (key, enabled, country_codes, schedule, updated_by)
- platform_settings (key, JSON value, version, updated_by)
- approval_queue (category, subject user/id, JSON payload, decision status/reason/actor/timestamps)
- worker_applications (applicant contact details, position, CV/document paths, motivation, status)
- worker_compensation (worker, compensation_type, source_key, rate, currency, active)
- worker_payout_requests (worker, amount, currency, payout_method, payout_details, status/reviewer)
- integration_configs (platform, enabled, public_config, secret_reference, menu visibility flags)
- blocked_identifiers (type, hash, reason, permanence, expiry, creator)
- security_events (user, event, IP, country, device hash, success, details)
- app_releases (version, minimum_version, update_mode, release notes, publication time)
- account_appeals (user, ban, reason, status, decision)
- marketplace_orders (product, buyer, seller, amount, platform_fee, currency, status, payment reference)
- coin_transactions (user, coin_amount, money_amount, currency, transaction_type, provider/reference, status)

## Later source migrations that change behavior

- `202612060002`: users gain account_status, monetization_enabled, wallet_frozen, presence_visibility; videos gain view_limit, view_count, audience_gender, audience_age_groups, audience_countries, shadow_hidden.
- `202612060003`: Auth-user creation trigger copies signup metadata into users.
- `202612060007`: phone_verified plus Auth phone-confirmation synchronization.
- `202612060008`: private phone_otp_challenges table, service-role only.
- `202612060009` and `010`: verified-phone uniqueness and restricted self-profile update columns.
- `202612060011`: MFA AAL2 admin dashboard, user listing and user-action RPCs.
- `202612060012`: public feed only shows approved, non-hidden videos from active accounts; authenticated like toggle.
- `202612060013`: active radio stations API semantics.
- `202612060014` and `015`: private media bucket and secure uploads; pending uploads are not public; approved public media reads only.
- `202612060016`: wallet activity RPC.
- `202612060017`: soft user removal and designated admin bootstrap.
- `202612060018`: pending/approved/rejected comment moderation, real following feed, MFA admin comment moderation.
- `202612060019`: admin radio station management.
- `202612060020`–`022`: remote feature flags and enforcement.
- `202612060023`: authenticated user reports and admin safety queue.
- `202612060024`: versioned company/platform settings.
- `202612060025`: active-account enforcement.


## Live D1 inspection — 2026-12-06

Read-only Cloudflare D1 queries are now succeeding. The following is observed directly from `sqlite_master` and `PRAGMA table_info` on database `vibewave-production`; no writes were performed.

### Actual application tables present (12)

`admin_action_audit`, `auth_attempts`, `auth_sessions`, `comments`, `email_verification_tokens`, `follows`, `likes`, `password_reset_tokens`, `platform_settings`, `radio_stations`, `users`, `videos`.

### Live column inventory

| Table | Live D1 columns |
|---|---|
| admin_action_audit | id, actor_id, action, target_type, target_id, reason, metadata, created_at |
| auth_attempts | id, email, ip_hash, succeeded, created_at |
| auth_sessions | id, user_id, token_hash, expires_at, created_at, last_seen_at |
| comments | id, video_id, user_id, body, created_at |
| email_verification_tokens | id, user_id, token_hash, expires_at, consumed_at, created_at |
| follows | id, follower_id, followed_id, created_at |
| likes | id, video_id, user_id, created_at |
| password_reset_tokens | id, user_id, token_hash, expires_at, consumed_at, created_at |
| platform_settings | setting_key, setting_value, version, updated_at |
| radio_stations | id, name, country, stream_url, tier, is_active, created_at |
| users | id, email, username, password_hash, full_name, phone, country, city, date_of_birth, gender, avatar_url, cover_url, bio, role, account_status, is_verified, monetization_enabled, wallet_frozen, created_at, updated_at |
| videos | id, user_id, media_key, media_type, thumbnail_key, caption, moderation_status, moderation_reason, shadow_hidden, view_count, created_at |

### Confirmed schema mismatches / implementation blockers

- D1 has `radio_stations`; the original PostgreSQL source table is `stations`. Existing Worker radio query correctly targets the D1 name, but a future adapter must explicitly map this.
- D1 `comments` has no `moderation_status`. The branch Worker feed query was corrected to count comments using existing columns, and a Worker test guards against reintroducing the missing-column reference. This only provides an aggregate count; comment moderation/visibility behavior is still not implemented. Do not expose comment creation or moderation until the schema and API behavior are completed.
- D1 `users` has `role` and `updated_at`, but no `presence_visibility`; it has `account_status`, `is_verified`, `monetization_enabled`, and `wallet_frozen`.
- D1 `videos` has `media_key`, `media_type`, `thumbnail_key`, `moderation_reason`, `shadow_hidden`, and `view_count`; it does not currently have source audience targeting fields `view_limit`, `audience_gender`, `audience_age_groups`, or `audience_countries`.
- D1 `admin_action_audit` lacks source fields `actor_type` and `ip_address`.
- D1 currently contains only the 12 listed application tables; the 40 source feature tables and 14 control-center tables have not been fully represented in this database.
- D1 authentication tables are Cloudflare-specific implementation tables, not direct PostgreSQL table copies. Their security and token lifecycle still need implementation and tests.
- The exact D1 table/index inventory query also showed indexes for auth attempts, sessions, videos feed/user, and primary/unique autoindexes. A full foreign-key and index audit remains outstanding.

This inspection supersedes the earlier note that D1 schema introspection was blocked by `SQLITE_AUTH`. The permission issue was resolved for read-only D1 query access on this account.

## Current Cloudflare implementation blockers

1. The D1 introspection permission issue is resolved. `D1_BASELINE.md` records the exact read-only live schema inventory.
2. `worker/migrations/0001_core.sql` matches the observed live application schema; it remains a candidate baseline requiring disposable-database Wrangler validation.
3. Draft `0002_feature_schema.sql` and `0003_feed_moderation_metadata.sql` are not faithful, production-ready migrations. See `SCHEMA_GAP_REGISTER.md`; do not apply them to production.
4. The Worker feed is a limited public feed only. Full authentication, personalized likes/follows, following-feed authorization, view-count recording and feature APIs remain incomplete.
5. Cloudflare Auth/session/email verification, secure media upload, admin/MFA and full feature API parity are not implemented.

## Safe next implementation sequence

1. Read-only D1 introspection is now available. The live table/column/index baseline is recorded in `D1_BASELINE.md`; the exact observed application tables match `worker/migrations/0001_core.sql`.
2. Complete foreign-key/index/trigger inventory and confirm Wrangler migration-history state. The D1 application schema has 12 tables, while the source has 40 core and 14 control-center tables.
3. Use `SCHEMA_GAP_REGISTER.md` as the current detailed list of verified schema and behavior mismatches. The feature-schema drafts are not safe to apply.
4. Validate the existing `0001_core.sql` as a no-op baseline on disposable D1 before adopting Wrangler migration history; never assume the migration table can be seeded without testing.
5. Implement Cloudflare Auth with verified password-hash compatibility, secure sessions, verified email, rate limits, recovery, and admin MFA before exposing registration.
6. Implement private R2 uploads and authorized media delivery, then all API behavior used by the current React app.
7. Build the frontend API/auth adapter and remove Supabase imports only after endpoint coverage exists.
8. Run migration tests, build, security checks, and end-to-end user/admin flows in staging.
9. Only after explicit approval, back up and migrate production data, then cut over with rollback retained.

**No production migration or deployment is authorized by this document.**


## Updated table-name coverage (2026-12-06)

The automated inventory now confirms that all 54 tables in the two Supabase source schema migrations have a Cloudflare D1 table equivalent, with the explicit `stations` → `radio_stations` mapping. The candidate Cloudflare migration chain currently contains six ordered migrations and 63 distinct D1 tables after removing the unused duplicate `admin_feature_flags` table.

This is only table-name coverage. The verified column and behavior differences remain in `SCHEMA_GAP_REGISTER.md`; this result does not authorize production migrations or cutover.
