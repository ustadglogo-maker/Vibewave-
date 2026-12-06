# VibeWave schema gap register — source PostgreSQL vs Cloudflare D1

**Status: verified comparison in progress. Production migrations remain blocked.**
**Inspection date:** 2026-12-06

This register compares the original Supabase migration definitions, the first Cloudflare D1 migration, the current feature-schema draft, and the live D1 baseline. It is a review document, not executable SQL.

## Verified starting point

- The live D1 application schema matches the tables and columns in `worker/migrations/0001_core.sql` as recorded in `D1_BASELINE.md`.
- The original PostgreSQL source begins with 40 core tables in `supabase/migrations/202612060001_initial_schema.sql`, then adds 14 control-center tables and later security/behavior migrations.
- The live D1 database has 12 application tables. It is therefore a partial backend, not a migrated copy of the full source application.
- `cloudflare/migrations/0002_feature_schema.sql` is a design scaffold, not a safe production migration. `0003_feed_moderation_metadata.sql` also requires reconciliation.
- No production database writes or schema changes were made during this comparison.

## High-priority structural differences

| Area | Supabase source semantics | Current D1 / draft state | Required decision |
|---|---|---|---|
| User identity | `users.id` references Supabase Auth UUID; email is a profile field | D1 has text ID, unique email, password_hash, role and account status | Define stable UUID-compatible IDs and preserve account identity during export/import; do not infer password hash compatibility |
| User profile | Later source adds `presence_visibility`, `phone_verified` and restricted profile-update rules | Live D1 has no `presence_visibility` or `phone_verified` | Add only after source migration constraints and API authorization are translated |
| Videos | Source uses `media_url`, JSON `audience`; later adds view_limit, audience targeting and shadow_hidden | D1 uses `media_key`, `media_type`, `thumbnail_key`, moderation_reason, shadow_hidden, view_count; targeting columns absent | Keep object keys private in R2; implement a deliberate JSON-to-columns mapping and preserve audience semantics |
| Comments | Source later adds pending/approved/rejected moderation and MFA admin decisions | Live D1 comments has body and timestamps only; no moderation status | Add moderation state and admin audit behavior before enabling public comment writes |
| Stations | Source table is `stations`; later admin-managed | D1 uses `radio_stations` | Keep an explicit adapter or perform a reviewed rename; do not silently mix names |
| Admin audit | Source includes actor_type and IP address; append-only trigger | Live production D1 lacks actor_type and IP address. Staged candidate migration 0004 adds both and append-only triggers | Staging implementation exists; verify trigger behavior and reconcile IP retention policy before production |
| Platform settings | Source stores JSONB values plus updated_by and version | Live production D1 stores text JSON plus version, no updated_by. Staged candidate migration 0004 adds updated_by to platform_settings and platform_feature_flags | Validate JSON at API boundary and preserve actor/version history before production |
| Feature flags | Source includes country codes, schedule and updated_by | Live production D1 has neither table. Staging migration 0006 removes the unused duplicate `admin_feature_flags`; `platform_feature_flags` is canonical | Preserve the source country/schedule/updater contract; no duplicate flag table remains in the staged chain |
| Chat | Source has chats and chat_messages, with media_url | Draft adds chat_members and deleted_at, changes media to media_key | Treat membership/deletion as intentional feature additions; design access control and message retention before rollout |
| Coins | Source `coins` has its own UUID id and user_id balance row | Draft uses user_id as the primary key and adds a different coin_transactions shape | Decide one-to-one account balance semantics; preserve existing IDs if data exists |
| Marketplace | Source marketplace_products and marketplace_orders have seller/buyer, amount, platform_fee and payment reference | Draft order schema uses quantity and total_minor; source product/order field shape differs | Define order totals, currency, fees, payment idempotency and refund states before data conversion |
| Financial amounts | Source uses NUMERIC(14,2) with explicit currency | Draft uses integer minor units (e.g. amount_minor) | This is a sound storage option only with an explicit currency exponent/rounding policy and a reversible conversion plan |

## Additional draft-only or renamed fields

The feature-schema draft adds structures not directly present in the initial source migration, including `saved_videos`, `chat_members`, and some extra lifecycle/reviewer fields. These may be valid product improvements, but must be labelled as Cloudflare-side extensions rather than represented as exact source parity.

The draft also renames media references from URL fields to R2 object keys. This is desirable for private storage, but requires a media migration manifest that maps every existing URL/object to a stable R2 key and verifies object existence before cutover.

## Behavior that table creation alone cannot port

The source migration chain also establishes:

- Supabase Auth user creation/profile synchronization.
- Phone OTP challenge storage and verified-phone uniqueness.
- Restricted self-profile updates.
- Admin MFA at assurance level AAL2.
- Public feed filtering to approved/non-hidden content from active accounts.
- Private media upload and approved-only public media access.
- Comment moderation and admin decisions.
- Following-feed authorization.
- Admin radio station management.
- Feature flag enforcement in core services.
- User reports and the admin safety queue.
- Versioned platform settings.
- Active-account enforcement.
- Append-only admin audit records and privileged server-side operations.

Each behavior needs a Cloudflare Worker endpoint/service and automated authorization tests. Adding a similarly named D1 table is not sufficient.

## Auth-specific stop conditions

The live D1 schema contains `password_hash`, `auth_sessions`, `email_verification_tokens`, `password_reset_tokens`, and `auth_attempts`. This is schema evidence only. It does not reveal the password-hash algorithm/parameters or prove that tokens are generated, stored, consumed, expired and revoked safely.

Before enabling login:
1. Identify the algorithm and parameters used for every existing password hash, without exposing hash values in logs or chat.
2. Confirm constant-time verification and a supported upgrade path for legacy hashes.
3. Ensure session tokens are random, hashed at rest, Secure/HttpOnly/SameSite, rotated and revocable.
4. Enforce rate limits and generic login/reset responses.
5. Keep registration disabled until a verified sender domain/provider can deliver email verification and reset messages.
6. Keep privileged admin operations behind MFA and server-verified role claims.

## Recommended reconciliation sequence

1. Treat `worker/migrations/0001_core.sql` as the candidate D1 baseline because it matches the observed live schema; validate this on a disposable D1 database before recording it in Wrangler migration history.
2. Produce a source-to-target mapping for every source table, field, constraint, index, trigger, RLS policy and RPC.
3. Split additive schema migrations from data transformations; every conversion must have row-count and integrity checks.
4. Replace the current feature-schema scaffold with reviewed migrations only after the mapping is approved and tests pass.
5. Implement API behavior and security tests before moving frontend calls.
6. Validate staging with representative accounts, media, moderation, admin MFA, chat, wallet and financial edge cases.
7. Back up and verify restore before any production migration. Keep Render/Supabase available for rollback.
8. Require explicit user approval before production data/schema changes or traffic cutover.

**No production deployment, migration, billing upgrade, or data modification is authorized by this register.**
