# VibeWave Firebase and Cloudflare configuration

This guide covers the isolated staging environment. Do not copy staging credentials into production or frontend source code.

## Firebase Authentication

- Firebase Web App configuration values may be supplied to the frontend as public VITE_FIREBASE_* settings.
- Configure Firebase Authentication email/password and email verification.
- Enable TOTP multi-factor authentication for administrator accounts.
- The frontend sends Firebase ID tokens directly to the Cloudflare Worker. The Worker verifies those tokens and checks the user's active D1 profile and role.
- No separate Firebase Functions bridge or Firebase Admin credential is required for ordinary authentication or D1 administrator authorization.

## Cloudflare staging Worker

The Worker uses D1 as DB, R2 as MEDIA, and Workers AI as AI. Firebase public project ID is a non-secret environment variable.

Set integration secrets through Cloudflare Dashboard → Workers & Pages → vibewave-api-staging → Settings → Variables and Secrets.

| Binding | Type | Purpose |
|---|---|---|
| LIVEKIT_API_KEY | Secret | LiveKit server API key |
| LIVEKIT_API_SECRET | Secret | Signs LiveKit access tokens |
| LIVEKIT_URL | Variable or Secret | LiveKit WebSocket URL |
| RESEND_API_KEY | Secret | Transactional email provider, when enabled |
| RESEND_FROM_EMAIL | Variable | Verified sender identity, when enabled |
| PAYSTACK_SECRET_KEY | Secret | Payment integration, when implemented |

Do not place Cloudflare API tokens, Firebase credentials, payment credentials or LiveKit secrets in browser code, local storage, screenshots or chat messages.

Secrets are never returned by the integration-status API.
