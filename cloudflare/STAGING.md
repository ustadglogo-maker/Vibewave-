# VibeWave Cloudflare staging environment

**Purpose:** isolated verification only. This environment is not the production application.

## Resources

- Worker: `vibewave-api-staging`
- Worker URL: https://vibewave-api-staging.chatza.workers.dev
- D1: `vibewave-staging`
- D1 ID: `3f121ebc-7c8d-48c9-81e0-986d15d2e16a`
- R2: `vibewave-staging-media`
- Region: EU / WEUR
- Worker environment variable: `APP_ENV=staging`
- Workers AI binding: `AI` (Cloudflare Workers AI)
- Text safety model: `@cf/meta/llama-guard-3-8b` (Llama Guard 3)
- Staging Worker deployment with the AI binding: `eb3082556a5c4c94871bb2625457c022` (2026-12-08)
- The staging Worker keeps its existing D1, R2, Firebase project ID, Supabase publishable configuration, and LiveKit secrets; the AI binding was added without replacing those bindings.

## Frontend staging target

- Cloudflare Pages project: `vibewave-staging`
- Pages URL: https://vibewave-staging.pages.dev
- Direct-upload deployment is working through the GitHub Actions workflow; Git-based Pages integration remains unnecessary for this staging path.
- The workflow builds the Cloudflare-enabled frontend, runs unit/schema/migration/live API checks, deploys the staging Worker, then uploads a Pages preview from `cloudflare-migration`.
- A successful deployment run on 2026-12-06 is recorded at https://github.com/ustadglogo-maker/Vibewave-/actions/runs/47707915793. Its Pages deployment preview was `https://ff6f0835.vibewave-staging.pages.dev`; later commits trigger a fresh preview deployment.
- The workflow uses the GitHub Actions secret `CLOUDFLARE_API_TOKEN`. Keep it scoped to this Cloudflare account and Pages/Workers deployment permissions. Never paste it into chat or commit it.

## Database setup

The candidate migrations were applied to the empty staging database:

1. `0001_core.sql`
2. `0002_feature_schema.sql`
3. `0003_feed_moderation_metadata.sql`
4. `0004_control_plane_audit_alignment.sql`
5. `0005_auth_security_primitives.sql`
6. `0006_remove_duplicate_admin_feature_flags.sql`

The Wrangler `d1_migrations` history table was initialized with the applied migration names after the SQL was applied through the Cloudflare D1 API. Do not re-run these SQL files manually against this staging database. Use Wrangler migrations for future changes.

The migration chain is also tested in CI on a disposable local D1 database using Wrangler's migration runner, including migration-history, foreign-key, audit-column, and append-only trigger checks.

## AI moderation boundary

- New text safety moderation calls Cloudflare Workers AI through the `AI` binding and Llama Guard 3.
- A successful binding check means the Worker can access the configured AI service; individual model calls may still fail and are recorded as unavailable.
- Image/video inspection, AI-authorship detection, and live-web fact-checking are not enabled. Do not label those features as active.

## Staging API routes currently deployed

- `GET /health` (checks both D1 and R2 bindings)
- `GET /api/public/settings`
- `GET /api/radio/stations`
- `GET /api/feed` (for-you feed only; following feed remains blocked pending auth)
- `GET /api/videos/:videoId/comments` (approved comments only)
- `GET /api/profiles/:username` (public-field allowlist)
- `GET /api/profiles/:username/videos` (approved, non-hidden videos)
- `GET /media/:key` (only approved video media keys)

## Safety boundary

- The existing production D1 database and production R2 bucket were not modified.
- The Render/Supabase frontend remains the live application.
- No public registration, login, password reset, upload, chat, wallet, payment, or admin write routes are enabled in staging. The current frontend registration and sign-in helpers still use Supabase Auth; Firebase project configuration and Worker token verification exist, but Firebase is not yet the frontend's primary sign-in provider. The PBKDF2 benchmark route used for CPU testing was removed after the test.
- The staging Worker and Pages project are not a production replacement. Full auth, feature parity, data migration, browser testing, and final cutover remain required.
- No paid Cloudflare plan was enabled and no custom domain was attached.
