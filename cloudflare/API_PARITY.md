# VibeWave API parity contract

Status: implementation inventory; routes below are target contracts, not claims that they are already implemented.

This document maps the existing React/Supabase behavior to the Cloudflare Worker API. The frontend must not switch to these routes until the corresponding endpoint, authorization, validation, and integration tests exist.

## Authentication and account lifecycle

| Target route | Method | Existing behavior to preserve | Gate |
|---|---|---|---|
| /api/auth/register | POST | Email/password signup and profile metadata | Keep disabled until a verified sender domain and mail provider are configured |
| /api/auth/login | POST | Email/password login; generic failure response; rate limits | Secure password verification and session issuance |
| /api/auth/logout | POST | Revoke current session | Session implementation |
| /api/auth/session | GET | Restore current user and account state | Valid, unexpired session only |
| /api/auth/verify-email | POST | Consume one-time email verification token | Mail delivery and hashed, single-use token |
| /api/auth/resend-verification | POST | Resend verification without account enumeration | Mail delivery and rate limits |
| /api/auth/password-reset | POST | Request reset email without account enumeration | Mail delivery and hashed, single-use token |
| /api/auth/password-reset/complete | POST | Set new password and revoke prior sessions | Secure password hashing and token validation |
| /api/auth/phone/send | POST | Phone OTP send flow | Provider integration, rate limits, abuse controls |
| /api/auth/phone/verify | POST | Verify phone ownership | Provider integration and OTP challenge binding |
| /api/auth/mfa/enroll | POST | Enroll TOTP factor | Authenticated user; secure secret handling |
| /api/auth/mfa/challenge | POST | Start MFA challenge | Authenticated user |
| /api/auth/mfa/verify | POST | Verify TOTP and establish AAL2-equivalent assurance | Required for privileged admin actions |

Security invariants: password hashes must use a reviewed password-hashing construction; session identifiers must be random and stored hashed; cookies must be Secure, HttpOnly and SameSite; sessions must expire, rotate and be revocable; one-time tokens must be hashed, short-lived and consumed atomically; privileged role assignment must be server-controlled. Do not implement these with plaintext passwords or fast general-purpose hashes.

## Public and signed-in creator features

| Existing RPC/resource | Target route | Access |
|---|---|---|
| vw_public_feed | GET /api/feed | Public approved feed only |
| vw_my_account_status | GET /api/account/status | Signed-in user |
| vw_toggle_video_like; direct likes table | POST /api/videos/:videoId/like | Signed-in user; idempotent toggle semantics |
| vw_toggle_follow; direct follows table | POST /api/users/:userId/follow | Signed-in user; prevent self-follow |
| vw_add_video_comment | POST /api/videos/:videoId/comments | Signed-in user; moderation-aware |
| vw_list_video_comments | GET /api/videos/:videoId/comments | Publicly visible comments only |
| direct saved_videos table | GET/POST/DELETE /api/saved-videos | Signed-in owner |
| direct users table | GET/PATCH /api/users/me | Signed-in owner; strict writable-field allowlist |
| direct videos table | GET /api/users/:userId/videos | Public approved content; owner may view own pending items |
| Supabase Storage upload | POST /api/media/upload-url and POST /api/media/complete | Signed-in owner; private R2 object; size/type checks; moderation state |
| Supabase Storage signed/public read | GET /media/:key | Only approved public media from active creators or separately authorized owner/admin |

Feed response contract must preserve the UI's expected creator identity, caption, media and thumbnail URLs, counts, creation time, pagination cursor, and signed-in like/follow state. A public feed must never reveal pending, rejected, shadow-hidden, or inactive-account content. Following feed requires a valid session and must be filtered to followed creators.

## Comments, reports and moderation

| Existing RPC | Target route | Access |
|---|---|---|
| vw_submit_report | POST /api/reports | Signed-in user |
| vw_admin_list_reports | GET /api/admin/reports | Admin + fresh MFA assurance |
| vw_admin_resolve_report | PATCH /api/admin/reports/:reportId | Admin + fresh MFA assurance |
| vw_admin_pending_comments | GET /api/admin/comments/pending | Admin + fresh MFA assurance |
| vw_admin_moderate_comment | PATCH /api/admin/comments/:commentId | Admin + fresh MFA assurance |
| vw_admin_pending_videos | GET /api/admin/videos/pending | Admin + fresh MFA assurance |
| vw_admin_moderate_video | PATCH /api/admin/videos/:videoId | Admin + fresh MFA assurance |

Moderation decisions must be auditable and atomic with status changes. Client-supplied role, moderation status, account status, wallet balance, or audit actor must never be trusted.

## Admin and platform controls

| Existing RPC/resource | Target route | Access |
|---|---|---|
| vw_admin_dashboard | GET /api/admin/dashboard | Admin + fresh MFA assurance |
| vw_admin_list_users | GET /api/admin/users | Admin + fresh MFA assurance; paginated |
| vw_admin_user_action | POST /api/admin/users/:userId/actions | Admin + fresh MFA assurance; audited |
| vw_admin_get_platform_settings | GET /api/admin/settings | Admin + fresh MFA assurance |
| vw_admin_save_platform_setting | PUT /api/admin/settings/:key | Admin + fresh MFA assurance; version check |
| vw_public_platform_settings | GET /api/public/settings | Public allowlisted settings only |
| vw_admin_list_feature_flags | GET /api/admin/feature-flags | Admin + fresh MFA assurance |
| vw_admin_set_feature_flag | PUT /api/admin/feature-flags/:key | Admin + fresh MFA assurance; audited |
| vw_admin_list_stations | GET /api/admin/radio/stations | Admin + fresh MFA assurance |
| vw_admin_save_station | POST/PUT /api/admin/radio/stations | Admin + fresh MFA assurance; URL validation |
| direct radio_stations read | GET /api/radio/stations | Public active stations only |

Admin APIs must enforce server-side role and MFA assurance on every request, not merely hide controls in the frontend. Every privileged write must append an audit event.

## Direct frontend dependencies to remove only after parity

- Supabase Auth: session restore, auth-state subscription, sign-out, user lookup, MFA factor listing and unenrollment.
- Tables: follows, likes, radio_stations, saved_videos, users, videos.
- Storage bucket: vibewave-videos, including private upload and signed/public delivery behavior.
- RPCs: all 23 entries mapped above.

## Acceptance test gates

1. Anonymous requests cannot read private profiles, pending content, private media, chat messages, wallet data, or admin data.
2. A user cannot modify another user's profile, content, likes, follows, saved items, messages, or account.
3. Feed, comments, likes, follows and saved items behave consistently for anonymous and signed-in sessions.
4. Deleted/soft-removed, suspended or banned accounts obey the original account-status rules.
5. Every admin route rejects non-admin sessions and sessions without fresh MFA assurance.
6. Admin changes create immutable audit records with the authenticated actor.
7. Upload completion verifies object ownership, allowed MIME/size, and pending moderation state; unapproved media is never publicly readable.
8. Email verification and password recovery use expiring, single-use tokens and do not reveal whether an email address is registered.
9. Registration remains unavailable until outbound email is configured and verified.
10. The complete existing frontend builds and its current screens remain intact after API adapter cutover.

## Current implementation status

Implemented and deployed to the isolated staging Worker: D1/R2 health check, public platform settings, public active radio stations, basic public For You feed, approved-only video comments, privacy-safe public creator profiles, profile video lists, and approved-media read gate. Authenticated write routes and all admin routes remain intentionally unavailable (501). The Following feed is intentionally unavailable until sessions are implemented. Live staging smoke tests cover the available routes.

The draft D1 feature schema is not yet a faithful translation of all Supabase migrations. Do not apply it to production. Complete source-to-target schema mapping and test the migration chain against a disposable database before any production schema change.

Production Render/Supabase remains the active application. The staging Worker is deployed; no production Worker redeployment, production data migration, or frontend cutover has occurred.


## Incremental implementation — public video comments

- Added `GET /api/videos/:videoId/comments` to the Cloudflare Worker.
- The route first verifies that the video is approved and not shadow-hidden.
- It returns only comments with `moderation_status = 'approved'` from active accounts, with bounded pagination.
- Feed comment counts now count approved comments only.
- Added the `cloudflareApi.getVideoComments({ videoId, limit, cursor })` frontend adapter.
- Added Worker tests for approved-only visibility, invalid IDs, and unavailable videos.

This route depends on the staged D1 moderation metadata migration (`0003_feed_moderation_metadata.sql`). It is deployed only to the isolated staging Worker and must not be enabled against the current live production D1 schema until the production migration is separately approved and applied.


## Incremental implementation — public creator profiles

- Added `GET /api/profiles/:username` with a strict public-field allowlist. Email, phone, date of birth, password hashes and other private account fields are never selected.
- Profile counts are calculated server-side for followers, following and approved public videos.
- Added `GET /api/profiles/:username/videos` with bounded pagination and approved/non-hidden filtering.
- Added matching frontend adapters and Worker tests for privacy-field exclusion and content visibility.
- These routes are deployed to the isolated staging Worker, not production. They require the staged feature schema.


## Frontend read-path integration

The React app now has an opt-in `VITE_CLOUDFLARE_PUBLIC_READS=true` switch. When enabled:

- The For You feed reads from the Cloudflare Worker using stable compound cursor pagination. For signed-in users, liked/followed state is temporarily hydrated from Supabase until Cloudflare auth and write endpoints are ready.
- Approved video comments read from the Cloudflare endpoint.
- Public platform settings read from Cloudflare.
- Active radio stations read from Cloudflare.

The Following feed and all authenticated writes still use Supabase until Cloudflare session/auth and write endpoints are implemented. The default flag is false, so the existing Render production frontend behavior is unchanged. CI builds both the normal frontend and a Cloudflare-enabled staging variant.
