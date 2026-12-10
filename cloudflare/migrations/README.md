# Cloudflare D1 migrations

The Cloudflare migration chain is the only application database migration source in this repository.

## Ordered migrations

The chain contains 14 ordered migrations, from 0001_core.sql through 0014_radio_station_metadata.sql. They establish the core profile/content schema, feature tables, moderation metadata, append-only admin audit controls, auth security primitives, notifications, creator metadata, R2 media assets, Firebase identity mapping, multipart uploads, radio genres, and radio station logo/listener metadata.

## Validation

- Run npm run test:schema-coverage to verify all 67 expected application table declarations.
- Run npm run test:migrations to apply the chain to a disposable local D1 database and validate migration history, foreign keys, audit immutability and required security columns.
- Run Worker and Firebase auth tests before deploying the staging Worker.

The staging database has the full 14-migration chain applied. Do not replay migrations manually. Use Wrangler migrations for subsequent schema changes.

Production D1 is protected. Back up and verify restore, review the migration plan and obtain explicit approval before applying schema changes to production.
