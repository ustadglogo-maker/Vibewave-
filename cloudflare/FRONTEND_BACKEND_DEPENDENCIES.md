# VibeWave frontend-to-backend dependency audit

**Branch:** `cloudflare-migration`  
**Inspection:** 2026-12-08  
**Purpose:** prevent partial Cloudflare read routing from being mistaken for a complete backend migration.

This inventory was extracted from the current JavaScript/JSX files under `src/`. It records the Supabase dependencies the frontend still calls and distinguishes them from Cloudflare read and authenticated-write adapters wired into the UI.

## Current Cloudflare routes wired into the frontend

| Frontend use | Current Cloudflare route | Status |
|---|---|---|
| Public platform settings | `GET /api/public/settings` | Wired when `VITE_CLOUDFLARE_PUBLIC_READS=true` |
| For You feed | `GET /api/feed?feed_mode=for_you` | Wired when the Cloudflare public-read flag is enabled |
| Following feed | `GET /api/feed?feed_mode=following` | Authenticated Worker read; Supabase fallback remains for accounts not yet copied into D1 |
| Public video comments | `GET /api/videos/:videoId/comments` | Wired for comment reads |
| Active radio stations | `GET /api/radio/stations` | Wired for station listing / next-station playback |
| Public creator profile | `GET /api/profiles/:username` | Wired for shareable public profile pages when Cloudflare public reads are enabled; Supabase fallback remains during D1 rollout |
| Approved creator posts | `GET /api/profiles/:username/videos` | Wired for public profile post listing when Cloudflare public reads are enabled; Supabase fallback remains during D1 rollout |
| Authenticated social state | `GET /api/me/social-state` | Wired for Cloudflare staging; uses Supabase fallback when the account has not yet been copied into D1 |
| Video like toggle | `POST /api/videos/:videoId/like` | Authenticated Worker endpoint; frontend uses it when the D1 account row exists, with legacy Supabase fallback during data migration |
| Creator follow toggle | `POST /api/users/:userId/follow` | Authenticated Worker endpoint; prevents self-follow and requires both accounts active in D1; legacy Supabase fallback during data migration |
| Save / unsave video | `POST /api/videos/:videoId/save` | Authenticated Worker endpoint; only approved, non-hidden posts can be saved; legacy Supabase fallback during data migration |
| Create video comment | `POST /api/videos/:videoId/comments` | Authenticated Worker endpoint; published immediately; OpenAI moderation runs asynchronously; flagged or unavailable checks create private administrator alerts; administrators can remove already-published content; AI outage fails closed to manual review |
| Admin moderation queue | `GET /api/admin/moderation/queue` | Requires active D1 admin role and MFA level 2; lists pending items, AI alerts, recent AI decisions, reports, ads and other approvals |
| Admin moderation decision | `POST /api/admin/moderation/:type/:id/decision` | Requires active D1 admin role and MFA level 2; supports approve/reject of pending items and removal of already-published comments/videos; decisions are audit logged |

## Supabase RPC dependencies still present

These 23 RPC names are still referenced by the frontend source. The Cloudflare comment-create route now handles migrated D1 accounts; `vw_add_video_comment` remains as a compatibility fallback for accounts not yet migrated. Admin moderation and the other listed RPC operations remain Supabase dependencies.

| Supabase RPC | Current migration status |
|---|---|
| `vw_add_video_comment` | Supabase compatibility fallback remains for accounts not yet migrated; migrated D1 accounts use `POST /api/videos/:videoId/comments` |
| `vw_admin_dashboard` | Supabase admin read remains |
| `vw_admin_get_platform_settings` | Supabase admin read remains |
| `vw_admin_list_feature_flags` | Supabase admin read remains |
| `vw_admin_list_reports` | Supabase admin read remains |
| `vw_admin_list_stations` | Supabase admin read remains |
| `vw_admin_list_users` | Supabase admin read remains |
| `vw_admin_moderate_comment` | Supabase privileged write remains |
| `vw_admin_moderate_video` | Supabase privileged write remains |
| `vw_admin_pending_comments` | Supabase admin read remains |
| `vw_admin_pending_videos` | Supabase admin read remains |
| `vw_admin_resolve_report` | Supabase privileged write remains |
| `vw_admin_save_platform_setting` | Supabase privileged write remains |
| `vw_admin_save_station` | Supabase privileged write remains |
| `vw_admin_set_feature_flag` | Supabase privileged write remains |
| `vw_admin_user_action` | Supabase privileged write remains |
| `vw_list_video_comments` | Cloudflare read adapter is wired; Supabase remains the fallback |
| `vw_my_account_status` | Supabase account-status check remains |
| `vw_public_feed` | Cloudflare For You and authenticated Following feed adapters are wired; Supabase fallback remains for accounts not yet copied into D1 |
| `vw_public_platform_settings` | Cloudflare public settings adapter is wired |
| `vw_submit_report` | Supabase write remains |
| `vw_toggle_follow` | Cloudflare Worker write is wired with a temporary Supabase fallback for users not yet migrated into D1 |
| `vw_toggle_video_like` | Cloudflare Worker write is wired with a temporary Supabase fallback for users not yet migrated into D1 |

## Direct Supabase table dependencies

| Table / bucket | Current usage | Migration status |
|---|---|---|
| `follows` | Following state and creator relationship reads/writes | Cloudflare toggle + state endpoints are wired; Supabase fallback remains during D1 data migration |
| `likes` | Per-user liked state and like toggles | Cloudflare toggle + state endpoints are wired; Supabase fallback remains during D1 data migration |
| `radio_stations` | Active station listing fallback | Cloudflare station read adapter is wired |
| `saved_videos` | Save / unsave videos | Cloudflare toggle + state endpoints are wired; Supabase fallback remains during D1 data migration |
| `users` | User/profile data and related account reads | Supabase remains |
| `videos` | Video and creator data / feature operations | Supabase remains |
| Storage bucket `vibewave-videos` | Private uploads and signed media URLs | Supabase Storage remains |

## Supabase Auth dependencies still present

The browser still uses Supabase Auth for:
- Email/password registration and sign-in.
- Session retrieval and auth-state subscription.
- Email signup verification and resend.
- Password reset and password update.
- Phone OTP send/verify.
- TOTP MFA enrollment, challenge and verification.
- Admin role / MFA assurance checks and sign-out.

Cloudflare-native authentication is not implemented. Public Cloudflare reads are anonymous; authenticated Worker actions receive the current Supabase access token as a bearer token. Admin actions additionally require an active D1 user with `role='admin'` and MFA level 2. This transitional bridge does not replace Supabase Auth or create Cloudflare-native sessions.

## Release gates before switching off Supabase

1. Implement and test Cloudflare Auth with password-hash compatibility, verification email delivery, reset, session rotation/revocation, phone OTP and admin MFA.
2. Replace every RPC and direct table dependency above with a Worker endpoint and server-side authorization checks.
3. Move private media upload/download to R2 with ownership checks, size/type validation, moderation and signed/private access rules.
4. Test every user and admin flow with representative accounts, including moderation, Following, likes, follows, saved videos, reports and account-status enforcement.
5. Verify data migration mappings, row counts, financial precision and rollback before any production change.
6. Keep the Render/Supabase production app live until the user explicitly approves a tested cutover.

**This audit is an inventory, not a claim of parity.** No production data, schema, traffic or billing changes are authorized by this document.
