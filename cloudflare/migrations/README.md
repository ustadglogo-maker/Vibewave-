# Cloudflare D1 migrations

The Cloudflare migration chain is the only application database migration source in this repository.

## Ordered migrations

The chain contains 12 migrations, from 0001_core.sql through 0012_r2_multipart_uploads.sql. They establish the core profile/content schema, feature tables, moderation metadata, append-only admin audit controls, auth security primitives, notifications, creator metadata, R2 media assets, Firebase identity mapping and multipart uploads.

## Validation

- Run npm run test:schema-coverage to verify all 67 expected application table declarations.
- Run npm run test:migrations to apply the chain to a disposable local D1 database and validate migration history, foreign keys, audit immutability and required security columns.
- Run Worker and Firebase auth tests before deploying the staging Worker.

The staging database already has the 12 migrations applied. Do not replay them manually. Use Wrangler migrations for subsequent schema changes.

Production D1 is protected. Back up and verify restore, review the migration plan and obtain explicit approval before applying schema changes to production.
