# Cloudflare D1 feature and schema gap register

The Cloudflare D1 migration chain declares 67 application tables. This register distinguishes database structures from complete, usable product workflows.

## Core workflows implemented

- Firebase identity mapping and D1 user profiles.
- Feed, public profiles and creator dashboard.
- Likes, follows, saved videos and comments.
- R2 media assets, uploads, multipart uploads and approved public media reads.
- User reports and admin moderation queues.
- Admin user controls, feature flags, versioned platform settings and radio catalogue management.
- Append-only administrator audit records.
- Text safety screening through Cloudflare Workers AI.

## Workflows still requiring implementation and end-to-end verification

- Payment checkout, payment webhooks, wallet accounting and withdrawal processing.
- Subscription billing and purchase verification.
- Full chat, group membership, voice/video calls and push notifications.
- Data vendor integrations, stock checks, order fulfilment and refunds.
- Marketplace payments, shipping and dispute workflows.
- Referral attribution and reward accounting.
- Worker invitations, permission enforcement and payroll.
- App release publishing, maintenance mode, telemetry and operational actions.
- Image/video content inspection and live-web fact-checking.

## Required controls

Every privileged operation must run in the Worker, validate Firebase identity, check the D1 account status and role, validate input, enforce rate limits where appropriate, and write an immutable audit record. Never treat a table or a visible UI control as proof that the associated business process is ready.
