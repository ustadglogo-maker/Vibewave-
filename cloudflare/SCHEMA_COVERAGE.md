# VibeWave source-to-D1 table coverage

This is a table-name inventory only. It does **not** prove matching columns, constraints, indexes, row-level security, RPC behavior or feature parity. See `SCHEMA_GAP_REGISTER.md` and `SCHEMA_PARITY.md` for known differences.

## Inventory

- Supabase source schema: 40 core tables plus 14 platform-control tables = **54 source tables**.
- Cloudflare candidate migrations `0001`–`0005`: **63 distinct D1 tables**, with all 54 source tables having a D1 table equivalent.
- One explicit table-name mapping is used: Supabase `stations` maps to Cloudflare `radio_stations`.
- Cloudflare has 9 Cloudflare-only tables: `auth_attempts`, `auth_sessions`, `chat_members`, `email_verification_tokens`, `mfa_challenges`, `mfa_factors`, `password_reset_tokens`, `phone_otp_challenges` and `saved_videos`. Migration `0006` removes the unused duplicate `admin_feature_flags` table; `platform_feature_flags` is the source-equivalent table.
- `admin_feature_flags` is an extra candidate table in the feature-schema draft and must be reconciled with `platform_feature_flags` before production.

## Validation

The CI script `scripts/check-schema-coverage.mjs` parses the two source schema migrations and all Cloudflare migration files. It fails if any source table lacks a Cloudflare equivalent and reports Cloudflare-only tables.

This is intentionally only the first parity gate. The preliminary feature schema remains staging-only until every table's columns, data types, constraints, indexes, defaults, triggers and application semantics are reconciled. Do not apply the candidate chain to production based on table-name coverage alone.
