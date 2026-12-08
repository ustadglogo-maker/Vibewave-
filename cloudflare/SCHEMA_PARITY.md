# Cloudflare D1 schema inventory

The current Cloudflare migration chain contains 12 ordered SQL migrations and declares 67 application tables. The deployed staging D1 database has been inspected independently and contains the corresponding application tables plus Cloudflare-managed migration/infrastructure tables.

## Main domains

- Identity and security: users, auth attempts/sessions, email verification, password reset, MFA factors/challenges, phone OTP challenges, security events.
- Social content: videos, comments, likes, follows, saved videos, stories, reports, strikes, fake-news reports.
- Media: media assets, multipart upload sessions and parts.
- Moderation and administration: admin audit, approval queues, AI detections/logs, blocked identifiers, feature flags, settings.
- Finance and commerce: admin wallet, wallet transactions, withdrawals, subscriptions, coin transactions, marketplace products/orders, ads and boosts.
- Community and live: chats, members, messages, calls, lives and replays.
- Creator and platform operations: referrals, templates, effects, music, stickers, workers, worker applications, compensation and payouts.
- Data services: data plans, data sales and data usage.

## Validation

npm run test:schema-coverage checks the expected application table declarations across all D1 migrations. npm run test:migrations applies the ordered migration chain to a disposable local D1 database and checks migration history, foreign keys, security columns and append-only audit triggers.

These tests validate schema declarations and migration mechanics. They do not prove that every feature workflow is implemented or safe for production. See SCHEMA_GAP_REGISTER.md for unfinished product workflows.
