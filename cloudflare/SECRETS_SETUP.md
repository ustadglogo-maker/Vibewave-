# VibeWave Firebase and Cloudflare secrets

This guide covers the isolated staging environment. Do not copy staging credentials into production or frontend source code.

## Firebase

- Firebase Web App configuration values may be supplied to the frontend as public VITE_FIREBASE_* settings.
- Firebase Admin service-account credentials must remain in Firebase Functions server-side runtime.
- Configure Firebase Authentication email/password and email verification.
- Enable TOTP multi-factor authentication for administrator accounts.
- Configure the Cloud Functions parameter VIBEWAVE_API_URL to the staging Worker URL.
- Configure the Cloud Functions secret VIBEWAVE_ADMIN_CLAIM_SECRET and the matching Cloudflare Worker secret FIREBASE_ADMIN_CLAIM_SECRET with the same high-entropy value.

## Cloudflare staging Worker

Set secrets through Cloudflare Dashboard → Workers & Pages → vibewave-api-staging → Settings → Variables and Secrets.

| Binding | Type | Purpose |
|---|---|---|
| FIREBASE_ADMIN_CLAIM_SECRET | Secret | Authenticates Firebase Function admin-claim lookups |
| LIVEKIT_API_KEY | Secret | LiveKit server API key |
| LIVEKIT_API_SECRET | Secret | Signs LiveKit access tokens |
| LIVEKIT_URL | Variable or Secret | LiveKit WebSocket URL |
| RESEND_API_KEY | Secret | Transactional email provider, when enabled |
| RESEND_FROM_EMAIL | Variable | Verified sender identity, when enabled |
| PAYSTACK_SECRET_KEY | Secret | Payment integration, when implemented |

Do not place Cloudflare API tokens, Firebase Admin credentials, payment credentials or LiveKit secrets in browser code, local storage, screenshots or chat messages.

## Current Worker bindings

The Worker uses D1 as DB, R2 as MEDIA, and Workers AI as AI. Firebase public project ID is a non-secret environment variable. Secrets are never returned by the integration-status API.
