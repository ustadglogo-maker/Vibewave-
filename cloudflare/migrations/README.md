# D1 migrations — validation status

**Do not apply these migrations to the production database yet.**

The current SQL files are an early additive scaffold, not yet a faithful port of the complete Supabase schema. The authoritative field/constraint/behavior mapping is in [SCHEMA_PARITY.md](../SCHEMA_PARITY.md).

## Files

- `0002_feature_schema.sql`: preliminary feature-table scaffold. Several columns and names are not yet aligned with the original PostgreSQL definitions. It must be reconciled before use.
- `0003_feed_moderation_metadata.sql`: preliminary metadata migration. It must first be checked against the actual D1 columns to avoid duplicate-column failures.

## Why these are not ready

- The existing D1 database was created before Wrangler migrations were introduced; no migration-history table was found, so a verified baseline is still required.
- Read-only D1 introspection is now working. The actual columns are recorded in [SCHEMA_PARITY.md](../SCHEMA_PARITY.md); they confirm that these draft migrations still need reconciliation.
- The source PostgreSQL migrations include later schema changes, constraints, triggers, RLS policies and security-definer RPC behavior that cannot be replaced by table-only scaffolding.

## Required validation before production

1. Complete the read-only inventory of columns, indexes, and foreign keys for every existing table.
2. Design and review a migration baseline/reconciliation plan for the existing database; do not blindly mark unverified migrations as applied.
3. Generate reviewed D1 migrations matching source fields, types, defaults, unique constraints, relationships and server-side authorization behavior.
4. Run the complete migration chain against a disposable D1/SQLite database and verify clean apply, foreign keys, and expected indexes.
5. Back up production D1 and verify a restore before applying any migration.
6. Apply with Wrangler only after the above checks and explicit production approval.

No command in this repository should be treated as permission to apply these migrations to production.
