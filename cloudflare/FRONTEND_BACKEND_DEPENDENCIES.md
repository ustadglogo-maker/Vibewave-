# VibeWave frontend-to-backend dependency audit

**Branch:** `cloudflare-migration`  
**Inspection:** 2026-12-08  
**Purpose:** prevent partial Cloudflare read routing from being mistaken for a complete backend migration.

This inventory was extracted from the current JavaScript/JSX files under `src/`. It records the Supabase dependencies the frontend still calls and distinguishes them from the small set of Cloudflare public-read adapters currently wired in the UI.

## Current Cloudflare routes wired into the frontend

| Frontend use | Current Cloudflare route | Status |
|---|---|---|
| Public platform settings | `GET /api/public/settings` | Wired when `VITE_CLOUDFLARE_PUBLIC_READS=true` |
| For You feed | `GET /api/feed?feed_mode=for_you` | Wired when the Cloudflare public-read flag is enabled |
| Public video comments | `GET /api/videos/:videoId/comments` | Wired for comment reads |
| Active radio stations | `GET /api/radio/stations` | Wired for station listing / next-station playback |
| Public creator profile | `GET /api/profiles/:username` | Wired for shareable public profile pages when Cloudflare public reads are enabled; Supabase fallback remains during D1 rollout |
| Approved creator posts | `GET /api/profiles/:username/videos` | Wired for public profile post listing when Cloudflare public reads are enabled; Supabase fallback remains during D1 rollout |

## Supabase RPC dependencies still present

These 23 RPC names are still referenced by the frontend source. Only the read operations explicitly listed above have Cloudflare replacements wired into the frontend. All other calls remain Supabase dependencies.

| Supabase RPC | Current migration status |
|---|---|
| `vw_add_video_comment` | Supabase write remains |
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
| `vw_public_feed` | Cloudflare For You read adapter is wired; Following feed remains Supabase |
| `vw_public_platform_settings` | Cloudflare public settings adapter is wired |
| `vw_submit_report` | Supabase write remains |
| `vw_toggle_follow` | Supabase write remains |
| `vw_toggle_video_like` | Supabase write remains |

## Direct Supabase table dependencies

| Table / bucket | Current usage | Migration status |
|---|---|---|
| `follows` | Following state and creator relationship reads/writes | Supabase remains |
| `likes` | Per-user liked state and like toggles | Supabase remains |
| `radio_stations` | Active station listing fallback | Cloudflare station read adapter is wired |
| `saved_videos` | Save / unsave videos | Supabase remains |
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

Cloudflare authentication is not implemented. The Cloudflare read client intentionally sends requests without credentials; it is not an authenticated session bridge.

## Release gates before switching off Supabase

1. Implement and test Cloudflare Auth with password-hash compatibility, verification email delivery, reset, session rotation/revocation, phone OTP and admin MFA.
2. Replace every RPC and direct table dependency above with a Worker endpoint and server-side authorization checks.
3. Move private media upload/download to R2 with ownership checks, size/type validation, moderation and signed/private access rules.
4. Test every user and admin flow with representative accounts, including moderation, Following, likes, follows, saved videos, reports and account-status enforcement.
5. Verify data migration mappings, row counts, financial precision and rollback before any production change.
6. Keep the Render/Supabase production app live until the user explicitly approves a tested cutover.

**This audit is an inventory, not a claim of parity.** No production data, schema, traffic or billing changes are authorized by this document.
