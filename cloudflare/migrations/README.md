# D1 migrations

This directory contains additive Cloudflare D1 migrations for VibeWave.

## Current migration

- `0002_feature_schema.sql`: adds the first broad feature-parity set (saved videos, live/replays, wallet ledger, withdrawals, subscriptions, reports, chat, calls, data marketplace, creator tools, safety/admin queues and supporting indexes).
- `0003_feed_moderation_metadata.sql`: adds approved/pending comment moderation metadata, audience fields, and profile presence/phone-verification flags required by existing frontend flows.

## Apply policy

Do not apply these migrations to the production D1 database until all of the following have been done:

1. Run the SQL against a disposable local SQLite/D1 test database and verify every statement succeeds.
2. Verify the migration can be applied twice safely (all table/index creation is idempotent).
3. Confirm foreign-key integrity and inspect the resulting schema.
4. Back up the current production D1 database.
5. Apply through Wrangler's migration runner using the configured `migrations_dir = "cloudflare/migrations"`.
6. Verify the production schema after application.

Example command, to be run only after the checks and backup:

```sh
npx wrangler d1 migrations apply vibewave-production --remote
```

This repository change does not execute the migration. It does not copy or alter Supabase production records.

## Design conventions

- UUID identifiers are stored as TEXT.
- Times are ISO-8601 UTC strings.
- Monetary values use integer minor units (for NGN, kobo) rather than floating-point values.
- JSON-shaped values are stored as TEXT and must be validated by the API.
- User-facing access must go through authenticated Worker routes; D1 is never accessed directly by the browser.
- Payment, moderation, admin, and account-state changes require server-side authorization and audit records.
