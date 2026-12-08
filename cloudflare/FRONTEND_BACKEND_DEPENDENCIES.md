# Frontend and Cloudflare API inventory

The frontend uses Firebase Authentication for identity and the Cloudflare API client in src/lib/cloudflare.js for application data, profile management, media and admin actions.

## Connected screens

| Screen / action | Cloudflare API |
|---|---|
| Feed | GET /api/feed |
| Profile and creator dashboard | GET /api/me/creator-dashboard |
| Public creator page | GET /api/profiles/:username and /videos |
| Like / follow / save | POST /api/videos/:id/like, /api/users/:id/follow, /api/videos/:id/save |
| Social state | GET /api/me/social-state |
| Comments | GET/POST /api/videos/:id/comments |
| Reports | POST /api/reports |
| Radio catalogue | GET /api/radio/stations |
| Media library and uploads | /api/me/media and /api/media/* |
| Admin dashboard and user controls | /api/admin/dashboard and /api/admin/users/* |
| Feature switches and company settings | /api/admin/feature-flags/* and /api/admin/settings/* |
| Reports, radio and moderation | /api/admin/reports/*, /api/admin/radio/stations and /api/admin/moderation/* |

## Not yet implemented end-to-end

- Wallet top-ups, payment provider verification, ledger reconciliation and withdrawals.
- Subscription purchase, renewal, cancellation and store receipt verification.
- Full chat, group membership, voice/video calls and push notifications.
- Data bundle ordering, vendor stock checks and fulfilment.
- Marketplace orders and dispute handling.
- Referral reward accounting.
- Worker invitations, permission enforcement and payroll.
- App release publishing, maintenance mode, telemetry and operational actions.
- Image/video safety analysis and live-web fact-checking.

The presence of D1 tables for a feature does not mean its business workflow is active. UI controls for unfinished flows must remain disabled or clearly marked unavailable rather than simulating a successful transaction.
