# VibeWave Cloudflare D1 table coverage

The Cloudflare D1 migration chain declares 67 application tables across 12 ordered migration files.

The inventory covers identity/security, users, videos, comments, social relationships, reports, moderation, R2 media assets and multipart uploads, admin controls, settings, radio, wallet/finance, subscriptions, chat/live, creator tools, marketplace, referrals, data services and worker operations.

## Validation

- scripts/check-schema-coverage.mjs parses the D1 migration chain and verifies the complete required table-name set.
- scripts/test-d1-migrations.sh applies the migrations to a disposable local D1 database and checks the migration history, foreign-key integrity, audit triggers and required security columns.

Table-name coverage is not feature parity. Columns, constraints, indexes, authorization rules and complete business workflows require their own tests. Do not deploy production based on this table inventory alone.
