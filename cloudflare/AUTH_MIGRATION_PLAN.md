# Cloudflare authentication migration plan

Status: design and parity review only. No authentication endpoints are enabled by this document.

## Existing behavior to preserve

The current browser client uses Supabase Auth with:
- Email/password sign-up and sign-in, with normalized lowercase email.
- Signup profile metadata: username, full name, phone, country, city, date of birth and gender.
- Email confirmation, resend confirmation, and six-digit email OTP verification.
- Password-reset request and authenticated password update.
- Persistent sessions with automatic refresh and auth-state restoration.
- Phone OTP through the existing `phone-otp` Edge Function.
- TOTP MFA enrollment, challenge and verification.
- Server-managed admin role in `app_metadata.role`; admin access requires MFA assurance level AAL2.
- Sign-out and current-session lookup.

The frontend also relies on Supabase session state and auth-state subscriptions. A replacement must preserve these semantics or update every dependent call site together.

## Security requirements for the Cloudflare implementation

1. Passwords must never be stored or logged in plaintext. Use a reviewed password-hashing implementation with a unique random salt and an intentionally expensive, versioned parameter set. Do not substitute a fast hash such as SHA-256.
2. Session identifiers must be cryptographically random, stored hashed server-side, delivered in Secure, HttpOnly, SameSite cookies, and rotated after authentication or privilege changes.
3. Enforce expiry, revocation, logout, session listing/revocation, login throttling, signup throttling, and generic login/reset responses that do not disclose whether an email exists.
4. Email verification and password-reset tokens must be random, single-use, hashed at rest, short-lived, purpose-bound and invalidated after use.
5. Phone OTP must be rate-limited and bound to the authenticated user and exact phone number. Never accept a user ID from the browser as proof of identity.
6. Admin role must be assigned only by a trusted administrative process. Never accept role, MFA state, or account status from signup metadata or client requests.
7. Admin APIs must require a verified session, server-side admin role, and a fresh TOTP challenge equivalent to the current AAL2 requirement.
8. Add CSRF protection to cookie-authenticated state-changing routes, strict Origin checks, safe CORS, input validation, audit logging, and account lock/suspension checks.
9. Use Cloudflare secrets for email/SMS provider credentials. Never commit secrets or ask the user to paste them into chat.
10. Keep public registration disabled until a verified sending domain and working email provider are configured and end-to-end verification/reset delivery has passed.

## Required endpoints before frontend cutover

- `POST /api/auth/register`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-verification`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/session`
- `POST /api/auth/password-reset`
- `POST /api/auth/password-reset/complete`
- `POST /api/auth/mfa/enroll`
- `POST /api/auth/mfa/challenge`
- `POST /api/auth/mfa/verify`
- `POST /api/auth/phone/send`
- `POST /api/auth/phone/verify`

All routes require negative tests for missing/expired/replayed tokens, rate limits, cross-user access, CSRF, account suspension and privilege escalation.

## Data model work required

Before writing a migration, reconcile the live D1 schema and migration history. The planned auth model needs user identity/profile linkage, password hash metadata, email verification state, one-time token records, session records, MFA factors and replay protection, login/rate-limit counters, and append-only security events. Preserve existing user IDs where feasible so videos, likes, comments and follows remain linked.

Do not apply the draft migrations in `cloudflare/migrations` to production. The deployed D1 schema and Wrangler migration baseline must be reconciled first.

## Rollout gates

1. Read-only schema parity and backup verification.
2. Reproducible migration on a disposable staging database.
3. Unit, integration, abuse-case and browser tests.
4. Email verification, reset, session persistence, MFA and admin authorization end-to-end tests.
5. Feature parity review for every Supabase RPC/table/storage call.
6. Explicit approval before production data migration or DNS/frontend cutover.

Until every gate passes, Supabase and Render remain the live rollback path and the Cloudflare Worker remains a partial API.


## Current implementation gate — Cloudflare Free CPU budget

A temporary PBKDF2-HMAC-SHA256 benchmark was run against the isolated staging Worker on 2026-12-06. The 100,000-iteration call reported 0 ms, which is below the timer's useful resolution and does not establish its real cost. The 310,000-iteration call failed with HTTP 500; the exact runtime cause was not confirmed. This is an inconclusive benchmark, not proof that a particular work factor is safe or impossible. The temporary benchmark route was removed immediately after testing.

Cloudflare documents a 10 ms CPU limit per HTTP request on Workers Free. A password KDF must not be weakened simply to fit that limit. A proper, instrumented staging benchmark must confirm the selected work factor fits the configured CPU budget. Therefore password registration/login endpoints remain disabled until one of these is explicitly selected and validated:

1. An approved runtime/identity design that meets a current, reviewed password-hashing work factor within the existing Free CPU limit; or
2. Explicit approval for a paid Workers CPU budget; or
3. An approved external identity provider or passwordless migration that preserves the required account recovery and administrator security guarantees.

No weak fast hash or low-iteration password scheme will be introduced. Public registration also remains disabled until the Resend sender domain is verified and end-to-end delivery is tested.


## First-party session cookie requirement

The current staging frontend target (`vibewave-staging.pages.dev`) and API Worker (`vibewave-api-staging.chatza.workers.dev`) are on different registrable domains. A Secure, HttpOnly session cookie would therefore be cross-site and may be blocked by browser third-party-cookie protections, even with `SameSite=None`. Production session cutover should wait until the frontend and API can use subdomains of the same user-owned registrable domain, or until a separately reviewed token transport is approved. The user has not purchased a domain yet, so this is intentionally deferred.
