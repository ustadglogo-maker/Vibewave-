# VibeWave Cloudflare D1 live schema baseline

Observed: 2026-12-08
Database: vibewave-production
Inspection method: Cloudflare D1 read-only schema inventory.

This file is a reference snapshot, not an executable migration. It must not be applied as SQL.

## Schema domains

The current Cloudflare D1 application schema includes identity and security, user profiles, videos, comments, likes, follows, saved videos, reports, moderation queues, notifications, platform settings, feature flags, radio stations, admin audit, wallet and withdrawal records, subscriptions, chat, calls, lives, replays, media assets, multipart uploads, referrals, marketplace, data services and worker operations.

The deployed staging database has the 12 ordered Cloudflare migration records and the corresponding application tables. The Cloudflare-managed _cf_KV and d1_migrations tables are infrastructure/history records, not application feature tables.

## Migration safety

- Staging D1 is the only database used for current migration verification.
- The production D1 database has not been modified by this staging migration work.
- Run the disposable local migration test before deploying future schema changes.
- Back up production and verify restore before any production migration.
- Never manually replay already-applied migrations against staging or production.
