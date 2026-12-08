# VibeWave Cloudflare staging environment

**Purpose:** isolated development and acceptance testing. This is not the production application.

## Resources

- Worker: vibewave-api-staging
- Worker URL: https://vibewave-api-staging.chatza.workers.dev
- D1: vibewave-staging
- D1 ID: 3f121ebc-7c8d-48c9-81e0-986d15d2e16a
- R2: vibewave-staging-media
- Firebase project: vibewave-b97c1
- Workers AI binding: AI

## Frontend staging target

- Cloudflare Pages project: vibewave-staging
- Pages URL: https://vibewave-staging.pages.dev
- The Pages frontend remains gated until Firebase auth and full Cloudflare API end-to-end checks pass.
- GitHub Actions deploys the staging Worker and runs build, Worker, schema and migration tests. The Pages upload is intentionally skipped while the release gate is closed.

## Database and storage

The 12 ordered D1 migrations are applied to staging. Use Wrangler migrations for future schema changes. Do not manually replay SQL against the deployed staging database.

The R2 bucket is used for private media assets, multipart upload state and approved public reads. Owner-only media routes require a Firebase ID token.

## Current API coverage

Firebase identity provisioning, D1 profile management, feed, social actions, comments, reports, media upload and delivery, notifications, radio and MFA-protected admin APIs are implemented in the staging Worker. The staging test suite must pass after the latest changes before the frontend preview is released.

## Safety boundary

- Production D1, production R2, the production Worker, DNS and the live frontend remain untouched.
- Never use staging data as proof of production readiness.
- Payment, chat, data-sales, marketplace, worker payroll and several advanced creator workflows remain unavailable until implemented and tested.
