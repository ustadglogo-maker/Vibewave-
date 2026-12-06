# VibeWave Cloudflare migration audit

Date: 2026-12-06
Branch: `cloudflare-migration`

## Safety status

- The live Render application and Supabase project have not been changed.
- The Cloudflare Worker has not been redeployed as part of this audit.
- No user, video, or other production records have been copied or deleted.
- The Cloudflare D1 database is a new target, not a complete copy of Supabase.

## Verified frontend dependencies

A scan of `src/App.jsx` found 23 distinct RPC calls:

- `vw_add_video_comment`
- `vw_admin_dashboard`
- `vw_admin_get_platform_settings`
- `vw_admin_list_feature_flags`
- `vw_admin_list_reports`
- `vw_admin_list_stations`
- `vw_admin_list_users`
- `vw_admin_moderate_comment`
- `vw_admin_moderate_video`
- `vw_admin_pending_comments`
- `vw_admin_pending_videos`
- `vw_admin_resolve_report`
- `vw_admin_save_platform_setting`
- `vw_admin_save_station`
- `vw_admin_set_feature_flag`
- `vw_admin_user_action`
- `vw_list_video_comments`
- `vw_my_account_status`
- `vw_public_feed`
- `vw_public_platform_settings`
- `vw_submit_report`
- `vw_toggle_follow`
- `vw_toggle_video_like`

The same file directly accesses these Supabase resources:

- Tables: `follows`, `likes`, `radio_stations`, `saved_videos`, `users`, `videos`
- Storage bucket: `vibewave-videos`
- Auth: session restore, user lookup, auth-state subscription, sign-out, MFA factor listing and unenrollment.
- Uploads use Supabase Storage's HTTP upload endpoint and signed URLs.

`src/lib/auth.js` additionally relies on Supabase email/password signup and login, signup confirmation/resend, password reset/update, phone OTP via an Edge Function, TOTP enrollment/challenge/verification, and server-managed admin metadata.

## Current Cloudflare target

Verified D1 application tables:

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

Cloudflare's internal `_cf_KV` table is not an application table.

Verified Worker routes currently implemented:

- `GET /health`
- `GET /api/public/settings`
- `GET /api/radio/stations`
- `GET /api/feed`
- `GET /media/:key`

Other `/api/*` routes currently return HTTP 501.

## Blocking schema/API mismatches

1. Supabase baseline migrations create 40 core application tables plus 14 platform-control tables. The D1 target currently has 12 application tables, so most wallet, chat, live, monetization, ads, data sales, moderation, and admin features do not yet have D1 schema parity.
2. The frontend expects a `saved_videos` table, but it is absent from D1.
3. The frontend reads `videos.media_url`; the D1 model stores `media_key` and `thumbnail_key`.
4. The frontend queries `radio_stations`, which exists in D1, but the original Supabase schema names the source table `stations`. The migration needs an explicit mapping.
5. The frontend auth client is still Supabase-based. The Cloudflare Worker has no registration, login, email verification, password reset, phone OTP, session, or MFA routes yet.
6. The current Worker feed implementation is not yet a drop-in replacement for `vw_public_feed`: the UI expects fields such as `creator_name`, `liked_by_me`, and `media_url` and a following-feed mode.

## Safe completion order

1. Finish schema mapping and create repeatable D1 migrations; do not copy production rows until mappings and constraints are validated.
2. Implement and test Cloudflare auth/session/email verification. Registration must remain unavailable until a verified sending domain and mail provider are configured; do not bypass email verification.
3. Implement user, profile, feed, likes, comments, follows, saved posts, and private media APIs with authorization and moderation checks.
4. Implement admin APIs, MFA, audit logging, wallet/finance, chat/live, radio, settings, and remaining feature modules.
5. Add a frontend API/auth adapter and replace every Supabase call without removing existing screens or controls.
6. Run build, endpoint, security, migration-count, and user-flow tests against a staging environment.
7. Only after explicit approval, perform final data sync and cutover. Keep Render/Supabase available for rollback until verification passes.

## Work added after the initial audit

- Added `cloudflare/migrations/0002_feature_schema.sql` with additive D1 tables for saved videos, live/replays, wallet/withdrawals/subscriptions, ads/reports, chat/calls, data services, creator tools, safety queues, marketplace and supporting indexes.
- Added `cloudflare/migrations/0003_feed_moderation_metadata.sql` for comment moderation state, audience metadata, phone verification and profile presence settings.
- Configured Wrangler to discover migrations in `cloudflare/migrations`.
- Updated the branch copy of `cloudflare/worker.js` so the public feed returns the creator/media/count fields expected by the existing feed UI. Following feed is explicitly unavailable until authenticated sessions are implemented.

These migrations are **committed but not applied**. The Worker update is **committed to the migration branch but not deployed**. No production D1 data or live application was changed.

## Current milestone

The next required gate is to validate the SQL migrations against a disposable local D1/SQLite database, then apply them to the Cloudflare target only after backup and schema verification. Authentication and the frontend still use Supabase; this migration remains incomplete.


## Schema parity correction (2026-12-06)

A deeper comparison against the original Supabase migration files confirmed that the committed `0002` and `0003` SQL files are preliminary scaffolds, not safe production migrations. They do not yet reproduce every original field, constraint, type, trigger, or authorization rule. The D1 schema introspection attempt in this session returned `SQLITE_AUTH`, so the existing live D1 columns could not be verified. The migration README now explicitly prohibits production application. A detailed source-of-truth inventory and blocker list is in `cloudflare/SCHEMA_PARITY.md`.

No migrations were applied and no production deployment was performed. The correct next gate is to restore D1 read/introspection access, baseline the existing schema, and replace the draft migrations with a faithful, tested migration chain.

## Follow-up live D1 inspection (2026-12-06)

Read-only Cloudflare D1 API access is now working for the selected account. A live `sqlite_master` inventory and `PRAGMA table_info` inspection confirmed 12 application tables: `admin_action_audit`, `auth_attempts`, `auth_sessions`, `comments`, `email_verification_tokens`, `follows`, `likes`, `password_reset_tokens`, `platform_settings`, `radio_stations`, `users`, and `videos`.

Key compatibility findings:
- The existing D1 database does not contain the 40 source feature tables and 14 control-center tables in full.
- The D1 schema uses `radio_stations` rather than source `stations`.
- D1 comments lack `moderation_status`, but the current branch Worker feed query references it. That branch version is therefore not safe to deploy as-is.
- D1 users lack source `presence_visibility`; D1 videos lack source audience-targeting fields.
- D1 admin audit lacks source `actor_type` and `ip_address`.
- No D1 migration-history table was found in the inspected database. Migration baseline/reconciliation is required before enabling Wrangler migrations.

This resolves the earlier `SQLITE_AUTH` inspection blocker. It does not make the draft migrations safe. No production data or schema was changed, and no Worker deployment was performed.
A read-only execution of the current branch feed SQL against live D1 reproduced the incompatibility exactly: `no such column: c.moderation_status` (`SQLITE_ERROR`). This is a confirmed query failure, not only a static inference. The Worker must not be deployed until the query and comment moderation schema are reconciled.

## Feed query compatibility fix (2026-12-06)

- Updated the branch Worker query to count comments using columns that actually exist in live D1; it no longer filters on the absent `comments.moderation_status` column.
- Re-ran the corrected feed SELECT directly against the live D1 database. Cloudflare returned `success: true`, no SQL errors, and zero rows read/written (the query is compatible; the current dataset returned no feed rows).
- This is a query-level compatibility check only. It does not validate the Worker HTTP route end-to-end, prove media delivery, or implement comment moderation. Until a moderation-state migration and API are implemented, the feed count includes all stored comments.
- Updated the migration README to reflect that D1 read access is restored and that a migration-history baseline remains unresolved.

No production write, schema migration, Worker deployment, or frontend cutover was performed.

## Automated Worker test coverage added (2026-12-06)

- Added `cloudflare/worker.test.js` using Node's built-in test runner. It covers the D1 health binding, public-feed SQL compatibility with the live comment columns, feed media URL mapping, the intentionally unavailable following feed, and explicit 501 responses for unimplemented API routes.
- Added `npm run test:worker` and included it in the existing GitHub Actions build workflow.
- CI now also listens to pushes on `cloudflare-migration`, in addition to main and pull requests to main.
- The test suite has been committed, but no GitHub Actions run is visible yet for the latest branch commit. Do not treat these tests as passed until the run completes successfully.


## Staging deployment verification (2026-12-06, latest)

- Commit `b0d6eb58ae8dbfaaeee01802ee3d546e50e8eb4a` fixes the multiline SQL string used by the public-media authorization query.
- GitHub Actions run [47709329530](https://github.com/ustadglogo-maker/Vibewave-/actions/runs/47709329530) completed successfully. The frontend build, Cloudflare-enabled staging build, Worker tests, schema coverage, migration tests, staging smoke tests, staging Worker deployment, and Pages preview deployment all passed.
- The latest Pages preview is https://3e8e9092.vibewave-staging.pages.dev. Its deployment metadata identifies the same commit.
- The staging Worker is https://vibewave-api-staging.chatza.workers.dev.
- This confirms deployment of the current limited staging implementation only. It does not mean the Cloudflare migration is complete or that the full application is running independently of Supabase.
- Production Render/Supabase remains unchanged. No production data copy, production D1 migration, production Worker deployment, PR merge, or production cutover occurred.

## Remaining migration blockers after this staging release

1. Reconcile and complete the D1 schema from the original Supabase migrations; the current feature-schema SQL is still a draft and must not be treated as parity.
2. Implement secure identity/session verification before any authenticated write route. Do not enable public registration until outbound email is verified; defer sender-domain configuration as requested.
3. Implement and test all user-facing routes: account/session, profile editing, likes, follows, saved videos, comment creation, reports, uploads/media completion, chat, and account status.
4. Implement admin routes with server-side role checks, fresh MFA assurance, atomic moderation, and audit logging.
5. Implement the remaining platform modules (wallet/finance, live/replays, monetization, referrals, data services, marketplace, ads, and radio administration) against source-of-truth schema mappings.
6. Replace all remaining Supabase frontend calls only after route parity and user-flow tests pass.
7. Run a full staging acceptance suite, reconcile and migrate data with verified counts, then request explicit approval before any production cutover.
