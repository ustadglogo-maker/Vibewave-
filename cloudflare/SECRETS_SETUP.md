# VibeWave integration secrets — staging setup

This guide is for the Cloudflare **staging** Worker only. Do not add production secrets or switch production traffic as part of this setup.

## Existing VibeWave account verification

The staging Worker has `SUPABASE_URL` and the Supabase publishable key configured as non-secret variables in `wrangler.toml`. The publishable key is safe for client use; it is not a service-role key. The LiveKit token endpoint accepts the current user's Supabase access token in the Authorization header, verifies its signature using the project's JWKS endpoint (ES256/RS256), and checks the user's active account row through Supabase's authenticated REST API.

Only if your Supabase project still issues legacy HS256 access tokens, add `SUPABASE_JWT_SECRET` as a **Cloudflare secret** on `vibewave-api-staging`. Never add a Supabase service-role key.

## LiveKit (required for the Live page)

In Cloudflare Dashboard:

1. Open **Workers & Pages**.
2. Select **vibewave-api-staging**.
3. Open **Settings → Variables and Secrets**.
4. Add these bindings:

| Name | Type | Value |
|---|---|---|
| `LIVEKIT_API_KEY` | Secret | API key from your LiveKit project |
| `LIVEKIT_API_SECRET` | Secret | API secret from your LiveKit project |
| `LIVEKIT_URL` | Variable or Secret | Your LiveKit server URL, normally `wss://...` |

Save the settings. Do not put these values in GitHub source files, frontend `VITE_*` variables, screenshots, or chat messages.

Equivalent Wrangler commands, run from the repository root:

```sh
npx wrangler secret put LIVEKIT_API_KEY --env staging
npx wrangler secret put LIVEKIT_API_SECRET --env staging
npx wrangler secret put LIVEKIT_URL --env staging
```

Wrangler prompts for each value. The URL is not normally a credential, but storing it as a secret is acceptable and keeps the setup simple.

## Other integrations — names reserved by the Worker

Add only when you are ready to configure and test each provider:

| Provider | Binding name | Type |
|---|---|---|
| Resend email | `RESEND_API_KEY` | Secret |
| Resend sender | `RESEND_FROM_EMAIL` | Variable |
| OpenAI | `OPENAI_API_KEY` | Secret |
| Paystack | `PAYSTACK_SECRET_KEY` | Secret |
| Stripe (alternative payment provider) | `STRIPE_SECRET_KEY` | Secret |

Do not configure both payment providers unless the payment flow explicitly supports both. Provider credentials being present only changes the integration-readiness indicator; it does not mean payment, email, or AI features are fully implemented or safe to enable yet.

## What the current code does

- `GET /api/integrations/status` reports whether each provider's required bindings are present. It returns booleans only and never returns secret values.
- `POST /api/livekit/token` checks the trusted frontend Origin, requires an active VibeWave D1 session, validates the room name, and issues a 10-minute LiveKit JWT signed server-side using `LIVEKIT_API_SECRET`.
- The Live page uses the LiveKit browser SDK to request a token, connect to a room, publish microphone/camera and leave the room.
- The token endpoint does not accept a user identity from the browser. The user identity comes from the verified Supabase token and the matching active account record.

## Current blockers before a real user can join

1. Cloudflare-native login/session creation is not implemented yet. The token endpoint intentionally rejects requests without a valid active D1 session.
2. The current Pages preview and `workers.dev` API are on different registrable domains. Browser cookie behavior must be resolved with a user-owned first-party domain before production session cookies are activated.
3. LiveKit secrets must be added to staging and tested. No real LiveKit credentials have been supplied to this repository.
4. Group chat, gifts, recording, host moderation and replay publishing are separate features and are not included in this first room connection.

This setup is intentionally safe to prepare before production cutover. It does not modify Render, Supabase production data, production D1, DNS, or billing.
