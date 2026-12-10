# Cloudflare API and frontend coverage

The frontend uses Firebase Authentication for identity and Cloudflare APIs for application data.

## Implemented user-facing routes

| Feature | Route | Authorization |
|---|---|---|
| Health | GET /health | Public |
| Public settings | GET /api/public/settings | Public allowlist |
| Radio catalogue (station genre and plan tier) | GET /api/radio/stations | Public active stations |
| For You / Following feed | GET /api/feed | Following requires Firebase token |
| Public creator profile | GET /api/profiles/:username | Public allowlist |
| Public creator videos | GET /api/profiles/:username/videos | Approved media only |
| Profile/dashboard | GET /api/me/creator-dashboard | Firebase token, active D1 profile |
| Profile update | PATCH /api/me/profile | Firebase token, own profile |
| Likes | POST /api/videos/:id/like | Firebase token |
| Follows | POST /api/users/:id/follow | Firebase token |
| Saved videos | POST /api/videos/:id/save | Firebase token |
| Social state | GET /api/me/social-state | Firebase token |
| Video comments | GET/POST /api/videos/:id/comments | Read public; write requires Firebase token |
| User reports | POST /api/reports | Firebase token |
| Media upload | POST /api/media/upload | Firebase token, private R2 |
| Media publish | POST /api/media/publish | Firebase token, owner |
| Multipart media | /api/media/multipart/* | Firebase token, owner |
| Private media asset | GET/DELETE /api/media/:assetId | Firebase token, owner or authorized admin |
| Notifications | GET /api/me/notifications | Firebase token |
| Public media | GET /media/:key | Approved media only |

## Implemented administrator routes

All administrator routes require a verified Firebase ID token, fresh TOTP assurance, an active D1 account with the admin role, and server-side authorization. Privileged writes are audit logged.

- GET /api/admin/dashboard
- GET /api/admin/users
- POST /api/admin/users/:id/actions
- GET /api/admin/feature-flags
- PUT /api/admin/feature-flags/:key
- GET /api/admin/settings
- PUT /api/admin/settings/:key
- GET/POST/PUT /api/admin/radio/stations
- GET /api/admin/reports
- PATCH /api/admin/reports/:id
- GET /api/admin/moderation/queue
- POST /api/admin/moderation/:type/:id/decision

## Not yet complete

D1 contains tables for additional modules, but table presence is not feature parity. Wallet funding, payment reconciliation, withdrawals, subscription billing, chat, marketplace fulfilment, data sales, worker payroll, referral rewards, full LiveKit moderation/replay workflows, media-image analysis and live-web fact-checking still require complete server workflows and end-to-end tests. The frontend must not claim these modules are active until those gates pass.

## Release rule

Staging Worker tests and frontend builds are required before the staging Pages preview can be released. Production D1, R2, Worker, DNS and the live frontend remain protected until explicit production approval.
