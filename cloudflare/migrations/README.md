# D1 migrations — validation status

**Do not apply these migrations to the production database yet.**

The current SQL files are an early additive scaffold, not yet a faithful port of the complete Supabase schema. The authoritative field/constraint/behavior mapping is in [SCHEMA_PARITY.md](../SCHEMA_PARITY.md), with specific verified mismatches in [SCHEMA_GAP_REGISTER.md](../SCHEMA_GAP_REGISTER.md). The exact observed live D1 schema is recorded in [D1_BASELINE.md](../D1_BASELINE.md).

## Files

- `0001_core.sql` (in `worker/migrations/`): candidate baseline; it matches the observed live D1 application schema. Validate on disposable D1 before using it to establish Wrangler migration history.
- `0002_feature_schema.sql`: preliminary feature-table scaffold. Several columns and names are not aligned with the original PostgreSQL definitions. It must be reconciled before use.
- `0003_feed_moderation_metadata.sql`: preliminary moderation, audience and profile metadata migration; staging only.
- `0004_control_plane_audit_alignment.sql`: adds source-aligned audit actor/IP metadata, settings updater references, and append-only audit triggers. It depends on the earlier draft feature tables.
- `0005_auth_security_primitives.sql`: adds versioned password-hash metadata, revocable/session security fields, encrypted TOTP factor storage, hashed MFA/phone challenges and rate-limit indexes. It does not enable auth routes.
- `0006_remove_duplicate_admin_feature_flags.sql`: removes an unused duplicate table from the preliminary scaffold; `platform_feature_flags` remains the source-equivalent table.
- `0007_ai_moderation_admin_review.sql`: adds AI screening metadata to videos/comments so AI-passed content still remains pending until an administrator approves it.

## Why these are not ready

- The existing D1 database was created before Wrangler migrations were introduced; no migration-history table was found, so a verified baseline is still required.
- Read-only D1 introspection is now working. The actual columns are recorded in [SCHEMA_PARITY.md](../SCHEMA_PARITY.md); they confirm that these draft migrations still need reconciliation.
- The source PostgreSQL migrations include later schema changes, constraints, triggers, RLS policies and security-definer RPC behavior that cannot be replaced by table-only scaffolding.

## Required validation before production

1. Complete the inventory of columns, indexes, and foreign keys for every existing table; read-only table/column/index inspection is already recorded in `D1_BASELINE.md`.
2. Design and review a migration baseline/reconciliation plan for the existing database; do not blindly mark unverified migrations as applied.
3. Generate reviewed D1 migrations matching source fields, types, defaults, unique constraints, relationships and server-side authorization behavior. The new AI moderation migration is a staging candidate and does not establish complete platform parity.
4. Run the candidate chain (`0001` through `0004`) against a disposable local D1 database. The CI smoke test now does this and checks foreign-key integrity; it is a syntax/integrity gate, not proof of full source parity.
5. Back up production D1 and verify a restore before applying any migration.
6. Apply with Wrangler only after the above checks and explicit production approval.

No command in this repository should be treated as permission to apply these migrations to production.

